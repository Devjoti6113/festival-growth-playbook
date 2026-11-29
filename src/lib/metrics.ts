import type { Campaign, Dataset, Target } from "./data/types";

/**
 * Single source of truth for every number in the app, the AI analyst and the slides.
 * Rules (from the dataset Read me / Field guide):
 *  - Deduplicate exact repeated source IDs (activity_id, history_id, event_id, ...).
 *  - Only person_type = external counts toward goals.
 *  - Attendee = distinct external person with an admitted + verified check-in.
 *  - Registration status = latest history version at or before the as-of moment.
 *  - A selected date means end of that day (IST); nothing after it is visible.
 *  - Attribution = registration campaign (recorded acquisition source); people without a
 *    registration fall back to first-touch campaign; otherwise "unattributed" (walk-ins).
 */

export type Thresholds = {
  scaleMaxCpa: number; // ₹ per attendee at or below which a campaign can scale
  scaleMinShowUp: number; // attended / registered
  stopMinCpa: number; // ₹ per attendee at or above which a campaign should stop
  stopMaxShowUp: number; // show-up at or below which the campaign should stop
};
export const DEFAULT_THRESHOLDS: Thresholds = {
  scaleMaxCpa: 110,
  scaleMinShowUp: 0.7,
  stopMinCpa: 300,
  stopMaxShowUp: 0.4,
};

export const UNATTRIBUTED = "UNATTRIBUTED";

export function endOfDay(asOf: string) {
  return `${asOf.slice(0, 10)}T23:59:59`;
}

function uniqBy<T>(rows: T[], key: (r: T) => string) {
  const seen = new Set<string>();
  const out: T[] = [];
  let dupes = 0;
  for (const r of rows) {
    const k = key(r);
    if (seen.has(k)) { dupes++; continue; }
    seen.add(k);
    out.push(r);
  }
  return { rows: out, dupes };
}

export function targetAt(targets: Target[], asOf: string): Target | null {
  const t = endOfDay(asOf);
  const sorted = [...targets].sort((a, b) => a.effective_at.localeCompare(b.effective_at));
  let cur: Target | null = null;
  for (const x of sorted) if (x.effective_at <= t) cur = x;
  return cur;
}

export type Funnel = {
  impressions: number;
  clicks: number;
  sessions: number;
  registrationStarts: number;
  identified: number;
  registered: number;
  confirmed: number;
  cancelled: number;
  waitlisted: number;
  interested: number;
  attended: number;
  spend: number;
  optOuts: number;
};
const emptyFunnel = (): Funnel => ({
  impressions: 0, clicks: 0, sessions: 0, registrationStarts: 0, identified: 0, registered: 0,
  confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0, attended: 0, spend: 0, optOuts: 0,
});

export type Rates = {
  ctr: number | null; // clicks / impressions
  clickToSession: number | null;
  identifiedToRegistered: number | null;
  registeredToConfirmed: number | null; // latest status confirmed / registered
  showUp: number | null; // attended (registered people) / registered
  costPerRegistration: number | null;
  costPerAttendee: number | null;
};
export type Flag = "scale" | "change" | "stop" | "too early";

export type CampaignMetrics = {
  campaign_id: string;
  campaign_name: string;
  channel: string;
  owner_name: string;
  status: string;
  funnel: Funnel;
  attendedRegistered: number; // attendees who had a registration (for show-up)
  rates: Rates;
  flag: Flag;
  flagReason: string;
  shareOfSpend: number | null;
  shareOfAttendees: number | null;
};

export type Snapshot = {
  asOf: string;
  eventName: string;
  eventStarted: boolean;
  target: Target | null;
  totals: Funnel;
  totalsRates: Rates;
  attendedRegistered: number;
  walkIns: number;
  campaigns: CampaignMetrics[];
  unattributed: Funnel;
  dayVisitors: { day: string; visitors: number }[];
  repeatVisitorShare: number | null;
  peakDayShare: number | null;
  goals: {
    identified: { actual: number; goal: number | null; pct: number | null };
    registered: { actual: number; goal: number | null; pct: number | null };
    attended: { actual: number; goal: number | null; pct: number | null };
    budget: { spent: number; budget: number | null; pct: number | null };
  };
  quality: DataQuality;
};

export type DataQuality = {
  duplicateDailyRows: number;
  duplicateHistoryRows: number;
  duplicateCheckins: number;
  duplicatePeople: number;
  duplicateInteractions: number;
  duplicateRegistrations: number;
  nonExternalPeople: Record<string, number>;
  checkinsDenied: number;
  checkinsPending: number;
  checkinsUnverified: number;
  checkinsNonExternal: number;
  repeatAdmissions: number; // verified admissions beyond the first per person
  negativeSpendRows: number;
  negativeSpendTotal: number;
  walkInAttendees: number;
  checkinsWithoutPerson: number;
  checkinsOutsideEvent: number;
  /** Daily Marketing spend on campaign IDs that are not in the Campaigns sheet (counted in totals, under no campaign). */
  unknownCampaignSpend: number;
  unknownCampaignIds: string[];
};

const div = (a: number, b: number) => (b > 0 ? a / b : null);

function ratesOf(f: Funnel, attendedRegistered: number): Rates {
  return {
    ctr: div(f.clicks, f.impressions),
    clickToSession: div(f.sessions, f.clicks),
    identifiedToRegistered: div(f.registered, f.identified),
    registeredToConfirmed: div(f.confirmed, f.registered),
    showUp: div(attendedRegistered, f.registered),
    costPerRegistration: div(f.spend, f.registered),
    costPerAttendee: div(f.spend, f.attended),
  };
}

export function flagFor(m: { rates: Rates; funnel: Funnel }, th: Thresholds, eventStarted: boolean): { flag: Flag; reason: string } {
  if (!eventStarted) {
    const cpr = m.rates.costPerRegistration;
    if (cpr === null) return { flag: "too early", reason: "No registrations yet" };
    return { flag: "too early", reason: `Event not held yet; cost per registration ₹${Math.round(cpr)}` };
  }
  if (m.funnel.attended === 0) {
    if (m.funnel.spend > 0) return { flag: "stop", reason: `₹${Math.round(m.funnel.spend).toLocaleString("en-IN")} spent but no verified attendees yet` };
    return { flag: "too early", reason: "No spend or verified attendance yet" };
  }
  const cpa = m.rates.costPerAttendee;
  const su = m.rates.showUp ?? 0;
  if (cpa === null) return { flag: "change", reason: "No spend recorded" };
  if (cpa >= th.stopMinCpa || su <= th.stopMaxShowUp)
    return { flag: "stop", reason: `Cost per attendee ₹${Math.round(cpa)} (stop at ≥ ₹${th.stopMinCpa}) or show-up ${(su * 100).toFixed(0)}% (stop at ≤ ${(th.stopMaxShowUp * 100).toFixed(0)}%)` };
  if (cpa <= th.scaleMaxCpa && su >= th.scaleMinShowUp)
    return { flag: "scale", reason: `Cost per attendee ₹${Math.round(cpa)} ≤ ₹${th.scaleMaxCpa} and show-up ${(su * 100).toFixed(0)}% ≥ ${(th.scaleMinShowUp * 100).toFixed(0)}%` };
  return { flag: "change", reason: `Cost per attendee ₹${Math.round(cpa)} and show-up ${(su * 100).toFixed(0)}% sit between scale and stop thresholds` };
}

export function computeSnapshot(ds: Dataset, asOfInput?: string, thresholds: Thresholds = DEFAULT_THRESHOLDS): Snapshot {
  const asOf = (asOfInput ?? ds.event.history_end).slice(0, 10);
  const cut = endOfDay(asOf);
  const eventStarted = ds.event.event_starts_at <= cut;

  const daily = uniqBy(ds.daily, (d) => d.activity_id);
  const people = uniqBy(ds.people, (p) => p.person_id);
  const inter = uniqBy(ds.interactions, (i) => i.interaction_id);
  const regs = uniqBy(ds.registrations, (r) => r.registration_id);
  const hist = uniqBy(ds.history, (h) => h.history_id);
  const chk = uniqBy(ds.checkins, (c) => c.event_id);

  const external = new Set<string>();
  const nonExternal: Record<string, number> = {};
  const personFirst = new Map<string, string | null>();
  for (const p of people.rows) {
    if (p.person_type === "external") external.add(p.person_id);
    else nonExternal[p.person_type || "unknown"] = (nonExternal[p.person_type || "unknown"] ?? 0) + 1;
    personFirst.set(p.person_id, p.first_campaign_id);
  }

  const campaignIds = ds.campaigns.map((c) => c.campaign_id);
  const known = new Set(campaignIds);
  const byC = new Map<string, Funnel>();
  const attRegByC = new Map<string, number>();
  for (const id of [...campaignIds, UNATTRIBUTED]) { byC.set(id, emptyFunnel()); attRegByC.set(id, 0); }
  const bucket = (id: string | null | undefined) => (id && known.has(id) ? id : UNATTRIBUTED);
  const F = (id: string | null | undefined) => byC.get(bucket(id))!;

  let negRows = 0, negTotal = 0, unknownSpend = 0;
  const unknownIds = new Set<string>();
  for (const d of daily.rows) {
    if (d.activity_date > asOf) continue;
    if (d.campaign_id && !known.has(d.campaign_id)) { unknownIds.add(d.campaign_id); unknownSpend += d.marketing_spend_inr; }
    const f = F(d.campaign_id);
    f.impressions += d.impressions; f.clicks += d.clicks; f.sessions += d.landing_page_sessions;
    f.registrationStarts += d.registration_starts; f.spend += d.marketing_spend_inr;
    if (d.marketing_spend_inr < 0) { negRows++; negTotal += d.marketing_spend_inr; }
  }

  // Registration campaign per person (earliest visible registration).
  const regCampaign = new Map<string, string | null>();
  const regById = new Map<string, { person_id: string; campaign_id: string | null; registered_at: string }>();
  for (const r of [...regs.rows].sort((a, b) => a.registered_at.localeCompare(b.registered_at))) {
    regById.set(r.registration_id, r);
    if (r.registered_at > cut || !external.has(r.person_id)) continue;
    if (!regCampaign.has(r.person_id)) regCampaign.set(r.person_id, r.campaign_id);
  }
  const attribution = (pid: string) => (regCampaign.has(pid) ? regCampaign.get(pid)! : personFirst.get(pid) ?? null);

  for (const p of people.rows) {
    if (!external.has(p.person_id) || p.first_seen_at > cut) continue;
    F(p.first_campaign_id).identified++;
  }
  for (const [pid, cid] of regCampaign) { void pid; F(cid).registered++; }

  // Latest status per registration at cut.
  const latest = new Map<string, { at: string; status: string }>();
  for (const h of hist.rows) {
    if (h.effective_at > cut) continue;
    const cur = latest.get(h.registration_id);
    if (!cur || h.effective_at >= cur.at) latest.set(h.registration_id, { at: h.effective_at, status: h.status });
  }
  const personStatus = new Map<string, { at: string; status: string }>();
  for (const [rid, s] of latest) {
    const r = regById.get(rid);
    if (!r || !external.has(r.person_id) || r.registered_at > cut) continue;
    const cur = personStatus.get(r.person_id);
    if (!cur || s.at >= cur.at) personStatus.set(r.person_id, s);
  }
  for (const [pid, s] of personStatus) {
    const f = F(regCampaign.get(pid) ?? null);
    if (s.status === "confirmed") f.confirmed++;
    else if (s.status === "cancelled") f.cancelled++;
    else if (s.status === "waitlisted") f.waitlisted++;
    else f.interested++;
  }

  const optedOut = new Set<string>();
  for (const i of inter.rows) {
    if (i.event_type !== "opted_out" || i.occurred_at > cut || !external.has(i.person_id) || optedOut.has(i.person_id)) continue;
    optedOut.add(i.person_id);
    F(attribution(i.person_id)).optOuts++;
  }

  let denied = 0, pending = 0, unverified = 0, nonExtChk = 0, noPerson = 0, outsideEvent = 0, verifiedAdmissions = 0;
  const attended = new Set<string>();
  const dayMap = new Map<string, Set<string>>();
  const eventStartDay = ds.event.event_starts_at.slice(0, 10);
  const eventEndDay = ds.event.event_ends_at.slice(0, 10);
  for (const c of chk.rows) {
    if (c.occurred_at > cut) continue;
    if (!c.person_id || !personFirst.has(c.person_id)) { noPerson++; continue; }
    if (c.result === "denied") denied++;
    if (c.result === "pending") pending++;
    if (c.verification !== "verified") unverified++;
    if (!(c.result === "admitted" && c.verification === "verified")) continue;
    const day = c.occurred_at.slice(0, 10);
    if (day < eventStartDay || day > eventEndDay) { outsideEvent++; continue; }
    if (!external.has(c.person_id)) { nonExtChk++; continue; }
    verifiedAdmissions++;
    if (!dayMap.has(day)) dayMap.set(day, new Set());
    dayMap.get(day)!.add(c.person_id);
    attended.add(c.person_id);
  }
  let walkIns = 0, attendedRegistered = 0;
  for (const pid of attended) {
    const hasReg = regCampaign.has(pid);
    const cid = attribution(pid);
    F(cid).attended++;
    if (hasReg) { attendedRegistered++; attRegByC.set(bucket(cid), attRegByC.get(bucket(cid))! + 1); }
    else walkIns++;
  }

  const totals = emptyFunnel();
  for (const f of byC.values()) for (const k of Object.keys(totals) as (keyof Funnel)[]) totals[k] += f[k];

  const campaigns: CampaignMetrics[] = ds.campaigns.map((c: Campaign) => {
    const f = byC.get(c.campaign_id)!;
    const ar = attRegByC.get(c.campaign_id)!;
    const rates = ratesOf(f, ar);
    const { flag, reason } = flagFor({ rates, funnel: f }, thresholds, eventStarted);
    return {
      campaign_id: c.campaign_id, campaign_name: c.campaign_name, channel: c.channel, owner_name: c.owner_name,
      status: c.status ?? "active", funnel: f, attendedRegistered: ar, rates, flag, flagReason: reason,
      shareOfSpend: div(f.spend, totals.spend), shareOfAttendees: div(f.attended, totals.attended),
    };
  });

  const target = targetAt(ds.targets, asOf);
  const pct = (a: number, g: number | null | undefined) => (g ? a / g : null);
  const dayVisitors = [...dayMap.entries()].sort().map(([day, s]) => ({ day, visitors: s.size }));
  const personDays = dayVisitors.reduce((a, d) => a + d.visitors, 0);
  const peak = dayVisitors.reduce((a, d) => Math.max(a, d.visitors), 0);

  return {
    asOf, eventName: ds.event.event_name, eventStarted, target, totals,
    totalsRates: ratesOf(totals, attendedRegistered), attendedRegistered, walkIns, campaigns,
    unattributed: byC.get(UNATTRIBUTED)!, dayVisitors,
    repeatVisitorShare: div(personDays - attended.size, attended.size),
    peakDayShare: div(peak, attended.size),
    goals: {
      identified: { actual: totals.identified, goal: target?.identified_external_people_goal ?? null, pct: pct(totals.identified, target?.identified_external_people_goal) },
      registered: { actual: totals.registered, goal: target?.registration_goal ?? null, pct: pct(totals.registered, target?.registration_goal) },
      attended: { actual: totals.attended, goal: target?.unique_external_visitors_goal ?? null, pct: pct(totals.attended, target?.unique_external_visitors_goal) },
      budget: { spent: totals.spend, budget: target?.marketing_budget_inr ?? null, pct: pct(totals.spend, target?.marketing_budget_inr) },
    },
    quality: {
      duplicateDailyRows: daily.dupes, duplicateHistoryRows: hist.dupes, duplicateCheckins: chk.dupes,
      duplicatePeople: people.dupes, duplicateInteractions: inter.dupes, duplicateRegistrations: regs.dupes,
      nonExternalPeople: nonExternal, checkinsDenied: denied, checkinsPending: pending, checkinsUnverified: unverified,
      checkinsNonExternal: nonExtChk, repeatAdmissions: verifiedAdmissions - attended.size,
      negativeSpendRows: negRows, negativeSpendTotal: negTotal, walkInAttendees: walkIns, checkinsWithoutPerson: noPerson,
      checkinsOutsideEvent: outsideEvent,
      unknownCampaignSpend: unknownSpend, unknownCampaignIds: [...unknownIds].sort(),
    },
  };
}

export type WeeklyPoint = { week: string; spend: number; registrations: number; identified: number; sessions: number; cumRegistrations: number; cumIdentified: number; cumSpend: number };

/** Weekly series (week starting Monday) up to asOf, optional campaign filter. */
export function weeklySeries(ds: Dataset, asOf?: string, campaignId?: string): WeeklyPoint[] {
  const a = (asOf ?? ds.event.history_end).slice(0, 10);
  const cut = endOfDay(a);
  const weekOf = (d: string) => {
    const dt = new Date(`${d.slice(0, 10)}T00:00:00Z`);
    const dow = (dt.getUTCDay() + 6) % 7;
    dt.setUTCDate(dt.getUTCDate() - dow);
    return dt.toISOString().slice(0, 10);
  };
  const ext = new Set(ds.people.filter((p) => p.person_type === "external").map((p) => p.person_id));
  const m = new Map<string, WeeklyPoint>();
  const get = (w: string) => {
    if (!m.has(w)) m.set(w, { week: w, spend: 0, registrations: 0, identified: 0, sessions: 0, cumRegistrations: 0, cumIdentified: 0, cumSpend: 0 });
    return m.get(w)!;
  };
  const seenA = new Set<string>();
  for (const d of ds.daily) {
    if (seenA.has(d.activity_id)) continue; seenA.add(d.activity_id);
    if (d.activity_date > a || (campaignId && d.campaign_id !== campaignId)) continue;
    const p = get(weekOf(d.activity_date)); p.spend += d.marketing_spend_inr; p.sessions += d.landing_page_sessions;
  }
  const seenP = new Set<string>();
  for (const r of [...ds.registrations].sort((x, y) => x.registered_at.localeCompare(y.registered_at))) {
    if (r.registered_at > cut || !ext.has(r.person_id) || seenP.has(r.person_id)) continue;
    seenP.add(r.person_id);
    if (campaignId && r.campaign_id !== campaignId) continue;
    get(weekOf(r.registered_at)).registrations++;
  }
  const seenI = new Set<string>();
  for (const p of ds.people) {
    if (seenI.has(p.person_id)) continue; seenI.add(p.person_id);
    if (p.person_type !== "external" || p.first_seen_at > cut || (campaignId && p.first_campaign_id !== campaignId)) continue;
    get(weekOf(p.first_seen_at)).identified++;
  }
  const out = [...m.values()].sort((x, y) => x.week.localeCompare(y.week));
  let cr = 0, ci = 0, cs = 0;
  for (const p of out) { cr += p.registrations; ci += p.identified; cs += p.spend; p.cumRegistrations = cr; p.cumIdentified = ci; p.cumSpend = cs; }
  return out;
}

export type Bottleneck = { campaign_id: string; campaign_name: string; stage: string; value: number | null; blended: number | null; gapPct: number | null };
/** For each campaign, the funnel stage whose rate is furthest below the all-campaign rate. */
export function bottlenecks(s: Snapshot): Bottleneck[] {
  const stages: { key: keyof Rates; label: string }[] = [
    { key: "ctr", label: "Impression → click" },
    { key: "clickToSession", label: "Click → landing session" },
    { key: "identifiedToRegistered", label: "Identified → registered" },
    { key: "registeredToConfirmed", label: "Registered → confirmed" },
    { key: "showUp", label: "Registered → attended" },
  ];
  return s.campaigns.map((c) => {
    let worst: Bottleneck = { campaign_id: c.campaign_id, campaign_name: c.campaign_name, stage: "—", value: null, blended: null, gapPct: null };
    for (const st of stages) {
      const v = c.rates[st.key];
      const b = s.totalsRates[st.key];
      if (v === null || b === null || b === 0) continue;
      if (st.key === "showUp" && !s.eventStarted) continue;
      const gap = v / b - 1;
      if (worst.gapPct === null || gap < worst.gapPct) worst = { ...worst, stage: st.label, value: v, blended: b, gapPct: gap };
    }
    return worst;
  });
}

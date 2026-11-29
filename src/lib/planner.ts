import { DEFAULT_THRESHOLDS, flagFor, type Snapshot } from "./metrics";

/**
 * 2026 planning model. Everything starts from the CURRENT data snapshot (so changing the data changes the plan).
 * Assumptions are explicit, editable and labelled as such in the UI:
 *  - Response curve per campaign: attendees(b) = A × (b / S)^elasticity, A and S = attendees and spend in the data.
 *    elasticity < 1 means diminishing returns; spend per campaign is capped at maxScale × S.
 *  - Walk-ins stay at the observed level.
 *  - Venue limit: unique attendees ≤ capacityPerDay / peakDayShare (peak day share from check-ins).
 */
export type PlanSettings = {
  budget: number;
  /** 0 = use the marketing budget from the workbook's latest target (falls back to `budget`); 1 = use `budget` as typed. */
  budgetMode: number;
  capacityPerDay: number;
  elasticityBase: number; // realistic case
  elasticityStretch: number; // ambitious case
  maxScale: number;
  showUpAssumption: number; // used only to project attendance before an event has happened
  minScale: number;
  ideas: IdeaSettings;
};
export type IdeaSettings = {
  remindersBudget: number;
  showUpLiftPts: number; // percentage points added to registered → attended
  clubPassesBudget: number;
  clubCpaFactor: number; // × College Partnerships cost per attendee
  referralBudget: number;
  referralCpaFactor: number; // × Student Referrals cost per attendee
  winbackBudget: number;
  winbackRecoveryRate: number; // share of cancelled / waitlisted / undecided people who come back
};
export const DEFAULT_PLAN: PlanSettings = {
  budget: 300000,
  budgetMode: 0,
  capacityPerDay: 3000,
  elasticityBase: 0.5,
  elasticityStretch: 0.7,
  maxScale: 2.5,
  showUpAssumption: 0.69,
  minScale: 0.3,
  ideas: {
    remindersBudget: 15000,
    showUpLiftPts: 8,
    clubPassesBudget: 35000,
    clubCpaFactor: 1.25,
    referralBudget: 25000,
    referralCpaFactor: 1.3,
    winbackBudget: 5000,
    winbackRecoveryRate: 0.25,
  },
};

export type CampaignPlan = { campaign_id: string; campaign_name: string; spend2025: number; attendees2025: number; cpa2025: number | null; spend: number; attendees: number; marginalCpa: number | null };
export type IdeaResult = { key: string; name: string; budget: number; attendees: number; costPerAttendee: number | null; basis: string };
export type PlanResult = {
  sameMix: { spend: number; attendees: number; campaigns: CampaignPlan[] };
  base: { spend: number; attendees: number; campaigns: CampaignPlan[] };
  stretch: { spend: number; attendees: number; ideas: IdeaResult[]; campaignSpend: number; campaigns: CampaignPlan[] };
  walkIns: number;
  capacity: { perDay: number; peakDayShare: number; uniqueLimit: number; baseCapped: number; stretchCapped: number; binding: "seats" | "demand" };
  warnings: string[];
  /** Budget actually planned with (from the workbook target or the typed value). */
  budget: number;
  budgetSource: "workbook" | "custom" | "default";
  /** True when there are no verified attendees yet, so attendees are projected as registered × assumed show-up. */
  projected: boolean;
};

/** The budget the plan uses: the workbook's latest target budget unless the user chose a custom figure. */
export function resolveBudget(s: Snapshot, p: PlanSettings): { budget: number; source: "workbook" | "custom" | "default" } {
  if (p.budgetMode === 1) return { budget: p.budget, source: "custom" };
  const wb = s.target?.marketing_budget_inr;
  if (typeof wb === "number" && Number.isFinite(wb) && wb > 0) return { budget: wb, source: "workbook" };
  return { budget: p.budget, source: "default" };
}

/** Before any verified check-in, model each campaign's attendees as registered × assumed show-up. */
export function projectIfPreEvent(s: Snapshot, p: PlanSettings): { snap: Snapshot; projected: boolean } {
  if (s.totals.attended > 0) return { snap: s, projected: false };
  const su = Math.min(1, Math.max(0, p.showUpAssumption));
  const campaigns = s.campaigns.map((c) => {
    const attended = c.funnel.registered * su;
    const funnel = { ...c.funnel, attended };
    const rates = { ...c.rates, showUp: c.funnel.registered > 0 ? su : null, costPerAttendee: attended > 0 && c.funnel.spend > 0 ? c.funnel.spend / attended : null };
    // Flags are re-judged on the projected cost per attendee, so "no check-ins yet" never zeroes every campaign.
    const { flag, reason } = flagFor({ funnel, rates }, DEFAULT_THRESHOLDS, true);
    return { ...c, funnel, attendedRegistered: attended, rates, flag, flagReason: `Projected: ${reason}` };
  });
  const attended = s.totals.registered * su;
  return {
    snap: { ...s, campaigns, walkIns: 0, attendedRegistered: attended, totals: { ...s.totals, attended }, totalsRates: { ...s.totalsRates, showUp: s.totals.registered > 0 ? su : null, costPerAttendee: attended > 0 && s.totals.spend > 0 ? s.totals.spend / attended : null } },
    projected: true,
  };
}

const norm = (x: string) => x.toLowerCase();
/** Find the campaign an idea is benchmarked on: preferred id/name first, then the cheapest campaign whose name or channel matches. */
function benchmark(s: Snapshot, id: string, name: string, pattern: RegExp): { name: string; cpa: number; how: "named" | "similar" } | null {
  const named = s.campaigns.find((c) => c.campaign_id === id && norm(c.campaign_name) === norm(name)) ?? s.campaigns.find((c) => norm(c.campaign_name) === norm(name));
  if (named?.rates.costPerAttendee) return { name: named.campaign_name, cpa: named.rates.costPerAttendee, how: "named" };
  const similar = s.campaigns
    .filter((c) => c.rates.costPerAttendee && (pattern.test(c.campaign_name) || pattern.test(c.channel)))
    .sort((a, b) => a.rates.costPerAttendee! - b.rates.costPerAttendee!)[0];
  return similar ? { name: similar.campaign_name, cpa: similar.rates.costPerAttendee!, how: "similar" } : null;
}

const curve = (A: number, S: number, e: number, b: number) => (S > 0 && b > 0 ? A * Math.pow(b / S, e) : 0);

function allocate(s: Snapshot, budget: number, p: PlanSettings, mode: "same" | "optimal", e: number): CampaignPlan[] {
  const safeBudget = Math.max(0, budget);
  const cs = s.campaigns.filter((c) => c.funnel.spend > 0 && c.funnel.attended > 0 && c.status !== "stopped" && (mode === "same" || c.flag !== "stop"));
  const total = cs.reduce((a, c) => a + c.funnel.spend, 0);
  const alloc = new Map<string, number>();
  if (mode === "same" || total === 0) {
    for (const c of cs) alloc.set(c.campaign_id, total > 0 ? (safeBudget * c.funnel.spend) / total : 0);
  } else {
    // Begin with a proportional test allocation, then buy the best marginal attendee in ₹1,000 steps.
    // STOP campaigns receive zero; all limits and curve elasticities remain explicit assumptions.
    const min = new Map(cs.map((c) => [c.campaign_id, Math.min(c.funnel.spend * p.minScale, c.funnel.spend * p.maxScale)]));
    const minTotal = [...min.values()].reduce((a, b) => a + b, 0);
    for (const c of cs) {
      const m = min.get(c.campaign_id) ?? 0;
      alloc.set(c.campaign_id, minTotal > safeBudget && minTotal > 0 ? (safeBudget * m) / minTotal : m);
    }
    let left = Math.max(0, safeBudget - Math.min(minTotal, safeBudget));
    let guard = 0;
    while (left > 0.01 && guard++ < 10000) {
      const step = Math.min(1000, left);
      let best: string | null = null, bestGain = 0;
      for (const c of cs) {
        const b = alloc.get(c.campaign_id) ?? 0;
        if (b + step > c.funnel.spend * p.maxScale + 0.001) continue;
        const gain = curve(c.funnel.attended, c.funnel.spend, e, b + step) - curve(c.funnel.attended, c.funnel.spend, e, b);
        if (gain > bestGain) { bestGain = gain; best = c.campaign_id; }
      }
      if (!best) break;
      alloc.set(best, (alloc.get(best) ?? 0) + step);
      left -= step;
    }
  }
  return cs.map((c) => {
    const b = alloc.get(c.campaign_id) ?? 0;
    const att = curve(c.funnel.attended, c.funnel.spend, e, b);
    const next = curve(c.funnel.attended, c.funnel.spend, e, b + 1000) - att;
    return {
      campaign_id: c.campaign_id, campaign_name: c.campaign_name, spend2025: c.funnel.spend, attendees2025: c.funnel.attended,
      cpa2025: c.rates.costPerAttendee, spend: b, attendees: att, marginalCpa: next > 0 ? 1000 / next : null,
    };
  });
}

export function runPlan(sIn: Snapshot, pIn: PlanSettings): PlanResult {
  const warnings: string[] = [];
  const { budget, source: budgetSource } = resolveBudget(sIn, pIn);
  const p: PlanSettings = { ...pIn, budget };
  const { snap: s, projected } = projectIfPreEvent(sIn, p);
  if (projected) warnings.push(`No verified check-ins yet: attendees are projected as registered × ${(p.showUpAssumption * 100).toFixed(0)}% assumed show-up. Edit the assumption in Model controls.`);
  const ideasBudget = p.ideas.remindersBudget + p.ideas.clubPassesBudget + p.ideas.referralBudget + p.ideas.winbackBudget;
  const walkIns = s.walkIns;

  const sameMixC = allocate(s, p.budget, p, "same", p.elasticityBase);
  const baseC = allocate(s, p.budget, p, "optimal", p.elasticityBase);
  const sum = (xs: CampaignPlan[]) => xs.reduce((a, c) => a + c.attendees, 0);
  const spent = (xs: CampaignPlan[]) => xs.reduce((a, c) => a + c.spend, 0);
  const sameMix = { spend: spent(sameMixC), attendees: sum(sameMixC) + walkIns, campaigns: sameMixC };
  const base = { spend: spent(baseC), attendees: sum(baseC) + walkIns, campaigns: baseC };
  if (base.spend < p.budget - 1 && base.campaigns.length) warnings.push(`Scale caps leave ₹${Math.round(p.budget - base.spend).toLocaleString("en-IN")} unspent in the base plan.`);

  // Stretch: same ₹ budget, but ideas take their share and campaigns get the remainder (optimally allocated).
  const campaignBudget = Math.max(0, p.budget - ideasBudget);
  if (ideasBudget > p.budget) warnings.push("Idea budgets exceed the total budget.");
  const stretchC = allocate(s, campaignBudget, p, "optimal", p.elasticityStretch);
  const campaignAtt = sum(stretchC);
  const showUp = s.totalsRates.showUp ?? 0;
  const blended = s.totalsRates.costPerAttendee;
  const partner = benchmark(s, "C04", "College Partnerships", /partner|college|club|campus|universit/i);
  const referral = benchmark(s, "C05", "Student Referrals", /referr|invite|word.?of.?mouth|friend/i);
  const partnerCpa = partner?.cpa ?? blended; const referralCpa = referral?.cpa ?? blended;
  const partnerLabel = partner ? `${partner.name}${partner.how === "similar" ? " (closest match; College Partnerships not in data)" : ""}` : "blended cost per attendee (no partnership-type campaign in data)";
  const referralLabel = referral ? `${referral.name}${referral.how === "similar" ? " (closest match; Student Referrals not in data)" : ""}` : "blended cost per attendee (no referral-type campaign in data)";
  const registeredFromCampaigns = showUp > 0 ? campaignAtt / showUp : 0;
  const ideas: IdeaResult[] = [];
  const showUpGain = p.ideas.remindersBudget > 0 ? registeredFromCampaigns * (p.ideas.showUpLiftPts / 100) : 0;
  ideas.push({ key: "reminders", name: "Confirmed-to-attended reminder programme", budget: p.ideas.remindersBudget, attendees: showUpGain, costPerAttendee: showUpGain > 0 ? p.ideas.remindersBudget / showUpGain : null,
    basis: `${Math.round(registeredFromCampaigns)} planned registrants × ${p.ideas.showUpLiftPts} pt show-up lift (assumption; data show-up ${(showUp * 100).toFixed(1)}%)` });
  const clubCpa = partnerCpa ? partnerCpa * p.ideas.clubCpaFactor : null;
  const club = clubCpa ? p.ideas.clubPassesBudget / clubCpa : 0;
  ideas.push({ key: "clubs", name: "College-club group passes", budget: p.ideas.clubPassesBudget, attendees: club, costPerAttendee: clubCpa,
    basis: clubCpa ? `₹${p.ideas.clubPassesBudget.toLocaleString("en-IN")} ÷ (${partnerLabel} ₹${Math.round(partnerCpa!)} × ${p.ideas.clubCpaFactor} new-channel penalty)` : "No campaign has a cost per attendee yet, so club passes cannot be sized" });
  const refCpa = referralCpa ? referralCpa * p.ideas.referralCpaFactor : null;
  const ref = refCpa ? p.ideas.referralBudget / refCpa : 0;
  ideas.push({ key: "referral", name: "Bring-your-squad referral rewards", budget: p.ideas.referralBudget, attendees: ref, costPerAttendee: refCpa,
    basis: refCpa ? `₹${p.ideas.referralBudget.toLocaleString("en-IN")} ÷ (${referralLabel} ₹${Math.round(referralCpa!)} × ${p.ideas.referralCpaFactor} reward cost)` : "No campaign has a cost per attendee yet, so referral rewards cannot be sized" });
  const pool = s.totals.cancelled + s.totals.waitlisted + s.totals.interested;
  const win = p.ideas.winbackBudget > 0 ? pool * p.ideas.winbackRecoveryRate * showUp : 0;
  ideas.push({ key: "winback", name: "Cancelled / waitlisted win-back", budget: p.ideas.winbackBudget, attendees: win, costPerAttendee: win > 0 ? p.ideas.winbackBudget / win : null,
    basis: `${pool} cancelled+waitlisted+undecided × ${(p.ideas.winbackRecoveryRate * 100).toFixed(0)}% recovery × ${(showUp * 100).toFixed(1)}% show-up` });
  const stretchAtt = campaignAtt + walkIns + ideas.reduce((a, i) => a + i.attendees, 0);

  const peak = s.peakDayShare ?? 0.7;
  const uniqueLimit = p.capacityPerDay / peak;
  const baseCapped = Math.min(base.attendees, uniqueLimit);
  const stretchCapped = Math.min(stretchAtt, uniqueLimit);
  return {
    sameMix, base,
    stretch: { spend: spent(stretchC) + ideasBudget, attendees: stretchAtt, ideas, campaignSpend: spent(stretchC), campaigns: stretchC },
    walkIns,
    capacity: { perDay: p.capacityPerDay, peakDayShare: peak, uniqueLimit, baseCapped, stretchCapped, binding: stretchAtt >= uniqueLimit ? "seats" : "demand" },
    warnings, budget, budgetSource, projected,
  };
}

export type CapacityRow = { perDay: number; maxReachable: number; uniqueLimit: number; base: number; stretch: number; binding: "seats" | "demand"; budgetToFill: number | null; costPerAttendeeAtFill: number | null };
/** How the plan changes as venue capacity moves from 3,000 to 5,000 per day. */
export function capacitySweep(s: Snapshot, p: PlanSettings, caps = [3000, 3500, 4000, 4500, 5000]): CapacityRow[] {
  return caps.map((perDay) => {
    const r = runPlan(s, { ...p, capacityPerDay: perDay });
    const fixed = { ...p, budgetMode: 1 };
    // Smallest budget (₹10k steps, up to ₹20L) at which the stretch plan fills the venue; null = demand cannot fill it.
    let budgetToFill: number | null = null, cpaFill: number | null = null;
    for (let b = 100000; b <= 2000000; b += 10000) {
      const x = runPlan(s, { ...fixed, budget: b, capacityPerDay: perDay });
      if (x.stretch.attendees >= x.capacity.uniqueLimit) { budgetToFill = b; cpaFill = b / x.capacity.uniqueLimit; break; }
    }
    const maxReachable = runPlan(s, { ...fixed, budget: 2000000, capacityPerDay: perDay }).stretch.attendees;
    return { perDay, maxReachable, uniqueLimit: r.capacity.uniqueLimit, base: r.capacity.baseCapped, stretch: r.capacity.stretchCapped, binding: r.capacity.binding, budgetToFill, costPerAttendeeAtFill: cpaFill };
  });
}

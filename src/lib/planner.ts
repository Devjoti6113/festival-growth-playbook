import type { Snapshot } from "./metrics";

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
};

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

export function runPlan(s: Snapshot, p: PlanSettings): PlanResult {
  const warnings: string[] = [];
  if (!s.eventStarted || s.totals.attended === 0) warnings.push("No attendance in the selected data yet, so cost-per-attendee curves cannot be fitted. Move the date to after the event.");
  const ideasBudget = p.ideas.remindersBudget + p.ideas.clubPassesBudget + p.ideas.referralBudget + p.ideas.winbackBudget;
  const walkIns = s.walkIns;

  const sameMixC = allocate(s, p.budget, p, "same", p.elasticityBase);
  const baseC = allocate(s, p.budget, p, "optimal", p.elasticityBase);
  const sum = (xs: CampaignPlan[]) => xs.reduce((a, c) => a + c.attendees, 0);
  const spent = (xs: CampaignPlan[]) => xs.reduce((a, c) => a + c.spend, 0);
  const sameMix = { spend: spent(sameMixC), attendees: sum(sameMixC) + walkIns, campaigns: sameMixC };
  const base = { spend: spent(baseC), attendees: sum(baseC) + walkIns, campaigns: baseC };
  if (base.spend < p.budget - 1) warnings.push(`Scale caps leave ₹${Math.round(p.budget - base.spend).toLocaleString("en-IN")} unspent in the base plan.`);

  // Stretch: same ₹ budget, but ideas take their share and campaigns get the remainder (optimally allocated).
  const campaignBudget = Math.max(0, p.budget - ideasBudget);
  if (ideasBudget > p.budget) warnings.push("Idea budgets exceed the total budget.");
  const stretchC = allocate(s, campaignBudget, p, "optimal", p.elasticityStretch);
  const campaignAtt = sum(stretchC);
  const showUp = s.totalsRates.showUp ?? 0;
  const cpaOf = (id: string, name: string) => s.campaigns.find((c) => c.campaign_id === id || c.campaign_name.toLowerCase() === name.toLowerCase())?.rates.costPerAttendee ?? null;
  const partnerCpa = cpaOf("C04", "College Partnerships"); const referralCpa = cpaOf("C05", "Student Referrals");
  const registeredFromCampaigns = showUp > 0 ? campaignAtt / showUp : 0;
  const ideas: IdeaResult[] = [];
  const showUpGain = p.ideas.remindersBudget > 0 ? registeredFromCampaigns * (p.ideas.showUpLiftPts / 100) : 0;
  ideas.push({ key: "reminders", name: "Confirmed-to-attended reminder programme", budget: p.ideas.remindersBudget, attendees: showUpGain, costPerAttendee: showUpGain > 0 ? p.ideas.remindersBudget / showUpGain : null,
    basis: `${Math.round(registeredFromCampaigns)} planned registrants × ${p.ideas.showUpLiftPts} pt show-up lift (assumption; data show-up ${(showUp * 100).toFixed(1)}%)` });
  const clubCpa = partnerCpa ? partnerCpa * p.ideas.clubCpaFactor : null;
  const club = clubCpa ? p.ideas.clubPassesBudget / clubCpa : 0;
  ideas.push({ key: "clubs", name: "Bengaluru college-club group passes", budget: p.ideas.clubPassesBudget, attendees: club, costPerAttendee: clubCpa,
    basis: clubCpa ? `₹${p.ideas.clubPassesBudget.toLocaleString("en-IN")} ÷ (College Partnerships ₹${Math.round(partnerCpa!)} × ${p.ideas.clubCpaFactor} new-channel penalty)` : "College Partnerships (C04) has no cost-per-attendee in the data" });
  const refCpa = referralCpa ? referralCpa * p.ideas.referralCpaFactor : null;
  const ref = refCpa ? p.ideas.referralBudget / refCpa : 0;
  ideas.push({ key: "referral", name: "Bring-your-squad referral rewards", budget: p.ideas.referralBudget, attendees: ref, costPerAttendee: refCpa,
    basis: refCpa ? `₹${p.ideas.referralBudget.toLocaleString("en-IN")} ÷ (Student Referrals ₹${Math.round(referralCpa!)} × ${p.ideas.referralCpaFactor} reward cost)` : "Student Referrals (C05) has no cost-per-attendee in the data" });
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
    warnings,
  };
}

export type CapacityRow = { perDay: number; maxReachable: number; uniqueLimit: number; base: number; stretch: number; binding: "seats" | "demand"; budgetToFill: number | null; costPerAttendeeAtFill: number | null };
/** How the plan changes as venue capacity moves from 3,000 to 5,000 per day. */
export function capacitySweep(s: Snapshot, p: PlanSettings, caps = [3000, 3500, 4000, 4500, 5000]): CapacityRow[] {
  return caps.map((perDay) => {
    const r = runPlan(s, { ...p, capacityPerDay: perDay });
    // Smallest budget (₹10k steps, up to ₹20L) at which the stretch plan fills the venue; null = demand cannot fill it.
    let budgetToFill: number | null = null, cpaFill: number | null = null;
    for (let b = 100000; b <= 2000000; b += 10000) {
      const x = runPlan(s, { ...p, budget: b, capacityPerDay: perDay });
      if (x.stretch.attendees >= x.capacity.uniqueLimit) { budgetToFill = b; cpaFill = b / x.capacity.uniqueLimit; break; }
    }
    const maxReachable = runPlan(s, { ...p, budget: 2000000, capacityPerDay: perDay }).stretch.attendees;
    return { perDay, maxReachable, uniqueLimit: r.capacity.uniqueLimit, base: r.capacity.baseCapped, stretch: r.capacity.stretchCapped, binding: r.capacity.binding, budgetToFill, costPerAttendeeAtFill: cpaFill };
  });
}

import type { Snapshot, Thresholds } from "./metrics";
import { runPlan, type PlanResult, type PlanSettings } from "./planner";

export type StrategyBet = {
  key: string;
  name: string;
  concept: string;
  why: string;
  contribution: number;
  budget: number;
  resources: string;
  timeline: string;
  test: string;
  kpis: string;
  leading: string;
  scale: string;
  change: string;
  stop: string;
  risk: string;
  impact: number;
  confidence: number;
  speed: number;
  cost: number;
  score: number;
};

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Five explicit, ranked planning bets. Evidence comes from Snapshot/PlanResult;
 * confidence and speed are disclosed judgement scores, not observed facts.
 * Priority = impact × confidence × speed ÷ cost (all scored 1–5).
 */
export function buildStrategy(s: Snapshot, p: PlanSettings, th: Thresholds): { plan: PlanResult; bets: StrategyBet[] } {
  const plan = runPlan(s, p);
  const idea = (key: string) => plan.stretch.ideas.find((i) => i.key === key);
  const reminders = idea("reminders");
  const clubs = idea("clubs");
  const referral = idea("referral");
  const winback = idea("winback");
  const scaleCpa = Math.round(th.scaleMaxCpa).toLocaleString("en-IN");
  const stopCpa = Math.round(th.stopMinCpa).toLocaleString("en-IN");
  const scaleShow = Math.round(th.scaleMinShowUp * 100);
  const stopShow = Math.round(th.stopMaxShowUp * 100);
  const standardScale = `Pilot CPA ≤ ₹${scaleCpa} and show-up ≥ ${scaleShow}%`;
  const standardChange = `CPA ₹${scaleCpa}–₹${stopCpa} or weak show-up: revise audience/offer`;
  const standardStop = `CPA ≥ ₹${stopCpa} or show-up ≤ ${stopShow}% after two cohorts`;
  const drafts: Array<Omit<StrategyBet, "impact" | "cost" | "score"> & { confidence: number; speed: number }> = [
    {
      key: "reallocation", name: "Reallocate to efficient campaigns",
      concept: "Keep the total budget fixed; move spend away from STOP campaigns and toward the best marginal attendee yield.",
      why: `Same-mix model: ${Math.round(plan.sameMix.attendees).toLocaleString("en-IN")}; reallocated base: ${Math.round(plan.base.attendees).toLocaleString("en-IN")}.`,
      contribution: Math.max(0, plan.base.attendees - plan.sameMix.attendees), budget: 0,
      resources: "Growth lead + channel owners; no incremental budget", timeline: "Next two weekly budget cycles",
      test: "Release spend in two tranches; compare marginal CPA and registered-to-attended rate against the prior mix.",
      kpis: "Marginal CPA, registrations, verified attendees, show-up",
      leading: "Weekly registrations per ₹1,000 and marginal CPA by campaign",
      scale: standardScale, change: standardChange, stop: standardStop,
      risk: "Diminishing returns and audience overlap; the response curve is an assumption.", confidence: 5, speed: 5,
    },
    {
      key: "clubs", name: clubs?.name ?? "Bengaluru college-club group passes",
      concept: "Club-led group passes with a coordinator dashboard and attendance-based reward.",
      why: clubs?.basis ?? "No College Partnerships baseline is available.", contribution: clubs?.attendees ?? 0, budget: clubs?.budget ?? p.ideas.clubPassesBudget,
      resources: "Partnerships owner + campus coordinators", timeline: "Pilot in weeks 1–2; expand in weeks 3–5",
      test: "Run matched club pilots; compare cost and verified attendance per club against non-pilot clubs.",
      kpis: "Activated clubs, group registrations, CPA, show-up",
      leading: "Club activation and registrations per coordinator",
      scale: standardScale, change: standardChange, stop: standardStop,
      risk: "Coordinator dependence and overlap with existing College Partnerships.", confidence: 4, speed: 3,
    },
    {
      key: "referral", name: referral?.name ?? "Bring-your-squad referral rewards",
      concept: "Reward referred groups only after verified entry, not for sign-ups.",
      why: referral?.basis ?? "No Student Referrals baseline is available.", contribution: referral?.attendees ?? 0, budget: referral?.budget ?? p.ideas.referralBudget,
      resources: "Referral owner + reward tracking", timeline: "Launch in week 1; review weekly",
      test: "Use unique referral cohorts; compare incremental verified attendees and reward cost against non-referred attendees.",
      kpis: "Verified referrals, reward CPA, show-up, fraud rate",
      leading: "Shares per registrant and verified referrals per advocate",
      scale: standardScale, change: standardChange, stop: `${standardStop}; also stop if duplicate/fraud referrals exceed 5%`,
      risk: "Reward fraud and overlap with organic friend invitations.", confidence: 4, speed: 4,
    },
    {
      key: "reminders", name: reminders?.name ?? "Confirmed-to-attended reminder programme",
      concept: "Segmented reminders, calendar prompts, travel guidance and day-before confirmation.",
      why: reminders?.basis ?? "No registration baseline is available.", contribution: reminders?.attendees ?? 0, budget: reminders?.budget ?? p.ideas.remindersBudget,
      resources: "CRM owner + creative/support", timeline: "Build in week 1; run through event days",
      test: "Random 10% holdout among confirmed registrants; measure show-up lift and opt-outs.",
      kpis: "Show-up lift, incremental CPA, opt-out rate",
      leading: "Confirmation response, calendar saves, opt-outs",
      scale: `Show-up lift ≥ ${p.ideas.showUpLiftPts} pts and incremental CPA ≤ ₹${scaleCpa}`,
      change: `Lift +3 to <${p.ideas.showUpLiftPts} pts: change timing, segment or message`,
      stop: "Lift <3 pts after two batches or opt-outs >2%",
      risk: "Message fatigue; the show-up lift is a planning assumption.", confidence: 3, speed: 5,
    },
    {
      key: "winback", name: winback?.name ?? "Cancelled / waitlisted win-back",
      concept: "Target cancelled, waitlisted and undecided people with a concrete reason to return.",
      why: winback?.basis ?? "No recoverable registration pool is available.", contribution: winback?.attendees ?? 0, budget: winback?.budget ?? p.ideas.winbackBudget,
      resources: "CRM owner + support", timeline: "Two win-back waves before the event",
      test: "Split the recoverable pool into message/holdout groups; measure reactivation and verified entry.",
      kpis: "Recovery rate, show-up, CPA, opt-outs",
      leading: "Reactivated registrations per 100 contacted",
      scale: `Recovery ≥ ${Math.round(p.ideas.winbackRecoveryRate * 100)}% and CPA ≤ ₹${scaleCpa}`,
      change: `Recovery 10–${Math.round(p.ideas.winbackRecoveryRate * 100)}%: revise offer or segment`,
      stop: "Recovery <10% after two waves or opt-outs >2%",
      risk: "Small pool, stale intent and overlap with reminder communications.", confidence: 3, speed: 4,
    },
  ];
  const maxContribution = Math.max(1, ...drafts.map((d) => d.contribution));
  const maxBudget = Math.max(1, ...drafts.map((d) => d.budget));
  const bets = drafts.map((d) => {
    const impact = round(1 + 4 * (d.contribution / maxContribution));
    const cost = round(1 + 4 * (d.budget / maxBudget));
    return { ...d, impact, cost, score: round((impact * d.confidence * d.speed) / cost) };
  }).sort((a, b) => b.score - a.score);
  return { plan, bets };
}

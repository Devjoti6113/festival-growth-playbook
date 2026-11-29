import type { Snapshot, Thresholds } from "./metrics";
import type { Task } from "./store";

export type AlertAction =
  | { kind: "campaign"; campaignId: string; label: string }
  | { kind: "ask"; question: string; label: string }
  | { kind: "tasks"; label: string }
  | { kind: "data"; label: string };
export type Alert = { id: string; level: "high" | "medium" | "info"; title: string; detail: string; actions: AlertAction[] };

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const pc = (n: number) => `${(n * 100).toFixed(0)}%`;

/** Up to five data-driven alerts for the Overview, most urgent first. Every figure comes from the snapshot. */
export function buildAlerts(s: Snapshot, tasks: Task[], th: Thresholds, today: string): Alert[] {
  const out: Alert[] = [];

  const stops = s.campaigns.filter((x) => x.flag === "stop" && x.funnel.spend > 0).sort((a, b) => b.funnel.spend - a.funnel.spend);
  if (stops.length > 2) {
    const spend = stops.reduce((a, c) => a + c.funnel.spend, 0);
    out.push({
      id: "stop-many", level: "high", title: `${stops.length} campaigns are past the Stop threshold`,
      detail: `${stops.map((c) => c.campaign_name).join(", ")} — ${inr(spend)} combined spend. ${s.totals.attended === 0 ? "No verified attendees are in the data yet; upload check-ins or move the as-of date before the event." : ""}`.trim(),
      actions: [{ kind: "ask", label: "Ask analyst", question: `${stops.length} campaigns are flagged Stop. Rank them by how much budget we would free up and say where it should go.` }],
    });
  }
  for (const c of stops.length > 2 ? [] : stops) {
    out.push({
      id: `stop-${c.campaign_id}`, level: "high",
      title: `${c.campaign_name} is past the Stop threshold`,
      detail: `${inr(c.funnel.spend)} spent, ${c.rates.costPerAttendee !== null ? `${inr(c.rates.costPerAttendee)} per attendee` : "no attendees"}${c.rates.showUp !== null ? `, ${pc(c.rates.showUp)} show-up` : ""} (stop at ≥ ${inr(th.stopMinCpa)} or ≤ ${pc(th.stopMaxShowUp)} show-up).`,
      actions: [{ kind: "campaign", campaignId: c.campaign_id, label: "Open campaign" }, { kind: "ask", label: "Ask analyst", question: `Why is ${c.campaign_name} flagged Stop, and where should its budget go instead? Propose a task if action is needed.` }],
    });
  }

  const g = s.goals;
  if (!s.eventStarted && g.registered.goal) {
    const gap = g.registered.goal - g.registered.actual;
    if (gap > 0) out.push({
      id: "reg-gap", level: "medium", title: `${gap.toLocaleString("en-IN")} registrations short of goal`,
      detail: `${g.registered.actual.toLocaleString("en-IN")} of ${g.registered.goal.toLocaleString("en-IN")} registered as of ${s.asOf} (${pc(g.registered.pct ?? 0)}).`,
      actions: [{ kind: "ask", label: "Ask analyst", question: `We are ${gap} registrations short of the goal as of ${s.asOf}. What is the current daily pace, what pace do we need, and which campaigns can close the gap?` }],
    });
  } else if (s.eventStarted && g.attended.goal && g.attended.actual < g.attended.goal) {
    const gap = g.attended.goal - g.attended.actual;
    out.push({
      id: "att-gap", level: "medium", title: `Attendance ${gap.toLocaleString("en-IN")} below goal`,
      detail: `${g.attended.actual.toLocaleString("en-IN")} unique verified attendees vs a goal of ${g.attended.goal.toLocaleString("en-IN")} (${pc(g.attended.pct ?? 0)}).`,
      actions: [{ kind: "ask", label: "Ask analyst", question: "Attendance finished below goal. Which funnel stage and which campaigns explain most of the shortfall, and what should change next season?" }],
    });
  }

  const su = s.totalsRates.showUp;
  if (s.eventStarted && su !== null && su < th.scaleMinShowUp) {
    const noShows = Math.max(0, s.totals.registered - s.attendedRegistered);
    out.push({
      id: "show-up", level: "medium", title: `Show-up is ${pc(su)}, below the ${pc(th.scaleMinShowUp)} scale bar`,
      detail: `${noShows.toLocaleString("en-IN")} registered people did not attend. Reminders and confirmations target this gap directly.`,
      actions: [{ kind: "ask", label: "Ask analyst", question: "Which campaigns have the weakest show-up, and how many extra attendees would an 8-point show-up lift add?" }],
    });
  }

  if (s.goals.budget.budget && s.goals.budget.spent > s.goals.budget.budget) {
    out.push({ id: "over-budget", level: "high", title: "Spend is over budget", detail: `${inr(s.goals.budget.spent)} spent against ${inr(s.goals.budget.budget)}.`, actions: [{ kind: "ask", label: "Ask analyst", question: "We are over budget. Which campaigns drove the overspend and what should be paused?" }] });
  }

  const overdue = tasks.filter((t) => t.status !== "done" && t.due_date && t.due_date < today);
  if (overdue.length) out.push({ id: "overdue", level: "medium", title: `${overdue.length} overdue task${overdue.length > 1 ? "s" : ""}`, detail: overdue.slice(0, 3).map((t) => `${t.title}${t.owner ? ` (${t.owner})` : ""}`).join("; "), actions: [{ kind: "tasks", label: "Open tasks" }] });

  if (s.quality.unknownCampaignIds.length) out.push({
    id: "unknown-campaign", level: "info", title: "Spend on unknown campaign IDs",
    detail: `${s.quality.unknownCampaignIds.join(", ")}: ${inr(s.quality.unknownCampaignSpend)} counted in totals but under no campaign.`,
    actions: [{ kind: "data", label: "Open data" }],
  });

  const rank = { high: 0, medium: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level]).slice(0, 5);
}

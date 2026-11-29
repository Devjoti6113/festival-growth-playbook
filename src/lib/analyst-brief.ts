import type { ToolCtx } from "./analyst-tools";
import { bottlenecks, computeSnapshot } from "./metrics";
import { runPlan } from "./planner";
import { fmtDate, inr, int, pct } from "./format";

/**
 * The analyst's "brief": one flat, ordered list of facts about the workspace as it is right now,
 * computed by the same metrics engine as every screen. It serves three jobs:
 *   1. sent with every question, so most answers need no data lookup round at all;
 *   2. compared with the brief of the previous answer, so the analyst is told exactly what changed
 *      (before -> after) when data, date, settings or tasks change mid-conversation;
 *   3. rendered for people in the chat's activity log.
 * Every number is calculated here in code; the model never has to derive them.
 */
export type FactUnit = "inr" | "inr2" | "count" | "share" | "multiple" | "number" | "text";
export type Fact = {
  /** Stable dotted path, e.g. `campaign.C02.cost_per_attendee`. */
  key: string;
  label: string;
  value: number | string | null;
  unit: FactUnit;
  /** 1 = headline, 2 = campaign essentials and settings, 3 = supporting detail. Orders the change list. */
  rank: 1 | 2 | 3;
};
export type Change = { key: string; label: string; before: string; after: string; delta: string | null; rank: 1 | 2 | 3 };
export type ChangeSummary = { changes: Change[]; shown: Change[]; hidden: number };

const round = (n: number | null | undefined, digits: number) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 10 ** digits) / 10 ** digits);

/** How a fact's value is written for people. Changes are detected on this text, so invisible rounding noise is ignored. */
export function formatFact(value: Fact["value"], unit: FactUnit): string {
  if (value === null || value === "") return "—";
  if (typeof value === "string") return value;
  switch (unit) {
    case "inr": return inr(value);
    case "inr2": return inr(value, 2);
    case "count": return int(value);
    case "share": return pct(value);
    case "multiple": return `${round(value, 2)}×`;
    default: return String(round(value, 3));
  }
}

function formatDelta(before: Fact["value"], after: Fact["value"], unit: FactUnit): string | null {
  if (typeof before !== "number" || typeof after !== "number") return null;
  const d = after - before;
  const sign = d > 0 ? "+" : d < 0 ? "−" : "±";
  const abs = Math.abs(d);
  switch (unit) {
    case "inr": return `${sign}${inr(abs)}`;
    case "inr2": return `${sign}${inr(abs, 2)}`;
    case "count": return `${sign}${int(abs)}`;
    case "share": return `${sign}${(abs * 100).toFixed(1)} pts`;
    case "multiple": return `${sign}${round(abs, 2)}×`;
    default: return `${sign}${round(abs, 3)}`;
  }
}

export type BriefInput = ToolCtx & { changedSheets?: string[] };

export function buildBrief(ctx: BriefInput): Fact[] {
  const s = computeSnapshot(ctx.dataset, ctx.asOf, ctx.thresholds);
  const facts: Fact[] = [];
  const add = (key: string, label: string, value: Fact["value"], unit: FactUnit, rank: Fact["rank"]) => { facts.push({ key, label, value: typeof value === "number" && !Number.isFinite(value) ? null : value, unit, rank }); };
  const { event } = ctx.dataset;
  const t = s.totals;
  const g = s.goals;
  const gap = (goal: number | null, actual: number) => (goal === null ? null : goal - actual);

  add("date.selected", "Selected date", s.asOf, "text", 1);
  add("date.records_from", "Records start", event.history_start, "text", 3);
  add("date.records_to", "Records end", event.history_end, "text", 3);
  add("date.event_held", "Event held by the selected date", s.eventStarted ? "yes" : "no — attendance cannot exist yet", "text", 1);
  add("date.event_starts", "Event start", event.event_starts_at.slice(0, 10), "text", 3);
  add("targets.version", "Targets in force", s.target?.target_version ?? "none", "text", 1);
  add("data.source", "Workbook", ctx.changedSheets?.length ? `edited: ${[...ctx.changedSheets].sort().join(", ")}` : "original 2025 workbook", "text", 2);

  add("headline.attended", "Unique verified attendees", g.attended.actual, "count", 1);
  add("headline.attended_goal", "Attendee goal", g.attended.goal, "count", 1);
  add("headline.attended_pct_of_goal", "Attendees vs goal", round(g.attended.pct, 4), "share", 2);
  add("headline.attended_gap_to_goal", "Attendees still needed for goal", gap(g.attended.goal, g.attended.actual), "count", 2);
  add("headline.walk_ins", "Walk-in attendees (no registration)", s.walkIns, "count", 2);
  add("headline.attendees_with_registration", "Attendees who had registered", s.attendedRegistered, "count", 3);
  add("headline.registered", "Registered people", g.registered.actual, "count", 1);
  add("headline.registered_goal", "Registration goal", g.registered.goal, "count", 1);
  add("headline.registered_pct_of_goal", "Registrations vs goal", round(g.registered.pct, 4), "share", 2);
  add("headline.registered_gap_to_goal", "Registrations still needed for goal", gap(g.registered.goal, g.registered.actual), "count", 2);
  add("headline.identified", "Identified people", g.identified.actual, "count", 1);
  add("headline.identified_goal", "Identified-people goal", g.identified.goal, "count", 2);
  add("headline.identified_pct_of_goal", "Identified people vs goal", round(g.identified.pct, 4), "share", 3);
  add("headline.net_spend", "Net marketing spend", round(g.budget.spent, 2), "inr", 1);
  add("headline.budget", "Marketing budget", g.budget.budget, "inr", 1);
  add("headline.budget_used", "Budget used", round(g.budget.pct, 4), "share", 2);
  add("headline.budget_remaining", "Budget remaining", g.budget.budget === null ? null : round(g.budget.budget - g.budget.spent, 2), "inr", 2);
  add("headline.confirmed", "Confirmed (latest status)", t.confirmed, "count", 2);
  add("headline.cancelled", "Cancelled", t.cancelled, "count", 2);
  add("headline.waitlisted", "Waitlisted", t.waitlisted, "count", 3);
  add("headline.interested", "Interested, not decided", t.interested, "count", 3);
  add("headline.opt_outs", "Opt-outs", t.optOuts, "count", 3);
  add("headline.identified_not_registered", "Identified people who never registered", Math.max(0, t.identified - t.registered), "count", 3);
  add("headline.no_shows", "Registered no-shows", s.eventStarted ? Math.max(0, t.registered - s.attendedRegistered) : null, "count", 2);
  add("events.impressions", "Impressions (anonymous events, not people)", t.impressions, "count", 3);
  add("events.clicks", "Clicks (anonymous events)", t.clicks, "count", 3);
  add("events.landing_sessions", "Landing sessions (anonymous events)", t.sessions, "count", 3);
  add("events.registration_starts", "Registration starts (anonymous events)", t.registrationStarts, "count", 3);

  const rates = s.totalsRates;
  add("rates.cost_per_attendee", "Blended cost per attendee", round(rates.costPerAttendee, 2), "inr2", 1);
  add("rates.cost_per_registration", "Blended cost per registration", round(rates.costPerRegistration, 2), "inr2", 2);
  add("rates.show_up", "Show-up rate (registered → attended)", round(rates.showUp, 4), "share", 1);
  add("rates.identified_to_registered", "Identified → registered", round(rates.identifiedToRegistered, 4), "share", 2);
  add("rates.registered_to_confirmed", "Registered → confirmed", round(rates.registeredToConfirmed, 4), "share", 3);
  add("rates.click_through", "Click-through rate", round(rates.ctr, 4), "share", 3);
  add("rates.click_to_session", "Click → landing session", round(rates.clickToSession, 4), "share", 3);

  for (const d of s.dayVisitors) add(`days.${d.day}`, `Verified visitors on ${fmtDate(d.day)}`, d.visitors, "count", 2);
  add("days.peak_day_share", "Peak day's share of unique attendees", round(s.peakDayShare, 4), "share", 3);
  add("days.came_both_days", "Attendees who came both days", round(s.repeatVisitorShare, 4), "share", 3);

  const th = ctx.thresholds;
  add("thresholds.scale_max_cost_per_attendee", "Scale if cost per attendee ≤", th.scaleMaxCpa, "inr", 2);
  add("thresholds.scale_min_show_up", "…and show-up ≥", th.scaleMinShowUp, "share", 2);
  add("thresholds.stop_min_cost_per_attendee", "Stop if cost per attendee ≥", th.stopMinCpa, "inr", 2);
  add("thresholds.stop_max_show_up", "…or show-up ≤", th.stopMaxShowUp, "share", 2);

  // How the campaigns compare with each other. Handed over ready-made so an answer never has to
  // rest on one familiar campaign or on the blended average alone.
  const blendedCost = rates.costPerAttendee;
  const costed = s.campaigns.filter((c) => c.rates.costPerAttendee !== null && c.funnel.attended > 0 && c.funnel.spend > 0);
  const byCost = [...costed].sort((a, b) => (a.rates.costPerAttendee as number) - (b.rates.costPerAttendee as number));
  const byAttendees = [...s.campaigns].sort((a, b) => b.funnel.attended - a.funnel.attended);
  const shown = s.campaigns.filter((c) => c.rates.showUp !== null && c.funnel.registered > 0);
  const byShowUp = [...shown].sort((a, b) => (b.rates.showUp as number) - (a.rates.showUp as number));
  const cheapest = byCost[0];
  const dearest = byCost[byCost.length - 1];
  add("spread.campaigns", "Campaigns in the data", s.campaigns.length, "count", 2);
  add("spread.campaigns_with_spend_and_attendees", "Campaigns with both spend and attendees", costed.length, "count", 3);
  add("spread.lowest_cost_campaign", "Lowest cost per attendee · campaign", cheapest?.campaign_name ?? null, "text", 2);
  add("spread.lowest_cost_per_attendee", "Lowest cost per attendee", round(cheapest?.rates.costPerAttendee, 2), "inr2", 2);
  add("spread.highest_cost_campaign", "Highest cost per attendee · campaign", dearest?.campaign_name ?? null, "text", 2);
  add("spread.highest_cost_per_attendee", "Highest cost per attendee", round(dearest?.rates.costPerAttendee, 2), "inr2", 2);
  add("spread.highest_vs_lowest_cost", "Highest cost per attendee as a multiple of the lowest", cheapest && dearest && cheapest.rates.costPerAttendee ? round((dearest.rates.costPerAttendee as number) / cheapest.rates.costPerAttendee, 2) : null, "multiple", 3);
  add("spread.campaigns_costlier_than_blended", "Campaigns costlier per attendee than blended", blendedCost === null ? null : costed.filter((c) => (c.rates.costPerAttendee as number) > blendedCost).length, "count", 3);
  add("spread.largest_campaign", "Largest campaign by attendees", s.eventStarted ? byAttendees[0]?.campaign_name ?? null : null, "text", 2);
  add("spread.largest_campaign_attendee_share", "Largest campaign's share of attendees", round(s.eventStarted ? byAttendees[0]?.shareOfAttendees : null, 4), "share", 3);
  add("spread.top_two_attendee_share", "Two largest campaigns' share of attendees", s.eventStarted && byAttendees.length > 1 ? round((byAttendees[0]?.shareOfAttendees ?? 0) + (byAttendees[1]?.shareOfAttendees ?? 0), 4) : null, "share", 3);
  add("spread.walk_in_share_of_attendees", "Walk-ins' share of attendees", t.attended > 0 ? round(s.walkIns / t.attended, 4) : null, "share", 3);
  add("spread.highest_show_up_campaign", "Highest show-up · campaign", s.eventStarted ? byShowUp[0]?.campaign_name ?? null : null, "text", 3);
  add("spread.highest_show_up", "Highest show-up", round(s.eventStarted ? byShowUp[0]?.rates.showUp : null, 4), "share", 3);
  add("spread.lowest_show_up_campaign", "Lowest show-up · campaign", s.eventStarted ? byShowUp[byShowUp.length - 1]?.campaign_name ?? null : null, "text", 3);
  add("spread.lowest_show_up", "Lowest show-up", round(s.eventStarted ? byShowUp[byShowUp.length - 1]?.rates.showUp : null, 4), "share", 3);

  const weak = bottlenecks(s);
  for (const c of s.campaigns) {
    const k = `campaign.${c.campaign_id}`;
    const n = c.campaign_name;
    const meta = ctx.dataset.campaigns.find((m) => m.campaign_id === c.campaign_id);
    const b = weak.find((x) => x.campaign_id === c.campaign_id);
    add(`${k}.name`, `${n} · name`, n, "text", 3);
    add(`${k}.channel`, `${n} · channel`, c.channel, "text", 3);
    add(`${k}.owner`, `${n} · owner`, c.owner_name, "text", 3);
    add(`${k}.status`, `${n} · status`, c.status, "text", 2);
    add(`${k}.spend`, `${n} · spend`, round(c.funnel.spend, 2), "inr", 2);
    add(`${k}.planned_budget`, `${n} · planned budget`, meta?.planned_budget_inr ?? null, "inr", 3);
    add(`${k}.identified`, `${n} · identified people`, c.funnel.identified, "count", 3);
    add(`${k}.registered`, `${n} · registered`, c.funnel.registered, "count", 2);
    add(`${k}.confirmed`, `${n} · confirmed`, c.funnel.confirmed, "count", 3);
    add(`${k}.cancelled`, `${n} · cancelled`, c.funnel.cancelled, "count", 3);
    add(`${k}.attended`, `${n} · attended`, c.funnel.attended, "count", 2);
    add(`${k}.show_up`, `${n} · show-up`, round(c.rates.showUp, 4), "share", 2);
    add(`${k}.cost_per_registration`, `${n} · cost per registration`, round(c.rates.costPerRegistration, 2), "inr2", 3);
    add(`${k}.cost_per_attendee`, `${n} · cost per attendee`, round(c.rates.costPerAttendee, 2), "inr2", 2);
    add(`${k}.share_of_spend`, `${n} · share of spend`, round(c.shareOfSpend, 4), "share", 3);
    add(`${k}.share_of_attendees`, `${n} · share of attendees`, round(c.shareOfAttendees, 4), "share", 3);
    add(`${k}.attendee_share_minus_spend_share`, `${n} · attendee share minus spend share`, c.shareOfAttendees === null || c.shareOfSpend === null ? null : round(c.shareOfAttendees - c.shareOfSpend, 4), "share", 3);
    add(`${k}.cost_vs_blended`, `${n} · cost per attendee as a multiple of blended`, c.rates.costPerAttendee !== null && blendedCost ? round(c.rates.costPerAttendee / blendedCost, 2) : null, "multiple", 3);
    add(`${k}.rank_by_attendees`, `${n} · rank by attendees (1 = most)`, s.eventStarted ? byAttendees.findIndex((x) => x.campaign_id === c.campaign_id) + 1 : null, "number", 3);
    add(`${k}.rank_by_cost_per_attendee`, `${n} · rank by cost per attendee (1 = cheapest)`, byCost.findIndex((x) => x.campaign_id === c.campaign_id) + 1 || null, "number", 3);
    add(`${k}.no_shows`, `${n} · registered no-shows`, s.eventStarted ? Math.max(0, c.funnel.registered - c.attendedRegistered) : null, "count", 3);
    add(`${k}.decision`, `${n} · decision flag`, c.flag, "text", 2);
    add(`${k}.decision_reason`, `${n} · reason for flag`, c.flagReason, "text", 3);
    add(`${k}.weakest_stage`, `${n} · weakest funnel stage vs blended`, b ? `${b.stage}: ${pct(b.value)} vs ${pct(b.blended)} blended` : null, "text", 3);
  }

  // 2026 planning model: always built on the full record, like the Planner screen.
  const full = s.asOf === event.history_end ? s : computeSnapshot(ctx.dataset, event.history_end, ctx.thresholds);
  const plan = runPlan(full, ctx.plan);
  add("plan.budget", "2026 plan · budget", plan.budget, "inr", 2);
  add("plan.budget_source", "2026 plan · budget source", plan.budgetSource, "text", 2);
  add("plan.projected", "2026 plan · attendance projected from registrations × assumed show-up (no check-ins yet)", plan.projected ? "yes" : "no", "text", 2);
  add("plan.capacity_per_day", "2026 plan · venue capacity per day", ctx.plan.capacityPerDay, "count", 2);
  add("plan.same_mix_attendees", "2026 plan · same-mix attendees (model)", round(plan.sameMix.attendees, 0), "count", 2);
  add("plan.base_attendees", "2026 plan · base target (model, capped by venue)", round(plan.capacity.baseCapped, 0), "count", 2);
  add("plan.stretch_attendees", "2026 plan · stretch target (model, capped by venue)", round(plan.capacity.stretchCapped, 0), "count", 2);
  add("plan.base_spend", "2026 plan · base spend actually allocated", round(plan.base.spend, 0), "inr", 3);
  add("plan.unique_capacity_limit", "2026 plan · unique attendees the venue allows", round(plan.capacity.uniqueLimit, 0), "count", 3);
  add("plan.limiting_factor", "2026 plan · limiting factor", plan.capacity.binding, "text", 2);
  add("plan.elasticity_base", "2026 plan · base response elasticity (assumption)", ctx.plan.elasticityBase, "number", 3);
  add("plan.elasticity_stretch", "2026 plan · stretch response elasticity (assumption)", ctx.plan.elasticityStretch, "number", 3);
  add("plan.max_scale", "2026 plan · maximum scale × 2025 spend (assumption)", ctx.plan.maxScale, "multiple", 3);
  add("plan.show_up_assumption", "2026 plan · pre-event show-up assumption", ctx.plan.showUpAssumption, "share", 3);
  for (const idea of plan.stretch.ideas) add(`plan.idea.${idea.key}`, `2026 plan · ${idea.name} · modelled attendees`, round(idea.attendees, 0), "count", 3);

  const byStatus = (status: string) => ctx.tasks.filter((x) => x.status === status).length;
  add("tasks.total", "Tasks", ctx.tasks.length, "count", 2);
  add("tasks.todo", "Tasks to do", byStatus("todo"), "count", 3);
  add("tasks.in_progress", "Tasks in progress", byStatus("in_progress"), "count", 3);
  add("tasks.done", "Tasks done", byStatus("done"), "count", 3);
  add("tasks.blocked", "Tasks blocked", byStatus("blocked"), "count", 3);
  add("tasks.open", "Open tasks", ctx.tasks.filter((x) => x.status !== "done").slice(0, 10).map((x) => `${x.title} (${x.owner ?? "no owner"}, ${x.status.replace("_", " ")}${x.due_date ? `, due ${x.due_date}` : ""})`).join("; ") || "none", "text", 3);

  const q = s.quality;
  add("quality.duplicate_rows_removed", "Duplicate rows removed before counting", q.duplicateDailyRows + q.duplicateHistoryRows + q.duplicateCheckins + q.duplicatePeople + q.duplicateInteractions + q.duplicateRegistrations, "count", 3);
  add("quality.non_external_people_excluded", "Internal / staff / test people excluded", Object.values(q.nonExternalPeople).reduce((a, b) => a + b, 0), "count", 3);
  add("quality.checkins_not_admitted", "Denied or pending check-ins excluded", q.checkinsDenied + q.checkinsPending, "count", 3);
  add("quality.checkins_unverified", "Unverified check-ins excluded", q.checkinsUnverified, "count", 3);
  add("quality.repeat_admissions", "Repeat admissions beyond the first per person", q.repeatAdmissions, "count", 3);
  add("quality.vendor_credit_rows", "Negative spend rows (vendor credits, kept in net spend)", q.negativeSpendRows, "count", 3);
  return facts;
}

/** Nested JSON for the model: `campaign.C02.spend` becomes { campaign: { C02: { spend } } }. Raw numbers, no formatting. */
export function briefForModel(facts: Fact[]): string {
  const root: Record<string, unknown> = {};
  for (const f of facts) {
    const parts = f.key.split(".");
    let node = root;
    for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as Record<string, unknown>;
    node[parts[parts.length - 1] as string] = f.value;
  }
  return JSON.stringify(root);
}

/** What visibly changed between two briefs, most important first. */
export function diffBriefs(before: Fact[], after: Fact[], limit = 40): ChangeSummary {
  const old = new Map(before.map((f) => [f.key, f]));
  const changes: Change[] = [];
  const seen = new Set<string>();
  for (const f of after) {
    seen.add(f.key);
    const prev = old.get(f.key);
    const was = prev ? formatFact(prev.value, prev.unit) : "not present";
    const now = formatFact(f.value, f.unit);
    if (was !== now) changes.push({ key: f.key, label: f.label, before: was, after: now, delta: prev ? formatDelta(prev.value, f.value, f.unit) : null, rank: f.rank });
  }
  for (const f of before) if (!seen.has(f.key)) changes.push({ key: f.key, label: f.label, before: formatFact(f.value, f.unit), after: "removed", delta: null, rank: f.rank });
  const ordered = changes.map((c, i) => ({ c, i })).sort((a, b) => a.c.rank - b.c.rank || a.i - b.i).map((x) => x.c);
  return { changes: ordered, shown: ordered.slice(0, limit), hidden: Math.max(0, ordered.length - limit) };
}

export const describeChange = (c: Change) => `${c.label}: ${c.before} → ${c.after}${c.delta ? ` (${c.delta})` : ""}`;

/** The note placed in the model's conversation when the workspace changed after its last answer. */
export function changeNote(summary: ChangeSummary): string {
  const head = "[Workspace update — written by the app, not typed by the user]";
  if (!summary.changes.length) {
    return `${head}\nThe underlying records, settings or tasks were edited since your last answer, but no figure in the snapshot changed. Weekly or daily detail may differ: re-read it with a tool only if the question depends on it. Earlier conclusions stand unless that detail matters.`;
  }
  const lines = summary.shown.map((c) => `- ${describeChange(c)}`).join("\n");
  const more = summary.hidden ? `\n- …and ${summary.hidden} more changed values; the snapshot holds every current value.` : "";
  return `${head}\nSince your last answer the workspace changed (before → now):\n${lines}${more}\nYour earlier answers in this conversation describe the PREVIOUS state. If the next question relates to them or to these items, say what it was before, what it is now, and whether your conclusion stays the same, gets stronger, weakens or reverses. Never present a previous-state number as current.`;
}

/** One-line description of the data just read, for the activity log. */
export function briefHeadline(facts: Fact[]): string {
  const get = (key: string) => { const f = facts.find((x) => x.key === key); return f ? formatFact(f.value, f.unit) : "—"; };
  const campaigns = new Set(facts.filter((f) => f.key.startsWith("campaign.")).map((f) => f.key.split(".")[1])).size;
  return `${campaigns} campaigns · ${get("headline.registered")} registered · ${get("headline.attended")} attended · ${get("headline.net_spend")} spent · as of ${fmtDate(String(facts.find((f) => f.key === "date.selected")?.value ?? ""))}`;
}

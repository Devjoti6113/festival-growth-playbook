import type { Dataset } from "./data/types";
import { bottlenecks, computeSnapshot, weeklySeries, type Snapshot, type Thresholds } from "./metrics";
import { capacitySweep, runPlan, type PlanSettings } from "./planner";
import type { Task } from "./store";
import { futureDueDate, todayLocal } from "./dates";

/** Tool definitions shared by the server (sent to the model) and the browser (executed on current data). */
export const ANALYST_TOOLS = [
  {
    type: "function" as const,
    name: "get_overview",
    description: "Headline numbers for the whole festival at ANOTHER date than the one in the workspace snapshot: funnel totals, goals in force at that date (target version), budget, conversion rates, walk-ins, day visitors, every target version. The snapshot already holds these for the selected date.",
    parameters: { type: "object", properties: { as_of: { type: ["string", "null"], description: "YYYY-MM-DD end-of-day snapshot. null = date currently selected in the app." } }, required: ["as_of"], additionalProperties: false },
  },
  {
    type: "function" as const,
    name: "get_campaigns",
    description: "Per-campaign funnel, rates, spend, cost per attendee/registration, share of spend vs attendees, the scale/change/stop flag and its reason, and each campaign's weakest funnel stage vs blended. The snapshot already holds the main figures for the selected date; call this for another date or for the full funnel detail (impressions, clicks, sessions, waitlisted, opt-outs).",
    parameters: { type: "object", properties: { as_of: { type: ["string", "null"] }, campaign: { type: ["string", "null"], description: "Campaign id (C01) or name; null = all" } }, required: ["as_of", "campaign"], additionalProperties: false },
  },
  {
    type: "function" as const,
    name: "get_weekly_trend",
    description: "Weekly spend, landing sessions, new identified people and new registrations (with cumulative values), optionally for one campaign. Use for trend / pacing / 'what changed' questions.",
    parameters: { type: "object", properties: { as_of: { type: ["string", "null"] }, campaign: { type: ["string", "null"] } }, required: ["as_of", "campaign"], additionalProperties: false },
  },
  {
    type: "function" as const,
    name: "get_data_quality",
    description: "Data cleaning facts: duplicates removed, internal/staff/test people excluded, denied/pending/unverified check-ins, repeat admissions, vendor credits (negative spend), walk-ins. Use when asked how numbers were counted or why totals differ.",
    parameters: { type: "object", properties: { as_of: { type: ["string", "null"] } }, required: ["as_of"], additionalProperties: false },
  },
  {
    type: "function" as const,
    name: "get_tasks",
    description: "Full task details (description, priority, linked campaign, source). The snapshot already lists open task titles, owners, statuses and due dates.",
    parameters: { type: "object", properties: { status: { type: ["string", "null"], description: "todo | in_progress | done | blocked; null = all" } }, required: ["status"], additionalProperties: false },
  },
  {
    type: "function" as const,
    name: "run_plan",
    description: "2026 planning model built on the current data: same-mix vs reallocated base case, stretch case with the four growth ideas, campaign allocation, venue capacity check. Override budget or capacity to test what-ifs. All curve parameters are ASSUMPTIONS and returned as such.",
    parameters: { type: "object", properties: { budget: { type: ["number", "null"] }, capacity_per_day: { type: ["number", "null"] }, include_capacity_sweep: { type: "boolean" } }, required: ["budget", "capacity_per_day", "include_capacity_sweep"], additionalProperties: false },
  },
  {
    type: "function" as const,
    name: "calculate",
    description: "Exact arithmetic for every derived number that is not already in the workspace snapshot, a workspace-update note or a tool result (differences, ratios, required rates, what-ifs). Put ALL the expressions you need into ONE call. Supports + - * / ( ) % and decimals.",
    parameters: {
      type: "object",
      properties: { expressions: { type: "array", description: "Every calculation needed for this answer", items: { type: "object", properties: { label: { type: "string" }, expression: { type: "string" } }, required: ["label", "expression"], additionalProperties: false } } },
      required: ["expressions"],
      additionalProperties: false,
    },
  },
  {
    type: "function" as const,
    name: "propose_task",
    description: "Propose a trackable task in the management tool. It is NOT created until the user clicks Confirm in the chat. Use when the user asks to act on an insight.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string", description: "What to do and the evidence behind it" },
        campaign_id: { type: ["string", "null"] },
        owner: { type: ["string", "null"] },
        due_date: { type: ["string", "null"], description: "YYYY-MM-DD; must be today's real date or later (the app moves past dates to today + 7 days)" },
        priority: { type: "string", enum: ["low", "medium", "high"] },
      },
      required: ["title", "description", "campaign_id", "owner", "due_date", "priority"],
      additionalProperties: false,
    },
  },
];

export type ToolCtx = { dataset: Dataset; thresholds: Thresholds; plan: PlanSettings; tasks: Task[]; asOf: string; /** Real calendar date (YYYY-MM-DD), used only for task deadlines. */ today?: string };
export type ProposedTask = { title: string; description: string; campaign_id: string | null; owner: string | null; due_date: string | null; priority: string; due_date_adjusted?: boolean };

const r = (n: number | null | undefined, d = 2) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);

function snap(ctx: ToolCtx, asOf: unknown): Snapshot | { error: string } {
  const a = typeof asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? asOf : ctx.asOf;
  const { history_start, history_end } = ctx.dataset.event;
  if (a < history_start) return { error: `No data before ${history_start}. Records cover ${history_start} to ${history_end}.` };
  return computeSnapshot(ctx.dataset, a, ctx.thresholds);
}

function findCampaign(ctx: ToolCtx, q: unknown) {
  if (typeof q !== "string" || !q) return null;
  const s = q.toLowerCase();
  return ctx.dataset.campaigns.find((c) => c.campaign_id.toLowerCase() === s || c.campaign_name.toLowerCase() === s || c.campaign_name.toLowerCase().includes(s)) ?? undefined;
}

/** Safe arithmetic evaluator (no eval). */
export function calc(expr: string): number {
  const t = expr.replace(/[,₹\s]/g, "").replace(/%/g, "/100");
  let i = 0;
  const peek = () => t[i];
  const num = (): number => {
    if (peek() === "(") { i++; const v = add(); if (t[i] !== ")") throw new Error("Missing )"); i++; return v; }
    if (peek() === "-") { i++; return -num(); }
    const m = t.slice(i).match(/^\d+(\.\d+)?(e[+-]?\d+)?/i);
    if (!m) throw new Error(`Unexpected '${t.slice(i, i + 5)}'`);
    i += m[0].length;
    return Number(m[0]);
  };
  const mul = (): number => { let v = num(); while (peek() === "*" || peek() === "/") { const o = t[i++]; const w = num(); v = o === "*" ? v * w : v / w; } return v; };
  const add = (): number => { let v = mul(); while (peek() === "+" || peek() === "-") { const o = t[i++]; const w = mul(); v = o === "+" ? v + w : v - w; } return v; };
  const v = add();
  if (i !== t.length) throw new Error(`Unexpected '${t.slice(i)}'`);
  return v;
}

export function executeTool(name: string, args: Record<string, unknown>, ctx: ToolCtx): { result: unknown; proposal?: ProposedTask } {
  switch (name) {
    case "get_overview": {
      const s = snap(ctx, args["as_of"]);
      if ("error" in s) return { result: s };
      return {
        result: {
          as_of: s.asOf, event: s.eventName, event_held_by_this_date: s.eventStarted,
          target_version_in_force: s.target?.target_version ?? null, target_effective_at: s.target?.effective_at ?? null,
          goals: s.goals, funnel_totals: s.totals,
          rates: Object.fromEntries(Object.entries(s.totalsRates).map(([k, v]) => [k, r(v, 4)])),
          attendees_with_registration: s.attendedRegistered, walk_in_attendees: s.walkIns,
          unique_visitors_by_day: s.dayVisitors, peak_day_share_of_unique: r(s.peakDayShare, 4), repeat_visit_share: r(s.repeatVisitorShare, 4),
          all_targets: ctx.dataset.targets,
          definitions: "attended = distinct external people with admitted+verified check-in; registered = distinct external people with a registration; confirmed/cancelled/waitlisted/interested = latest status on that date; spend = net posted INR (vendor credits negative); attribution = registration campaign, else first-touch, else unattributed (walk-ins). Impressions/clicks/sessions are anonymous events, not people.",
        },
      };
    }
    case "get_campaigns": {
      const s = snap(ctx, args["as_of"]);
      if ("error" in s) return { result: s };
      const c = findCampaign(ctx, args["campaign"]);
      if (c === undefined) return { result: { error: `No campaign matches '${String(args["campaign"])}'. Known: ${ctx.dataset.campaigns.map((x) => `${x.campaign_id} ${x.campaign_name}`).join(", ")}` } };
      const bn = bottlenecks(s);
      const rows = s.campaigns.filter((x) => !c || x.campaign_id === c.campaign_id).map((x) => {
        const meta = ctx.dataset.campaigns.find((m) => m.campaign_id === x.campaign_id);
        return {
          id: x.campaign_id, name: x.campaign_name, channel: x.channel, owner: x.owner_name, status: x.status,
          planned: meta ? { start: meta.planned_start_at, end: meta.planned_end_at, planned_budget_inr: meta.planned_budget_inr ?? null } : null,
          funnel: x.funnel, attendees_with_registration: x.attendedRegistered,
          rates: Object.fromEntries(Object.entries(x.rates).map(([k, v]) => [k, r(v, 4)])),
          share_of_spend: r(x.shareOfSpend, 4), share_of_attendees: r(x.shareOfAttendees, 4),
          flag: x.flag, flag_reason: x.flagReason,
          weakest_stage_vs_blended: bn.find((b) => b.campaign_id === x.campaign_id) ?? null,
        };
      });
      return { result: { as_of: s.asOf, thresholds: ctx.thresholds, blended_rates: Object.fromEntries(Object.entries(s.totalsRates).map(([k, v]) => [k, r(v, 4)])), campaigns: rows, unattributed: s.unattributed } };
    }
    case "get_weekly_trend": {
      const c = findCampaign(ctx, args["campaign"]);
      if (c === undefined) return { result: { error: `No campaign matches '${String(args["campaign"])}'` } };
      const a = typeof args["as_of"] === "string" ? (args["as_of"] as string) : ctx.asOf;
      return { result: { as_of: a, campaign: c?.campaign_name ?? "all", note: "Weeks start Monday. Registrations = first registration of distinct external people.", weeks: weeklySeries(ctx.dataset, a, c?.campaign_id) } };
    }
    case "get_data_quality": {
      const s = snap(ctx, args["as_of"]);
      if ("error" in s) return { result: s };
      return { result: { as_of: s.asOf, ...s.quality } };
    }
    case "get_tasks": {
      const st = typeof args["status"] === "string" ? args["status"] : null;
      return { result: { tasks: ctx.tasks.filter((t) => !st || t.status === st).map((t) => ({ title: t.title, owner: t.owner, due_date: t.due_date, status: t.status, priority: t.priority, campaign_id: t.campaign_id, description: t.description, source: t.source })) } };
    }
    case "run_plan": {
      const s = computeSnapshot(ctx.dataset, ctx.dataset.event.history_end, ctx.thresholds);
      const p = { ...ctx.plan };
      if (typeof args["budget"] === "number") { p.budget = args["budget"] as number; p.budgetMode = 1; }
      if (typeof args["capacity_per_day"] === "number") p.capacityPerDay = args["capacity_per_day"] as number;
      const res = runPlan(s, p);
      const out: Record<string, unknown> = {
        based_on: `full dataset to ${ctx.dataset.event.history_end}`,
        assumptions: { budget: res.budget, budget_source: res.budgetSource, attendance_projected_from_registrations: res.projected, capacity_per_day: p.capacityPerDay, elasticity_base: p.elasticityBase, elasticity_stretch: p.elasticityStretch, max_scale_vs_last_spend: p.maxScale, min_scale: p.minScale, show_up_assumption: p.showUpAssumption, show_up_assumption_usage: "Pre-event projection only; this full-history allocation model uses observed attendance and observed show-up for idea calculations.", ideas: p.ideas, curve: "attendees = last_attendees × (new_spend / last_spend)^elasticity — ASSUMPTION, not observed" },
        same_mix_spend: r(res.sameMix.spend, 0), base_spend: r(res.base.spend, 0), stretch_spend: r(res.stretch.spend, 0),
        same_mix_attendees: r(res.sameMix.attendees, 0), base_attendees: r(res.base.attendees, 0), stretch_attendees: r(res.stretch.attendees, 0),
        walk_ins_held_constant: res.walkIns,
        base_allocation: res.base.campaigns.map((c) => ({ name: c.campaign_name, spend_last: c.spend2025, spend_plan: c.spend, attendees_last: c.attendees2025, attendees_plan: r(c.attendees, 0), marginal_cost_per_attendee: r(c.marginalCpa, 0) })),
        stretch_ideas: res.stretch.ideas.map((i) => ({ ...i, attendees: r(i.attendees, 0), costPerAttendee: r(i.costPerAttendee, 0) })),
        capacity: { ...res.capacity, uniqueLimit: r(res.capacity.uniqueLimit, 0), baseCapped: r(res.capacity.baseCapped, 0), stretchCapped: r(res.capacity.stretchCapped, 0) },
        warnings: res.warnings,
      };
      if (args["include_capacity_sweep"]) out["capacity_sweep"] = capacitySweep(s, p).map((x) => ({ ...x, uniqueLimit: r(x.uniqueLimit, 0), base: r(x.base, 0), stretch: r(x.stretch, 0), maxReachable: r(x.maxReachable, 0), costPerAttendeeAtFill: r(x.costPerAttendeeAtFill, 0) }));
      return { result: out };
    }
    case "calculate": {
      const one = (label: unknown, expression: unknown) => {
        try { return { label, expression, value: r(calc(String(expression)), 6) }; }
        catch (e) { return { label, expression, error: (e as Error).message }; }
      };
      // One call may carry every calculation an answer needs, so arithmetic costs a single round trip.
      if (Array.isArray(args["expressions"])) return { result: { results: (args["expressions"] as { label?: unknown; expression?: unknown }[]).slice(0, 40).map((x) => one(x?.label, x?.expression)) } };
      const single = one(args["label"], args["expression"]);
      return { result: "error" in single ? { error: single.error } : single };
    }
    case "propose_task": {
      const p: ProposedTask = {
        title: String(args["title"] ?? "Untitled"), description: String(args["description"] ?? ""),
        campaign_id: (args["campaign_id"] as string | null) ?? null, owner: (args["owner"] as string | null) ?? null,
        due_date: null, priority: String(args["priority"] ?? "medium"),
      };
      // Deadlines are enforced in code: a missing, invalid or past date becomes today + 7 days.
      const due = futureDueDate(args["due_date"], ctx.today ?? todayLocal());
      p.due_date = due.due_date;
      if (due.adjusted) p.due_date_adjusted = true;
      return { result: { status: "awaiting_user_confirmation", note: "Shown to the user with Confirm / Discard buttons. Do not say it was created.", due_date: p.due_date, ...(p.due_date_adjusted ? { due_date_note: "The requested due date was in the past or invalid, so it was moved to 7 days from today." } : {}) }, proposal: p };
    }
    default:
      return { result: { error: `Unknown tool ${name}` } };
  }
}

import { fmtDate, inr, int } from "./format";
import type { ActivityStep } from "./analyst-history";

/**
 * Plain-language description of each thing the analyst does, for the live status line and the
 * activity log. Everything here reports a real event (a model round trip, a lookup that ran, a
 * calculation and its result); nothing is staged, so the log can be used to audit an answer.
 */
export type ToolActivity = { kind: ActivityStep["kind"]; /** Shown while it runs. */ doing: string; /** Logged once done. */ label: string; detail?: string };

/** Worksheets each lookup is computed from, by their names in the workbook. */
const SOURCES: Record<string, string> = {
  get_overview: "Daily Marketing, People, Interest and Engagement, Registrations, Registration History, Check-ins, Targets",
  get_campaigns: "Campaigns, Daily Marketing, Interest and Engagement, Registrations, Registration History, Check-ins",
  get_weekly_trend: "Daily Marketing, People, Registrations",
  get_data_quality: "every worksheet (duplicates, excluded people, check-in status, vendor credits)",
  get_tasks: "the task list",
  run_plan: "the full currently loaded workbook and the saved planner settings",
};
export const WORKSPACE_SOURCES = "Worksheets: Event, Targets, Campaigns, Daily Marketing, People, Interest and Engagement, Registrations, Registration History, Check-ins · plus decision thresholds, planner settings and tasks";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const when = (args: Json, result: Json) => { const d = typeof result["as_of"] === "string" ? result["as_of"] : typeof args["as_of"] === "string" ? args["as_of"] : null; return d ? ` · as of ${fmtDate(d as string)}` : ""; };
const scope = (args: Json, result: Json) => { const c = typeof result["campaign"] === "string" && result["campaign"] !== "all" ? result["campaign"] : typeof args["campaign"] === "string" && args["campaign"] ? args["campaign"] : null; return c ? ` · ${String(c)}` : " · all campaigns"; };

export function describeToolCall(name: string, rawArgs: unknown, rawResult: unknown): ToolActivity {
  const args = obj(rawArgs);
  const result = obj(rawResult);
  const failed = typeof result["error"] === "string" ? `Could not complete: ${result["error"] as string}` : null;
  const from = SOURCES[name] ? `From: ${SOURCES[name]}` : undefined;
  const lines = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join("\n") || undefined;
  switch (name) {
    case "get_overview": {
      const totals = obj(result["funnel_totals"]);
      const found = failed ? null : `Found: ${int(num(totals["attended"]))} attended · ${int(num(totals["registered"]))} registered · ${inr(num(totals["spend"]))} spent`;
      return { kind: "read", doing: `Reading headline numbers${when(args, result)}`, label: `Read headline numbers${when(args, result)}`, detail: lines(from, failed ?? found) };
    }
    case "get_campaigns": {
      const rows = Array.isArray(result["campaigns"]) ? (result["campaigns"] as unknown[]).length : 0;
      const what = `campaign performance${scope(args, result)}${when(args, result)}`;
      return { kind: "read", doing: `Reading ${what}`, label: `Read ${what}`, detail: lines(from, failed ?? `Found: ${rows} campaign${rows === 1 ? "" : "s"} with funnel, cost and decision flag`) };
    }
    case "get_weekly_trend": {
      const weeks = Array.isArray(result["weeks"]) ? (result["weeks"] as unknown[]).length : 0;
      const what = `weekly trend${scope(args, result)}${when(args, result)}`;
      return { kind: "read", doing: `Reading ${what}`, label: `Read ${what}`, detail: lines(from, failed ?? `Found: ${weeks} weeks of spend, sessions and registrations`) };
    }
    case "get_data_quality":
      return { kind: "read", doing: `Reading the data-quality ledger${when(args, result)}`, label: `Read the data-quality ledger${when(args, result)}`, detail: lines(from, failed) };
    case "get_tasks": {
      const tasks = Array.isArray(result["tasks"]) ? (result["tasks"] as unknown[]).length : 0;
      const filter = typeof args["status"] === "string" && args["status"] ? ` · ${String(args["status"]).replace("_", " ")}` : "";
      return { kind: "read", doing: `Reading the task list${filter}`, label: `Read the task list${filter}`, detail: lines(from, failed ?? `Found: ${tasks} task${tasks === 1 ? "" : "s"}`) };
    }
    case "run_plan": {
      const a = obj(result["assumptions"]);
      const setup = `budget ${inr(num(a["budget"]) ?? num(args["budget"]))} · ${int(num(a["capacity_per_day"]) ?? num(args["capacity_per_day"]))} seats/day`;
      const found = failed ? null : `Model result: same mix ${int(num(result["same_mix_attendees"]))} · base ${int(num(result["base_attendees"]))} · stretch ${int(num(result["stretch_attendees"]))} attendees (assumptions, not observed)`;
      return { kind: "plan", doing: `Running the 2026 planning model · ${setup}`, label: `Ran the 2026 planning model · ${setup}`, detail: lines(from, failed ?? found) };
    }
    case "calculate": {
      const list = Array.isArray(result["results"]) ? (result["results"] as unknown[]).map(obj) : [result];
      const shown = list.map((x) => `${String(x["label"] ?? "value")}: ${String(x["expression"] ?? args["expression"] ?? "")} = ${typeof x["error"] === "string" ? `could not calculate (${x["error"] as string})` : String(x["value"])}`);
      const n = list.length;
      return { kind: "calc", doing: n === 1 ? `Calculating ${String(list[0]?.["label"] ?? args["label"] ?? "a figure")}` : `Calculating ${n} figures`, label: n === 1 ? `Calculated ${String(list[0]?.["label"] ?? args["label"] ?? "a figure")}` : `Calculated ${n} figures`, detail: shown.join("\n") };
    }
    case "propose_task":
      return { kind: "task", doing: "Drafting a task for you to confirm", label: "Drafted a task for you to confirm", detail: typeof args["title"] === "string" ? (args["title"] as string) : undefined };
    default:
      return { kind: "error", doing: `Trying an unknown step (${name})`, label: `Skipped an unknown step (${name})`, detail: failed ?? undefined };
  }
}

/** "Worked for 4.2s · 2 lookups · 1 calculation" */
export function summariseSteps(steps: ActivityStep[], elapsedMs?: number): string {
  const count = (...kinds: ActivityStep["kind"][]) => steps.filter((s) => kinds.includes(s.kind)).length;
  const lookups = count("read", "plan");
  const calcs = count("calc");
  const parts = [elapsedMs === undefined ? "Worked through it" : `Worked for ${(elapsedMs / 1000).toFixed(1)}s`];
  parts.push(lookups ? `${lookups} extra lookup${lookups === 1 ? "" : "s"}` : "no extra lookups");
  if (calcs) parts.push(`${calcs} calculation step${calcs === 1 ? "" : "s"}`);
  if (steps.some((s) => s.kind === "change" && /^Found/.test(s.label))) parts.push("noticed changes");
  return parts.join(" · ");
}

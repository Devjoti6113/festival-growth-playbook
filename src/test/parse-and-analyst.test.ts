import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDataset, parseWorkbook, toIso } from "@/lib/data/parse";
import { calc, executeTool, type ToolCtx } from "@/lib/analyst-tools";
import type { Dataset } from "@/lib/data/types";
import { DEFAULT_THRESHOLDS } from "@/lib/metrics";
import { DEFAULT_PLAN } from "@/lib/planner";

const original = JSON.parse(readFileSync("src/test/fixtures/campusfest-2025.json", "utf8")) as Dataset;

describe("Excel upload validation", () => {
  it("round-trips the original Excel workbook to the same verified totals", () => {
    const bytes = readFileSync("src/test/fixtures/Attendee_Dataset.xlsx");
    const buf = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buf).set(bytes);
    const parsed = parseWorkbook(buf);
    expect(parsed.issues).toEqual([]);
    expect(parsed.dataset).not.toBeNull();
    expect(parsed.counts["People"]).toBe(3685);
    expect(parsed.counts["Check-ins"]).toBe(3390);
    expect(parsed.dataset?.campaigns.map((c) => c.campaign_id)).toEqual(original.campaigns.map((c) => c.campaign_id));
  });

  it("rejects a workbook missing required worksheets before replacement", () => {
    const parsed = buildDataset({ event: [{ event_name: "Incomplete" }] });
    expect(parsed.dataset).toBeNull();
    expect(parsed.issues.some((i) => /^Worksheet .* not found$/.test(i.message))).toBe(true);
  });

  it("rejects non-numeric spend with its worksheet and source row", () => {
    const raw = {
      event: [original.event], targets: original.targets, campaigns: original.campaigns,
      daily: [{ ...original.daily[0]!, marketing_spend_inr: "not a number" }], people: original.people,
      interactions: original.interactions, registrations: original.registrations, history: original.history, checkins: original.checkins,
    };
    const parsed = buildDataset(raw);
    expect(parsed.dataset).toBeNull();
    expect(parsed.issues).toContainEqual({ sheet: "Daily Marketing", row: 2, column: "marketing_spend_inr", value: "not a number", message: "marketing_spend_inr: 'not a number' is not a number" });
  });

  it("normalizes Excel serial timestamps without a timezone shift", () => {
    expect(toIso(45000.5)).toBe("2023-03-15T12:00:00");
  });
});

describe("analyst tools and arithmetic", () => {
  const ctx: ToolCtx = { dataset: original, thresholds: DEFAULT_THRESHOLDS, plan: DEFAULT_PLAN, tasks: [], asOf: original.event.history_end };
  it("answers from current dataset values rather than hardcoded text", () => {
    const out = executeTool("get_overview", { as_of: null }, ctx).result as { funnel_totals: { attended: number }; walk_in_attendees: number };
    expect(out.funnel_totals.attended).toBe(2050);
    expect(out.walk_in_attendees).toBe(125);
  });

  it("returns changed campaign values when the underlying data changes", () => {
    const changed = structuredClone(original);
    changed.daily = changed.daily.map((d) => d.campaign_id === "C03" ? { ...d, marketing_spend_inr: d.marketing_spend_inr + 1000 } : d);
    const out = executeTool("get_campaigns", { as_of: null, campaign: "C03" }, { ...ctx, dataset: changed }).result as { campaigns: { rates: { costPerAttendee: number } }[] };
    expect(out.campaigns[0]?.rates.costPerAttendee).not.toBe(337.14);
  });

  it("calculates percentages and rejects code or malformed expressions", () => {
    expect(calc("100/400*100")).toBe(25);
    expect(calc("25%+0.25")).toBe(0.5);
    expect(() => calc("process.exit()")).toThrow();
    expect(() => calc("1/0+")).toThrow();
  });

  it("states when a question is outside the available date range", () => {
    const out = executeTool("get_overview", { as_of: "2020-01-01" }, ctx).result as { error: string };
    expect(out.error).toContain("No data before");
  });

  it("does not create a task before user confirmation", () => {
    const out = executeTool("propose_task", { title: "Audit", description: "Check", campaign_id: null, owner: null, due_date: null, priority: "high" }, ctx);
    expect(out.proposal?.title).toBe("Audit");
    expect(out.result).toMatchObject({ status: "awaiting_user_confirmation" });
  });
  it("returns the loaded record end and configured assumptions for planning limitations", () => {
    const out = executeTool("run_plan", { budget: null, capacity_per_day: null, include_capacity_sweep: false }, { ...ctx, dataset: { ...original, event: { ...original.event, history_end: "2025-04-30" } }, plan: { ...DEFAULT_PLAN, elasticityBase: 0.6, showUpAssumption: 0.75 } }).result;
    expect(out).toMatchObject({ based_on: "full dataset to 2025-04-30", assumptions: { elasticity_base: 0.6, show_up_assumption: 0.75 } });
  });
});

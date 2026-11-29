import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Dataset } from "@/lib/data/types";
import { computeSnapshot, DEFAULT_THRESHOLDS } from "@/lib/metrics";
import { capacitySweep, DEFAULT_PLAN, runPlan } from "@/lib/planner";
import { buildStrategy } from "@/lib/strategy";

const original = JSON.parse(readFileSync("src/test/fixtures/campusfest-2025.json", "utf8")) as Dataset;
const snapshot = computeSnapshot(original, original.event.history_end);

describe("2026 planning model", () => {
  it("keeps the starting budget at ₹3,00,000 and walk-ins at the observed 125", () => {
    const p = runPlan(snapshot, DEFAULT_PLAN);
    expect(DEFAULT_PLAN.budget).toBe(300000);
    expect(p.walkIns).toBe(125);
    expect(p.sameMix.spend).toBeCloseTo(300000, 5);
    expect(p.stretch.spend).toBeLessThanOrEqual(300000);
  });

  it("gives STOP campaigns zero in reallocated base and stretch allocations", () => {
    const p = runPlan(snapshot, DEFAULT_PLAN);
    expect(snapshot.campaigns.find((c) => c.campaign_id === "C03")?.flag).toBe("stop");
    expect(p.base.campaigns.some((c) => c.campaign_id === "C03")).toBe(false);
    expect(p.stretch.campaigns.some((c) => c.campaign_id === "C03")).toBe(false);
  });

  it("reports unspent money rather than pretending scale caps used the whole budget", () => {
    const constrained = { ...DEFAULT_PLAN, minScale: 0.2, maxScale: 0.5 };
    const p = runPlan(snapshot, constrained);
    expect(p.base.spend).toBeLessThan(constrained.budget);
    expect(p.base.spend).toBeGreaterThan(0);
    expect(p.warnings.some((w) => w.includes("unspent"))).toBe(true);
  });

  it("never allocates a negative amount when minimum test allocations exceed a small budget", () => {
    const p = runPlan(snapshot, { ...DEFAULT_PLAN, budget: 1000, budgetMode: 1, ideas: { ...DEFAULT_PLAN.ideas, remindersBudget: 0, clubPassesBudget: 0, referralBudget: 0, winbackBudget: 0 } });
    expect(p.base.spend).toBeCloseTo(1000, 5);
    expect(p.base.campaigns.every((c) => c.spend >= 0)).toBe(true);
  });

  it("changes the plan when campaign data changes", () => {
    const changed = structuredClone(original);
    changed.daily = changed.daily.map((d) => d.campaign_id === "C05" ? { ...d, marketing_spend_inr: d.marketing_spend_inr * 2 } : d);
    const changedPlan = runPlan(computeSnapshot(changed, changed.event.history_end), DEFAULT_PLAN);
    const basePlan = runPlan(snapshot, DEFAULT_PLAN);
    expect(changedPlan.base.attendees).not.toBeCloseTo(basePlan.base.attendees, 5);
  });

  it("calculates capacity from the observed peak-day share and increases limits monotonically", () => {
    const p = runPlan(snapshot, DEFAULT_PLAN);
    expect(p.capacity.uniqueLimit).toBeCloseTo(3000 / (1430 / 2050), 8);
    const sweep = capacitySweep(snapshot, DEFAULT_PLAN);
    expect(sweep.map((r) => r.perDay)).toEqual([3000, 3500, 4000, 4500, 5000]);
    for (let i = 1; i < sweep.length; i++) {
      expect(sweep[i]!.uniqueLimit).toBeGreaterThan(sweep[i - 1]!.uniqueLimit);
      expect(sweep[i]!.stretch).toBeGreaterThanOrEqual(sweep[i - 1]!.stretch);
    }
  });

  it("produces five distinct ranked bets with explicit scores and thresholds", () => {
    const { bets } = buildStrategy(snapshot, DEFAULT_PLAN, DEFAULT_THRESHOLDS);
    expect(bets).toHaveLength(5);
    expect(new Set(bets.map((b) => b.key)).size).toBe(5);
    expect(bets.every((b) => b.scale && b.change && b.stop && b.test)).toBe(true);
    for (let i = 1; i < bets.length; i++) expect(bets[i]!.score).toBeLessThanOrEqual(bets[i - 1]!.score);
  });
});

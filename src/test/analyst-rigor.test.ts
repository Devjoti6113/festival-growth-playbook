import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildBrief, diffBriefs } from "@/lib/analyst-brief";
import { auditAnswer, auditPasses, campaignsIn, collectEvidence, profileQuestion } from "@/lib/analyst-rigor";
import { DEFAULT_THRESHOLDS } from "@/lib/metrics";
import { DEFAULT_PLAN } from "@/lib/planner";
import type { Dataset } from "@/lib/data/types";

const original = JSON.parse(readFileSync("src/test/fixtures/campusfest-2025.json", "utf8")) as Dataset;
const ctx = { dataset: original, thresholds: DEFAULT_THRESHOLDS, plan: DEFAULT_PLAN, tasks: [], asOf: "2025-04-20" };
const facts = buildBrief(ctx);
const evidence = collectEvidence({ facts, lookups: [], userTexts: [] });

describe("analyst evidence check", () => {
  it("flags a made-up money figure", () => {
    const a = auditAnswer("Creator Partners cost ₹98,765 per attendee.", evidence, { question: "cpa?", campaigns: [] });
    expect(a.untraced.length).toBe(1);
    expect(auditPasses(a)).toBe(false);
  });
  it("flags campaigns left out of an all-campaigns question", () => {
    const campaigns = campaignsIn(facts);
    expect(profileQuestion("Rank every campaign").allCampaigns).toBe(true);
    const first = campaigns[0];
    if (!first) throw new Error("Expected original campaigns");
    const a = auditAnswer(`Only ${first.name} matters.`, evidence, { question: "Rank every campaign", campaigns });
    expect(a.missing.length).toBe(campaigns.length - 1);
  });
  it("accepts a number the user supplied", () => {
    const ev = collectEvidence({ facts, lookups: [], userTexts: ["What if we spend ₹77,777?"] });
    const a = auditAnswer("At ₹77,777 the plan changes.", ev, { question: "What if we spend ₹77,777?", campaigns: [] });
    expect(a.untraced).toEqual([]);
  });
  it("treats the ₹15,000 named-channel example as an assumption, not an unsupported fact", () => {
    const a = auditAnswer('It cannot apply arbitrary transfers (e.g. "move exactly ₹15,000 from Instagram to WhatsApp") without response parameters.', evidence, { question: "limitations?", campaigns: [] });
    expect(a.assumptions).toEqual(["₹15,000"]);
    expect(a.untraced).toEqual([]);
    expect(auditPasses(a)).toBe(true);
  });
  it("still flags ₹15,000 asserted as an actual transfer", () => {
    const a = auditAnswer("We moved exactly ₹15,000 from Instagram to WhatsApp.", evidence, { question: "what happened?", campaigns: [] });
    expect(a.untraced).toEqual(["₹15,000"]);
    expect(auditPasses(a)).toBe(false);
  });
  it("does not extend an example marker to the next factual sentence", () => {
    const a = auditAnswer("For example, move ₹15,000. Actual spend was ₹98,765.", evidence, { question: "spend?", campaigns: [] });
    expect(a.assumptions).toEqual(["₹15,000"]);
    expect(a.untraced).toEqual(["₹98,765"]);
  });
  it("allows labelled simulated inputs and verifies their arithmetic through calculate", () => {
    const ev = collectEvidence({ facts: [], lookups: [{ name: "calculate", result: JSON.stringify({ results: [{ value: 150 }] }) }], userTexts: [] });
    const a = auditAnswer("Analyst-proposed assumption: reach 15,000 prospects at a 2% registration rate and 50% show-up. Illustrative model: 150 attendees = 15,000 × 2% × 50%; not observed lift.", ev, { question: "new audience scenario?", campaigns: [] });
    expect(a.untraced).toEqual([]);
    expect(a.assumptions).toContain("15,000");
    expect(a.calculated).toBeGreaterThan(0);
  });
});

describe("change detection between turns", () => {
  it("reports nothing when the data is unchanged", () => {
    expect(diffBriefs(facts, buildBrief(ctx)).changes).toEqual([]);
  });
  it("reports a change when the as-of date moves", () => {
    expect(diffBriefs(facts, buildBrief({ ...ctx, asOf: "2025-03-01" })).changes.length).toBeGreaterThan(0);
  });
  it("supplies updated record limits and model inputs instead of the original defaults", () => {
    const updated = buildBrief({ ...ctx, dataset: { ...original, event: { ...original.event, history_end: "2025-04-30" } }, asOf: "2025-04-30", plan: { ...DEFAULT_PLAN, elasticityBase: 0.6 } });
    expect(updated.find((f) => f.key === "date.selected")?.value).toBe("2025-04-30");
    expect(updated.find((f) => f.key === "date.records_to")?.value).toBe("2025-04-30");
    expect(updated.find((f) => f.key === "plan.elasticity_base")?.value).toBe(0.6);
  });
});

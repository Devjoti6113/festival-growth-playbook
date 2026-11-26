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
    const a = auditAnswer(`Only ${campaigns[0]!.name} matters.`, evidence, { question: "Rank every campaign", campaigns });
    expect(a.missing.length).toBe(campaigns.length - 1);
  });
  it("accepts a number the user supplied", () => {
    const ev = collectEvidence({ facts, lookups: [], userTexts: ["What if we spend ₹77,777?"] });
    const a = auditAnswer("At ₹77,777 the plan changes.", ev, { question: "What if we spend ₹77,777?", campaigns: [] });
    expect(a.untraced).toEqual([]);
  });
});

describe("change detection between turns", () => {
  it("reports nothing when the data is unchanged", () => {
    expect(diffBriefs(facts, buildBrief(ctx)).changes).toEqual([]);
  });
  it("reports a change when the as-of date moves", () => {
    expect(diffBriefs(facts, buildBrief({ ...ctx, asOf: "2025-03-01" })).changes.length).toBeGreaterThan(0);
  });
});

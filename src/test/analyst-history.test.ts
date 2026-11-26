import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { ANALYST_HISTORY_KEY, analystDataRevision, reusableAnalystItems, readAnalystHistory, writeAnalystHistory, type AnalystHistory } from "@/lib/analyst-history";

const history: AnalystHistory = {
  version: 1,
  msgs: [{ role: "user", text: "What is our spend?" }, { role: "assistant", text: "₹2,74,000", tools: [{ name: "get_overview", args: "{}", result: "274000" }] }],
  items: [{ role: "user", content: "What is our spend?" }, { role: "assistant", content: "₹2,74,000" }],
  input: "What should we scale?",
};

describe("browser chat history", () => {
  beforeEach(() => { localStorage.clear(); vi.stubGlobal("crypto", webcrypto); });
  it("reuses evidence only for identical data and invalidates changed spend, date, settings or tasks", async () => {
    const context = { dataset: { spend: 274000 }, asOf: "2025-04-20", thresholds: { cpa: 150 }, plan: { budget: 300000 }, tasks: [] };
    const revision = await analystDataRevision(context);
    const saved = { ...history, dataRevision: revision };
    expect(reusableAnalystItems(saved, await analystDataRevision(context))).toEqual(history.items);
    for (const changed of [
      { ...context, dataset: { spend: 275000 } },
      { ...context, asOf: "2025-03-20" },
      { ...context, plan: { budget: 250000 } },
      { ...context, thresholds: { cpa: 200 } },
      { ...context, tasks: [{ title: "Call partners" }] },
    ]) expect(reusableAnalystItems(saved, await analystDataRevision(changed))).toEqual([]);
    expect(reusableAnalystItems(history, revision)).toEqual([]);
  });
  it("restores messages, model context, tool evidence and draft after reopening", () => {
    expect(writeAnalystHistory(localStorage, history)).toBe(true);
    expect(readAnalystHistory(localStorage)).toEqual(history);
  });
  it("clearing the conversation removes saved history", () => {
    writeAnalystHistory(localStorage, history);
    writeAnalystHistory(localStorage, { version: 1, msgs: [], items: [], input: "" });
    expect(localStorage.getItem(ANALYST_HISTORY_KEY)).toBeNull();
  });
  it("ignores corrupted or incompatible stored records", () => {
    for (const raw of ["not json", JSON.stringify({ ...history, version: 2 }), JSON.stringify({ ...history, msgs: [{ role: "invalid" }] })]) {
      localStorage.setItem(ANALYST_HISTORY_KEY, raw);
      expect(readAnalystHistory(localStorage)).toBeNull();
    }
  });
  it("handles unavailable storage without crashing chat", () => {
    expect(readAnalystHistory({ getItem: () => { throw new Error("blocked"); } })).toBeNull();
    expect(writeAnalystHistory({ setItem: () => { throw new Error("quota"); }, removeItem: () => {} }, history)).toBe(false);
  });
});
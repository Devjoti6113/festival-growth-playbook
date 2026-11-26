import { beforeEach, describe, expect, it } from "vitest";
import { ANALYST_HISTORY_KEY, readAnalystHistory, writeAnalystHistory, type AnalystHistory } from "@/lib/analyst-history";

const history: AnalystHistory = {
  version: 1,
  msgs: [{ role: "user", text: "What is our spend?" }, { role: "assistant", text: "₹2,74,000", tools: [{ name: "get_overview", args: "{}", result: "274000" }] }],
  items: [{ role: "user", content: "What is our spend?" }, { role: "assistant", content: "₹2,74,000" }],
  input: "What should we scale?",
};

describe("browser chat history", () => {
  beforeEach(() => localStorage.clear());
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
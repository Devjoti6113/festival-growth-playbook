import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { ANALYST_HISTORY_KEY } from "@/lib/analyst-history";
import { Analyst } from "@/components/app/Analyst";

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => () => new Promise(() => {}) }));
vi.mock("@/lib/analyst.functions", () => ({ analystStep: vi.fn() }));
vi.mock("@/lib/store", async () => {
  const { readFileSync } = await import("node:fs");
  const { DEFAULT_THRESHOLDS } = await import("@/lib/metrics");
  const { DEFAULT_PLAN } = await import("@/lib/planner");
  const dataset = JSON.parse(readFileSync("src/test/fixtures/campusfest-2025.json", "utf8"));
  const value = { dataset, thresholds: DEFAULT_THRESHOLDS, plan: DEFAULT_PLAN, tasks: [], asOf: "2025-04-20", overridden: [], createTask: async () => {} };
  return { useData: () => value };
});

describe("chat refresh during a pending answer", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto);
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  it("saves a submitted question before the model responds and restores it without replay", async () => {
    const { unmount } = render(<Analyst />);
    fireEvent.change(screen.getByPlaceholderText("Ask about performance, bottlenecks, plans…"), { target: { value: "who ae you ?" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const raw = localStorage.getItem(ANALYST_HISTORY_KEY);
    expect(raw).toBeTruthy();
    const saved = JSON.parse(raw ?? "{}");
    expect(saved.msgs).toEqual([{ role: "user", text: "who ae you ?" }]);
    unmount();
    render(<Analyst />);
    expect(await screen.findByText("who ae you ?")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
  it("opening a page with a saved chat never scrolls the page itself", async () => {
    const pageScroll = vi.fn();
    Element.prototype.scrollIntoView = pageScroll;
    vi.stubGlobal("scrollTo", pageScroll);
    localStorage.setItem(ANALYST_HISTORY_KEY, JSON.stringify({ version: 1, msgs: [{ role: "user", text: "hello" }, { role: "assistant", text: "Hi there" }], items: [], input: "", dataRevision: "" }));
    render(<Analyst />);
    expect(await screen.findByText("Hi there")).toBeInTheDocument();
    expect(pageScroll).not.toHaveBeenCalled();
  });
});
import { describe, expect, it } from "vitest";
import original from "./fixtures/campusfest-2025.json";
import type { Dataset } from "@/lib/data/types";
import { buildAlerts } from "@/lib/alerts";
import { toCsv } from "@/lib/csv";
import { computeSnapshot, DEFAULT_THRESHOLDS } from "@/lib/metrics";
import type { Task } from "@/lib/store";

const ds = original as unknown as Dataset;
const task = (p: Partial<Task>): Task => ({ id: "t", title: "Do it", description: null, campaign_id: null, owner: "Asha", due_date: "2026-01-01", status: "todo", priority: "high", source: "manual", created_at: "", updated_at: "", ...p } as Task);

describe("Overview alerts", () => {
  it("flags the Stop campaign, the attendance gap, show-up and overdue tasks with real figures", () => {
    const s = computeSnapshot(ds, undefined, DEFAULT_THRESHOLDS);
    const a = buildAlerts(s, [task({}), task({ id: "d", status: "done" })], DEFAULT_THRESHOLDS, "2026-11-29");
    const ids = a.map((x) => x.id);
    expect(ids).toContain("stop-C03");
    expect(a.find((x) => x.id === "stop-C03")!.detail).toContain("₹59,000");
    expect(ids).toContain("att-gap");
    expect(a.find((x) => x.id === "att-gap")!.title).toContain("150");
    expect(ids).toContain("show-up");
    expect(a.find((x) => x.id === "overdue")!.title).toBe("1 overdue task");
    expect(a.length).toBeLessThanOrEqual(5);
    expect(a[0]!.level).toBe("high");
  });
  it("before the event, reports the registration gap instead", () => {
    const s = computeSnapshot(ds, "2025-03-20", DEFAULT_THRESHOLDS);
    const a = buildAlerts(s, [], DEFAULT_THRESHOLDS, "2026-11-29");
    expect(a.some((x) => x.id === "reg-gap")).toBe(true);
    expect(a.some((x) => x.id.startsWith("stop-"))).toBe(false);
  });
});

describe("CSV export", () => {
  it("quotes, escapes and neutralises spreadsheet formulas", () => {
    const out = toCsv([["a", "b,c", 'say "hi"', "=SUM(A1)", -5, null, NaN]]);
    expect(out).toBe('﻿a,"b,c","say ""hi""",\'=SUM(A1),-5,,');
  });
});

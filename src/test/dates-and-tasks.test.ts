import { describe, expect, it } from "vitest";
import { addDays, futureDueDate, isYmd, todayLocal } from "@/lib/dates";
import { executeTool, type ToolCtx } from "@/lib/analyst-tools";
import { STARTER_TASKS } from "@/lib/workspace-local";

describe("task deadlines", () => {
  it("keeps today or later, moves past/invalid/missing dates to today + 7", () => {
    const t = "2026-11-29";
    expect(futureDueDate("2026-12-05", t)).toEqual({ due_date: "2026-12-05", adjusted: false });
    expect(futureDueDate("2026-11-29", t)).toEqual({ due_date: "2026-11-29", adjusted: false });
    expect(futureDueDate("2025-04-25", t)).toEqual({ due_date: "2026-12-06", adjusted: true });
    expect(futureDueDate("2026-02-30", t)).toEqual({ due_date: "2026-12-06", adjusted: true });
    expect(futureDueDate(null, t)).toEqual({ due_date: "2026-12-06", adjusted: false });
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(isYmd("2026-13-01")).toBe(false);
  });

  it("propose_task never returns a past deadline", () => {
    const ctx = { dataset: {} as never, thresholds: {} as never, plan: {} as never, tasks: [], asOf: "2025-04-20", today: "2026-11-29" } as ToolCtx;
    const out = executeTool("propose_task", { title: "Pause Creator Partners", description: "x", campaign_id: "C03", owner: "Nisha", due_date: "2025-04-25", priority: "high" }, ctx);
    expect(out.proposal?.due_date).toBe("2026-12-06");
    expect(out.proposal?.due_date_adjusted).toBe(true);
    const ok = executeTool("propose_task", { title: "t", description: "", campaign_id: null, owner: null, due_date: "2027-01-10", priority: "low" }, ctx);
    expect(ok.proposal?.due_date).toBe("2027-01-10");
    expect(ok.proposal?.due_date_adjusted).toBeUndefined();
  });

  it("starter tasks are not overdue and make no false cost claims", () => {
    for (const t of STARTER_TASKS) expect(t.due_date! >= todayLocal()).toBe(true);
    expect(STARTER_TASKS[0]!.description).not.toMatch(/has the highest cost per attendee/i);
  });
});

import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_ROWS, STARTER_TASKS, WORKSPACE_DB, clearSheets, closeWorkspaceStorage, createTask, deleteTask, readSettings,
  readSheets, readTasks, updateTask, workspaceIsPersistent, writeSettings, writeSheets,
} from "@/lib/workspace-local";

// A page reload: the open connection is dropped, the browser's saved data stays.
const reload = () => closeWorkspaceStorage();
const freshBrowser = () => { closeWorkspaceStorage(); vi.stubGlobal("indexedDB", new IDBFactory()); };

function putRaw(store: string, value: Record<string, unknown>) {
  return new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(WORKSPACE_DB, 1);
    open.onsuccess = () => {
      const tx = open.result.transaction(store, "readwrite");
      tx.objectStore(store).put(value);
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    open.onerror = () => reject(open.error);
  });
}

describe("browser-only workspace", () => {
  beforeEach(freshBrowser);
  afterEach(() => { closeWorkspaceStorage(); vi.unstubAllGlobals(); });

  it("keeps sheet edits after a reload and never sends them over the network", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await writeSheets({ daily: [{ activity_id: "A1", spend_inr: 1000 }] }, "edit", "Edited Daily Marketing as JSON");
    reload();
    const sheets = await readSheets();
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({ sheet: "daily", source: "edit", note: "Edited Daily Marketing as JSON", rows: [{ activity_id: "A1", spend_inr: 1000 }] });
    expect(await workspaceIsPersistent()).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("starts every new browser from the original data, whatever another browser saved", async () => {
    await writeSheets({ daily: [{ activity_id: "A1" }] }, "upload", "someone else's upload");
    await createTask({ title: "Someone else's task" });
    freshBrowser();
    expect(await readSheets()).toEqual([]);
    expect(await readSettings()).toBeNull();
    expect((await readTasks()).map((t) => t.id)).toEqual(STARTER_TASKS.map((t) => t.id));
  });

  it("reset removes data changes but keeps tasks and planner settings", async () => {
    await writeSheets({ daily: [], campaigns: [] }, "upload", "changed.xlsx");
    await writeSettings({ thresholds: { scaleMaxCpa: 90 }, plan: { capacityPerDay: 5000 } });
    const task = await createTask({ title: "Book the venue" });
    await clearSheets();
    reload();
    expect(await readSheets()).toEqual([]);
    expect(await readSettings()).toEqual({ thresholds: { scaleMaxCpa: 90 }, plan: { capacityPerDay: 5000 } });
    expect((await readTasks()).some((t) => t.id === task.id)).toBe(true);
  });

  it("rejects an unknown sheet or more than 50,000 rows and saves nothing from that batch", async () => {
    expect(MAX_ROWS).toBe(50000);
    await expect(writeSheets({ payroll: [] }, "edit", "")).rejects.toThrow("Unknown sheet");
    await expect(writeSheets({ campaigns: [], daily: new Array(MAX_ROWS + 1).fill({}) }, "upload", "")).rejects.toThrow("Too many rows");
    await expect(writeSheets({ event: [] }, "edit", "")).rejects.toThrow("Invalid sheet contents");
    expect(await readSheets()).toEqual([]);
  });

  it("adds the three starter tasks once, so a deleted one stays deleted", async () => {
    const first = await readTasks();
    expect(first).toHaveLength(3);
    expect(first.map((t) => t.due_date)).toEqual(["2026-02-10", "2026-02-20", "2026-03-25"]);
    await deleteTask(first[0]!.id);
    reload();
    const second = await readTasks();
    expect(second).toHaveLength(2);
    expect(second.some((t) => t.id === first[0]!.id)).toBe(false);
  });

  it("creates, edits and deletes tasks with the allowed statuses and priorities only", async () => {
    const task = await createTask({ title: "  Call ten clubs  ", owner: "Meera", due_date: "2026-01-05", source: "ai" });
    expect(task).toMatchObject({ title: "Call ten clubs", status: "todo", priority: "medium", source: "ai", campaign_id: null });
    await updateTask(task.id, { status: "done", priority: "urgent" });
    reload();
    const saved = (await readTasks()).find((t) => t.id === task.id);
    expect(saved).toMatchObject({ title: "Call ten clubs", owner: "Meera", status: "done", priority: "urgent" });
    expect((await readTasks())[0]?.id).toBe(task.id); // earliest deadline first

    await expect(createTask({ title: "   " })).rejects.toThrow("Title required");
    await expect(createTask({ title: "x", status: "archived" })).rejects.toThrow("Invalid value");
    await expect(createTask({ title: "x", due_date: "05/01/2026" })).rejects.toThrow("Invalid date");
    await expect(updateTask(task.id, { priority: "critical" })).rejects.toThrow("Invalid value");
    await expect(updateTask("missing-id", { status: "done" })).rejects.toThrow("no longer exists");

    await deleteTask(task.id);
    expect((await readTasks()).some((t) => t.id === task.id)).toBe(false);
  });

  it("skips damaged saved records instead of failing to load", async () => {
    await readTasks();
    await putRaw("tasks", { id: "bad-1", title: "", status: "todo", priority: "medium", source: "manual", created_at: "x", updated_at: "x" });
    await putRaw("tasks", { id: "bad-2", title: "Valid title", status: "exploded", priority: "medium", source: "manual", created_at: "x", updated_at: "x" });
    await putRaw("sheets", { sheet: "daily", rows: "not rows", source: "edit", updated_at: "2026-01-01T00:00:00.000Z" });
    await putRaw("sheets", { sheet: "payroll", rows: [], source: "edit", updated_at: "2026-01-01T00:00:00.000Z" });
    await putRaw("meta", { key: "settings", value: { thresholds: "high", plan: {} } });
    reload();
    expect(await readTasks()).toHaveLength(3);
    expect(await readSheets()).toEqual([]);
    expect(await readSettings()).toBeNull();
  });

  it("keeps working for the open tab when the browser refuses storage", async () => {
    closeWorkspaceStorage();
    vi.stubGlobal("indexedDB", undefined);
    expect(await workspaceIsPersistent()).toBe(false);
    await writeSheets({ targets: [] }, "edit", "");
    const task = await createTask({ title: "Still usable" });
    expect((await readSheets()).map((s) => s.sheet)).toEqual(["targets"]);
    expect((await readTasks()).some((t) => t.id === task.id)).toBe(true);
  });
});

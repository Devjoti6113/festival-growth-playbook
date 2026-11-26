import { createServerFn } from "@tanstack/react-start";
import { SHEET_KEYS } from "./data/types";

// Shared no-login workspace: the browser has no direct table access.
// All reads/writes go through these validated server functions.
async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const MAX_ROWS = 50000;
const str = (v: unknown, max: number) => {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" || v.length > max) throw new Error("Invalid text field");
  return v;
};
const oneOf = (v: unknown, opts: string[], def: string) => {
  if (v === undefined) return def;
  if (typeof v !== "string" || !opts.includes(v)) throw new Error("Invalid value");
  return v;
};
function taskFields(t: Record<string, unknown>, partial: boolean) {
  const out: Record<string, unknown> = {};
  if (!partial || "title" in t) {
    const title = str(t["title"], 200);
    if (!title || !title.trim()) throw new Error("Title required");
    out["title"] = title.trim();
  }
  for (const [k, m] of [["description", 4000], ["campaign_id", 100], ["owner", 100], ["due_date", 10]] as const) {
    if (k in t) out[k] = str(t[k], m);
  }
  if (out["due_date"] && !/^\d{4}-\d{2}-\d{2}$/.test(out["due_date"] as string)) throw new Error("Invalid date");
  if (!partial || "status" in t) out["status"] = oneOf(t["status"], ["todo", "in_progress", "done", "blocked"], "todo");
  if (!partial || "priority" in t) out["priority"] = oneOf(t["priority"], ["low", "medium", "high", "urgent"], "medium");
  if (!partial || "source" in t) out["source"] = oneOf(t["source"], ["manual", "ai", "analyst"], "manual");
  return out;
}
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

async function log(action: string, detail: string) {
  await (await db()).from("change_log").insert({ action: action.slice(0, 200), detail: detail.slice(0, 2000) });
}

export const getWorkspace = createServerFn({ method: "GET" }).handler(async () => {
  const s = await db();
  const [sheets, settings, tasks] = await Promise.all([
    s.from("dataset_sheets").select("sheet, rows, source, updated_at"),
    s.from("app_settings").select("thresholds, plan").eq("id", 1).maybeSingle(),
    s.from("tasks").select("*").order("due_date", { ascending: true, nullsFirst: false }),
  ]);
  if (sheets.error || settings.error || tasks.error) throw new Error("Could not load workspace");
  return { sheets: sheets.data as J, settings: settings.data as J, tasks: tasks.data as J };
});

export const saveSheets = createServerFn({ method: "POST" })
  .inputValidator((d: { sheets: Record<string, unknown>; source: "edit" | "upload"; action: string; note: string }) => {
    if (!d || typeof d.sheets !== "object") throw new Error("Invalid input");
    for (const [k, v] of Object.entries(d.sheets)) {
      if (!(SHEET_KEYS as readonly string[]).includes(k)) throw new Error("Unknown sheet");
      if (Array.isArray(v) && v.length > MAX_ROWS) throw new Error("Too many rows");
    }
    if (d.source !== "edit" && d.source !== "upload") throw new Error("Invalid source");
    return { sheets: d.sheets as J, source: d.source, action: String(d.action), note: String(d.note) };
  })
  .handler(async ({ data }) => {
    const s = await db();
    const now = new Date().toISOString();
    const rows = Object.entries(data.sheets as Record<string, unknown>).map(([sheet, rows]) => ({ sheet, rows: rows as J, source: data.source, updated_at: now }));
    if (rows.length) {
      // One multi-row upsert keeps a workbook replacement in a single database statement.
      const { error } = await s.from("dataset_sheets").upsert(rows);
      if (error) throw new Error("Saving workbook failed");
    }
    await log(data.action, data.note);
    return { ok: true };
  });

export const resetSheets = createServerFn({ method: "POST" }).handler(async () => {
  const { error } = await (await db()).from("dataset_sheets").delete().neq("sheet", "");
  if (error) throw new Error("Reset failed");
  await log("Reset dataset", "Restored the original CampusFest 2025 file");
  return { ok: true };
});

export const saveSettingsFn = createServerFn({ method: "POST" })
  .inputValidator((d: { thresholds: unknown; plan: unknown }) => {
    if (typeof d?.thresholds !== "object" || typeof d?.plan !== "object") throw new Error("Invalid settings");
    if (JSON.stringify(d).length > 100000) throw new Error("Settings too large");
    return d as J;
  })
  .handler(async ({ data }) => {
    const { error } = await (await db()).from("app_settings").upsert({ id: 1, thresholds: data.thresholds, plan: data.plan, updated_at: new Date().toISOString() });
    if (error) throw new Error("Saving settings failed");
    return { ok: true };
  });

export const createTaskFn = createServerFn({ method: "POST" })
  .inputValidator((d: Record<string, unknown>) => taskFields(d ?? {}, false) as J)
  .handler(async ({ data }) => {
    const { data: row, error } = await (await db()).from("tasks").insert(data).select("*").single();
    if (error) throw new Error("Creating task failed");
    return row as J;
  });

export const updateTaskFn = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string; patch: Record<string, unknown> }) => {
    if (!isUuid(d?.id)) throw new Error("Invalid id");
    return { id: d.id, patch: taskFields(d.patch ?? {}, true) as J };
  })
  .handler(async ({ data }) => {
    const { error } = await (await db()).from("tasks").update({ ...data.patch, updated_at: new Date().toISOString() }).eq("id", data.id);
    if (error) throw new Error("Updating task failed");
    return { ok: true };
  });

export const deleteTaskFn = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string }) => {
    if (!isUuid(d?.id)) throw new Error("Invalid id");
    return d;
  })
  .handler(async ({ data }) => {
    const { error } = await (await db()).from("tasks").delete().eq("id", data.id);
    if (error) throw new Error("Deleting task failed");
    return { ok: true };
  });

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import originalAsset from "@/assets/campusfest-2025-original.json.asset.json";
import type { Dataset, SheetKey } from "./data/types";
import { SHEET_KEYS, SHEET_LABELS } from "./data/types";
import { computeSnapshot, DEFAULT_THRESHOLDS, type Snapshot, type Thresholds } from "./metrics";
import { DEFAULT_PLAN, type PlanSettings } from "./planner";

export type Task = {
  id: string;
  title: string;
  description: string | null;
  campaign_id: string | null;
  owner: string | null;
  due_date: string | null;
  status: string;
  priority: string;
  source: string;
  created_at: string;
  updated_at: string;
};
export type TaskInput = Partial<Omit<Task, "id" | "created_at" | "updated_at">> & { title: string };

async function loadOriginal(): Promise<Dataset> {
  const res = await fetch(originalAsset.url);
  if (!res.ok) throw new Error("Could not load the original 2025 dataset");
  return (await res.json()) as Dataset;
}

async function loadDataset(): Promise<{ dataset: Dataset; overridden: { sheet: SheetKey; source: string; updated_at: string }[] }> {
  const [orig, rows] = await Promise.all([
    loadOriginal(),
    supabase.from("dataset_sheets").select("sheet, rows, source, updated_at"),
  ]);
  if (rows.error) throw rows.error;
  const ds: Dataset = { ...orig };
  const overridden: { sheet: SheetKey; source: string; updated_at: string }[] = [];
  for (const r of rows.data ?? []) {
    const k = r.sheet as SheetKey;
    if (!SHEET_KEYS.includes(k)) continue;
    (ds as Record<string, unknown>)[k] = r.rows;
    overridden.push({ sheet: k, source: r.source, updated_at: r.updated_at });
  }
  return { dataset: ds, overridden };
}

type Settings = { thresholds: Thresholds; plan: PlanSettings };
async function loadSettings(): Promise<Settings> {
  const { data, error } = await supabase.from("app_settings").select("thresholds, plan").eq("id", 1).maybeSingle();
  if (error) throw error;
  const th = (data?.thresholds ?? {}) as Partial<Thresholds>;
  const pl = (data?.plan ?? {}) as Partial<PlanSettings>;
  return {
    thresholds: { ...DEFAULT_THRESHOLDS, ...th },
    plan: { ...DEFAULT_PLAN, ...pl, ideas: { ...DEFAULT_PLAN.ideas, ...(pl.ideas ?? {}) } },
  };
}

async function loadTasks(): Promise<Task[]> {
  const { data, error } = await supabase.from("tasks").select("*").order("due_date", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return data as Task[];
}

export async function logChange(action: string, detail: string) {
  await supabase.from("change_log").insert({ action, detail });
}

type Ctx = {
  dataset: Dataset;
  overridden: { sheet: SheetKey; source: string; updated_at: string }[];
  snapshot: Snapshot;
  asOf: string;
  setAsOf: (d: string) => void;
  thresholds: Thresholds;
  plan: PlanSettings;
  tasks: Task[];
  saveSheet: (k: SheetKey, rows: unknown, note: string) => Promise<void>;
  replaceAll: (d: Dataset, note: string) => Promise<void>;
  resetAll: () => Promise<void>;
  saveSettings: (s: Partial<Settings>) => Promise<void>;
  createTask: (t: TaskInput) => Promise<Task>;
  updateTask: (id: string, t: Partial<TaskInput>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
};
const DataCtx = createContext<Ctx | null>(null);

export function useData() {
  const c = useContext(DataCtx);
  if (!c) throw new Error("useData outside DataProvider");
  return c;
}

export function DataProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const qc = useQueryClient();
  const ds = useQuery({ queryKey: ["dataset"], queryFn: loadDataset, staleTime: Infinity });
  const st = useQuery({ queryKey: ["settings"], queryFn: loadSettings });
  const tk = useQuery({ queryKey: ["tasks"], queryFn: loadTasks });
  const [asOfState, setAsOf] = useState<string | null>(null);

  const invalidateData = useCallback(() => qc.invalidateQueries({ queryKey: ["dataset"] }), [qc]);

  const saveSheet = useCallback(async (k: SheetKey, rows: unknown, note: string) => {
    const { error } = await supabase.from("dataset_sheets").upsert({ sheet: k, rows: rows as Json, source: "edit", updated_at: new Date().toISOString() });
    if (error) throw error;
    await logChange(`Edited ${SHEET_LABELS[k]}`, note);
    await invalidateData();
  }, [invalidateData]);

  const replaceAll = useCallback(async (d: Dataset, note: string) => {
    for (const k of SHEET_KEYS) {
      const { error } = await supabase.from("dataset_sheets").upsert({ sheet: k, rows: d[k] as unknown as Json, source: "upload", updated_at: new Date().toISOString() });
      if (error) throw new Error(`Saving ${SHEET_LABELS[k]} failed: ${error.message}`);
    }
    await logChange("Uploaded dataset", note);
    setAsOf(null);
    await invalidateData();
  }, [invalidateData]);

  const resetAll = useCallback(async () => {
    const { error } = await supabase.from("dataset_sheets").delete().neq("sheet", "");
    if (error) throw error;
    await logChange("Reset dataset", "Restored the original CampusFest 2025 file");
    setAsOf(null);
    await invalidateData();
  }, [invalidateData]);

  const settingsMut = useMutation({
    mutationFn: async (s: Partial<Settings>) => {
      const cur = st.data ?? { thresholds: DEFAULT_THRESHOLDS, plan: DEFAULT_PLAN };
      const next = { ...cur, ...s };
      const { error } = await supabase.from("app_settings").upsert({ id: 1, thresholds: next.thresholds as unknown as Json, plan: next.plan as unknown as Json, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });

  const createTask = useCallback(async (t: TaskInput) => {
    const { data, error } = await supabase.from("tasks").insert(t).select("*").single();
    if (error) throw error;
    await qc.invalidateQueries({ queryKey: ["tasks"] });
    return data as Task;
  }, [qc]);
  const updateTask = useCallback(async (id: string, t: Partial<TaskInput>) => {
    const { error } = await supabase.from("tasks").update({ ...t, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    await qc.invalidateQueries({ queryKey: ["tasks"] });
  }, [qc]);
  const deleteTask = useCallback(async (id: string) => {
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) throw error;
    await qc.invalidateQueries({ queryKey: ["tasks"] });
  }, [qc]);

  const dataset = ds.data?.dataset;
  const thresholds = st.data?.thresholds ?? DEFAULT_THRESHOLDS;
  const asOf = asOfState ?? dataset?.event.history_end ?? "2025-04-20";
  const snapshot = useMemo(() => (dataset ? computeSnapshot(dataset, asOf, thresholds) : null), [dataset, asOf, thresholds]);

  if (ds.error) return <div className="p-10 text-destructive">Could not load data: {String((ds.error as Error).message)}</div>;
  if (!dataset || !snapshot || !st.data) return <>{fallback}</>;

  const value: Ctx = {
    dataset, overridden: ds.data!.overridden, snapshot, asOf, setAsOf, thresholds, plan: st.data.plan,
    tasks: tk.data ?? [], saveSheet, replaceAll, resetAll,
    saveSettings: (s) => settingsMut.mutateAsync(s), createTask, updateTask, deleteTask,
  };
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

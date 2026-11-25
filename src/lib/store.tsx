import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getWorkspace, saveSheets, resetSheets, saveSettingsFn, createTaskFn, updateTaskFn, deleteTaskFn } from "./workspace.functions";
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
  const [orig, ws] = await Promise.all([loadOriginal(), getWorkspace()]);
  const rows = { data: ws.sheets as { sheet: string; rows: unknown; source: string; updated_at: string }[] };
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
  const data = (await getWorkspace()).settings as { thresholds?: unknown; plan?: unknown } | null;
  const th = (data?.thresholds ?? {}) as Partial<Thresholds>;
  const pl = (data?.plan ?? {}) as Partial<PlanSettings>;
  return {
    thresholds: { ...DEFAULT_THRESHOLDS, ...th },
    plan: { ...DEFAULT_PLAN, ...pl, ideas: { ...DEFAULT_PLAN.ideas, ...(pl.ideas ?? {}) } },
  };
}

async function loadTasks(): Promise<Task[]> {
  return (await getWorkspace()).tasks as Task[];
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
    await saveSheets({ data: { sheets: { [k]: rows }, source: "edit", action: `Edited ${SHEET_LABELS[k]}`, note } });
    await invalidateData();
  }, [invalidateData]);

  const replaceAll = useCallback(async (d: Dataset, note: string) => {
    const sheets: Record<string, unknown> = {};
    for (const k of SHEET_KEYS) sheets[k] = d[k];
    await saveSheets({ data: { sheets, source: "upload", action: "Uploaded dataset", note } });
    setAsOf(null);
    await invalidateData();
  }, [invalidateData]);

  const resetAll = useCallback(async () => {
    await resetSheets();
    setAsOf(null);
    await invalidateData();
  }, [invalidateData]);

  const settingsMut = useMutation({
    mutationFn: async (s: Partial<Settings>) => {
      const cur = st.data ?? { thresholds: DEFAULT_THRESHOLDS, plan: DEFAULT_PLAN };
      const next = { ...cur, ...s };
      await saveSettingsFn({ data: { thresholds: next.thresholds, plan: next.plan } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });

  const createTask = useCallback(async (t: TaskInput) => {
    const data = await createTaskFn({ data: t as Record<string, unknown> });
    await qc.invalidateQueries({ queryKey: ["tasks"] });
    return data as Task;
  }, [qc]);
  const updateTask = useCallback(async (id: string, t: Partial<TaskInput>) => {
    await updateTaskFn({ data: { id, patch: t as Record<string, unknown> } });
    await qc.invalidateQueries({ queryKey: ["tasks"] });
  }, [qc]);
  const deleteTask = useCallback(async (id: string) => {
    await deleteTaskFn({ data: { id } });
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

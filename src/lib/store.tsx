import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as local from "./workspace-local";
import type { SheetOverride, Task, TaskInput } from "./workspace-local";
import originalAsset from "@/assets/campusfest-2025-original.json.asset.json";
import type { Dataset, SheetKey } from "./data/types";
import { SHEET_KEYS } from "./data/types";
import { computeSnapshot, DEFAULT_THRESHOLDS, type Snapshot, type Thresholds } from "./metrics";
import { DEFAULT_PLAN, type PlanSettings } from "./planner";

export type { Task, TaskInput } from "./workspace-local";
export type Overridden = Pick<SheetOverride, "sheet" | "source" | "updated_at" | "note">;

// The bundled original never changes, so it is fetched once per page load.
let originalPromise: Promise<Dataset> | null = null;
function loadOriginal(): Promise<Dataset> {
  originalPromise ??= fetch(originalAsset.url)
    .then(async (res) => {
      if (!res.ok) throw new Error("Could not load the original 2025 dataset");
      return (await res.json()) as Dataset;
    })
    .catch((e) => { originalPromise = null; throw e; });
  return originalPromise;
}

// Current data = bundled original with this browser's saved sheet edits laid on top.
async function loadDataset(): Promise<{ dataset: Dataset; overridden: Overridden[]; persistent: boolean }> {
  const [orig, sheets, persistent] = await Promise.all([loadOriginal(), local.readSheets(), local.workspaceIsPersistent()]);
  const ds: Dataset = { ...orig };
  const overridden: Overridden[] = [];
  for (const r of sheets) {
    (ds as Record<string, unknown>)[r.sheet] = r.rows;
    overridden.push({ sheet: r.sheet, source: r.source, updated_at: r.updated_at, note: r.note });
  }
  return { dataset: ds, overridden, persistent };
}

type Settings = { thresholds: Thresholds; plan: PlanSettings };

// Saved settings only ever replace a default with a real number, so a damaged or outdated
// record can never push text or NaN into the metrics and planner.
function numbersOver<T extends Record<string, unknown>>(defaults: T, saved: unknown): T {
  const out: Record<string, unknown> = { ...defaults };
  if (typeof saved !== "object" || saved === null) return out as T;
  for (const key of Object.keys(defaults)) {
    const value = (saved as Record<string, unknown>)[key];
    if (typeof defaults[key] === "number" && typeof value === "number" && Number.isFinite(value)) out[key] = value;
  }
  return out as T;
}

async function loadSettings(): Promise<Settings> {
  const data = await local.readSettings();
  return {
    thresholds: numbersOver(DEFAULT_THRESHOLDS, data?.thresholds),
    plan: { ...numbersOver(DEFAULT_PLAN, data?.plan), ideas: numbersOver(DEFAULT_PLAN.ideas, data?.plan?.["ideas"]) },
  };
}

type Ctx = {
  dataset: Dataset;
  overridden: Overridden[];
  /** False when the browser refuses storage and changes last only for the open tab. */
  savedInBrowser: boolean;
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
  const tk = useQuery({ queryKey: ["tasks"], queryFn: local.readTasks });
  const [asOfState, setAsOf] = useState<string | null>(null);

  const invalidateData = useCallback(() => qc.invalidateQueries({ queryKey: ["dataset"] }), [qc]);

  // A second tab of the same browser shares this workspace; pick up what it saves.
  useEffect(() => local.onWorkspaceChange((kind) => {
    void qc.invalidateQueries({ queryKey: [kind === "sheets" ? "dataset" : kind] });
  }), [qc]);

  const saveSheet = useCallback(async (k: SheetKey, rows: unknown, note: string) => {
    await local.writeSheets({ [k]: rows }, "edit", note);
    await invalidateData();
  }, [invalidateData]);

  const replaceAll = useCallback(async (d: Dataset, note: string) => {
    const sheets: Record<string, unknown> = {};
    for (const k of SHEET_KEYS) sheets[k] = d[k];
    await local.writeSheets(sheets, "upload", note);
    setAsOf(null);
    await invalidateData();
  }, [invalidateData]);

  const resetAll = useCallback(async () => {
    await local.clearSheets();
    setAsOf(null);
    await invalidateData();
  }, [invalidateData]);

  const settingsMut = useMutation({
    mutationFn: async (s: Partial<Settings>) => {
      const cur = st.data ?? { thresholds: DEFAULT_THRESHOLDS, plan: DEFAULT_PLAN };
      const next = { ...cur, ...s };
      await local.writeSettings({ thresholds: next.thresholds, plan: next.plan });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });

  const createTask = useCallback(async (t: TaskInput) => {
    const task = await local.createTask(t as Record<string, unknown>);
    await qc.invalidateQueries({ queryKey: ["tasks"] });
    return task;
  }, [qc]);
  const updateTask = useCallback(async (id: string, t: Partial<TaskInput>) => {
    await local.updateTask(id, t as Record<string, unknown>);
    await qc.invalidateQueries({ queryKey: ["tasks"] });
  }, [qc]);
  const deleteTask = useCallback(async (id: string) => {
    await local.deleteTask(id);
    await qc.invalidateQueries({ queryKey: ["tasks"] });
  }, [qc]);

  const dataset = ds.data?.dataset;
  const thresholds = st.data?.thresholds ?? DEFAULT_THRESHOLDS;
  const asOf = asOfState ?? dataset?.event.history_end ?? "2025-04-20";
  const snapshot = useMemo(() => (dataset ? computeSnapshot(dataset, asOf, thresholds) : null), [dataset, asOf, thresholds]);

  if (ds.error) return <div className="p-10 text-destructive">Could not load data: {String((ds.error as Error).message)}</div>;
  if (!dataset || !snapshot || !st.data) return <>{fallback}</>;

  const value: Ctx = {
    dataset, overridden: ds.data!.overridden, savedInBrowser: ds.data!.persistent, snapshot, asOf, setAsOf, thresholds, plan: st.data.plan,
    tasks: tk.data ?? [], saveSheet, replaceAll, resetAll,
    saveSettings: (s) => settingsMut.mutateAsync(s), createTask, updateTask, deleteTask,
  };
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}

import { addDays, todayLocal } from "./dates";
import { SHEET_KEYS, type SheetKey } from "./data/types";

// The workspace (sheet edits, planner settings, tasks) belongs to the visitor's own browser.
// Nothing here talks to a server, so there is no shared record another visitor could read,
// change or erase. IndexedDB is used because a replaced workbook can outgrow localStorage.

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
export type SheetSource = "edit" | "upload";
export type SheetOverride = { sheet: SheetKey; rows: unknown; source: SheetSource; updated_at: string; note: string };
export type StoredSettings = { thresholds: Record<string, unknown>; plan: Record<string, unknown> };
export type WorkspaceChange = "sheets" | "settings" | "tasks";

export const WORKSPACE_DB = "campusfest-workspace-v1";
export const WORKSPACE_CHANNEL = "campusfest-workspace";
export const MAX_ROWS = 50000;
const MAX_SETTINGS_CHARS = 100000;
const STATUSES = ["todo", "in_progress", "done", "blocked"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
const SOURCES = ["manual", "ai", "analyst"];
const SETTINGS_KEY = "settings";
const STARTER_KEY = "starter-tasks";

// Every browser starts with the same three example actions; they are added once, so a
// visitor who deletes one does not get it back on the next visit.
// Deadlines are set relative to the visitor's first visit so the examples are never already overdue.
const starterDue = (days: number) => addDays(todayLocal(), days);
export const STARTER_TASKS: Task[] = [
  {
    id: "5a97a3c9-6093-4266-8c76-23c24d89eeb5",
    title: "Shift 20% of Paid Social budget to Student Referrals",
    description: "Paid Social had the largest spend in 2025 (₹93,000) and the second-highest cost per attendee (₹274, 50% show-up); Student Referrals delivered attendees at ₹69. Move budget in two steps and watch referral cost per attendee weekly.",
    campaign_id: "C02", owner: "Arjun Verma", due_date: starterDue(14), status: "todo", priority: "high", source: "manual",
    created_at: "2026-11-25T05:02:27.656Z", updated_at: "2026-11-25T05:02:27.656Z",
  },
  {
    id: "32963fe0-5f0c-47cb-bc2d-040ae31e5f21",
    title: "Sign 10 Bengaluru college clubs for group passes",
    description: "College Partnerships delivered 385 attendees (second only to Campus Ambassadors) at ₹81 each, with the highest show-up of any campaign (85.6%). Candidate clubs (to be validated, not in the data): Christ, PES, RV, BMS and Jain.",
    campaign_id: "C04", owner: "Meera Iyer", due_date: starterDue(21), status: "in_progress", priority: "high", source: "manual",
    created_at: "2026-11-25T05:02:27.656Z", updated_at: "2026-11-25T05:02:27.656Z",
  },
  {
    id: "3a470f91-f7d2-4d7b-be9f-3231bc9c00ad",
    title: "Set up 3-step reminder sequence for confirmed registrants",
    description: "Reduce no-shows: reminder 7 days, 1 day and morning of event, each with QR ticket.",
    campaign_id: null, owner: "Nisha Rao", due_date: starterDue(30), status: "todo", priority: "medium", source: "manual",
    created_at: "2026-11-25T05:02:27.656Z", updated_at: "2026-11-25T05:02:27.656Z",
  },
];

/* ---------- storage backends ---------- */

type StoreName = "sheets" | "tasks" | "meta";
const STORES: Record<StoreName, string> = { sheets: "sheet", tasks: "id", meta: "key" };
type Rec = Record<string, unknown>;
type Op =
  | { store: StoreName; type: "put"; value: Rec }
  | { store: StoreName; type: "delete"; key: string }
  | { store: StoreName; type: "clear" };
type Backend = {
  persistent: boolean;
  all(store: StoreName): Promise<unknown[]>;
  get(store: StoreName, key: string): Promise<unknown>;
  write(ops: Op[]): Promise<void>;
};

function saveError(cause: unknown): Error {
  const name = (cause as { name?: string } | null)?.name;
  if (name === "QuotaExceededError") return new Error("This browser has no room left to save. Reset the data or free up browser storage, then try again.");
  return new Error("This browser could not save the change. Please try again.");
}

function idbBackend(db: IDBDatabase): Backend {
  const request = <T,>(store: StoreName, run: (s: IDBObjectStore) => IDBRequest<T>) =>
    new Promise<T>((resolve, reject) => {
      try {
        const req = run(db.transaction(store, "readonly").objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(new Error("This browser could not read the saved workspace."));
      } catch { reject(new Error("This browser could not read the saved workspace.")); }
    });
  return {
    persistent: true,
    all: (store) => request(store, (s) => s.getAll() as IDBRequest<unknown[]>),
    get: (store, key) => request(store, (s) => s.get(key) as IDBRequest<unknown>),
    // One transaction per batch: a workbook replacement either saves every sheet or none.
    write: (ops) =>
      new Promise<void>((resolve, reject) => {
        if (!ops.length) return resolve();
        try {
          const names = [...new Set(ops.map((o) => o.store))];
          const tx = db.transaction(names, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(saveError(tx.error));
          tx.onerror = () => reject(saveError(tx.error));
          for (const op of ops) {
            const s = tx.objectStore(op.store);
            if (op.type === "put") s.put(op.value);
            else if (op.type === "delete") s.delete(op.key);
            else s.clear();
          }
        } catch (e) { reject(saveError(e)); }
      }),
  };
}

// Used only when the browser refuses storage (some private modes): the app keeps working
// for the open tab and says plainly that nothing will be kept.
function memoryBackend(): Backend {
  const data: Record<StoreName, Map<string, Rec>> = { sheets: new Map(), tasks: new Map(), meta: new Map() };
  return {
    persistent: false,
    all: async (store) => [...data[store].values()],
    get: async (store, key) => data[store].get(key),
    write: async (ops) => {
      for (const op of ops) {
        if (op.type === "put") data[op.store].set(String(op.value[STORES[op.store]]), op.value);
        else if (op.type === "delete") data[op.store].delete(op.key);
        else data[op.store].clear();
      }
    },
  };
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("unavailable"));
    let req: IDBOpenDBRequest;
    try { req = indexedDB.open(WORKSPACE_DB, 1); } catch (e) { return reject(e as Error); }
    req.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgrading or the browser clearing site data must not leave a dead handle.
      db.onversionchange = () => { db.close(); backendPromise = null; };
      db.onclose = () => { backendPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error("unavailable"));
    req.onblocked = () => reject(new Error("blocked"));
  });
}

let backendPromise: Promise<Backend> | null = null;
let fallback: Backend | null = null;
function backend(): Promise<Backend> {
  backendPromise ??= openIdb().then(idbBackend, () => (fallback ??= memoryBackend()));
  return backendPromise;
}

/** Drops the open connection so the next call reopens storage, as a page reload would. */
export function closeWorkspaceStorage() {
  backendPromise = null;
  fallback = null;
  seeding = null;
}

/** True when changes are kept in this browser; false when the browser refuses storage. */
export async function workspaceIsPersistent(): Promise<boolean> {
  return (await backend()).persistent;
}

/* ---------- cross-tab refresh ---------- */

function announce(kind: WorkspaceChange) {
  if (typeof BroadcastChannel === "undefined") return;
  try { const c = new BroadcastChannel(WORKSPACE_CHANNEL); c.postMessage(kind); c.close(); } catch { /* other tabs refresh on reload */ }
}

/** Calls back when another tab of this browser changes the workspace. */
export function onWorkspaceChange(cb: (kind: WorkspaceChange) => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  let channel: BroadcastChannel;
  try { channel = new BroadcastChannel(WORKSPACE_CHANNEL); } catch { return () => {}; }
  channel.onmessage = (e: MessageEvent) => {
    if (e.data === "sheets" || e.data === "settings" || e.data === "tasks") cb(e.data);
  };
  return () => channel.close();
}

/* ---------- validation ---------- */

const isObj = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const isSheetKey = (v: unknown): v is SheetKey => typeof v === "string" && (SHEET_KEYS as readonly string[]).includes(v);
const text = (v: unknown, max: number): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" || v.length > max) throw new Error("Invalid text field");
  return v;
};
const oneOf = (v: unknown, options: string[], fallbackValue: string) => {
  if (v === undefined) return fallbackValue;
  if (typeof v !== "string" || !options.includes(v)) throw new Error("Invalid value");
  return v;
};

function sheetRowsValid(sheet: SheetKey, rows: unknown) {
  return sheet === "event" ? isObj(rows) : Array.isArray(rows) && rows.length <= MAX_ROWS;
}

/** Normalises task fields; `partial` validates only the fields that are present. */
export function taskFields(input: Rec, partial: boolean): Partial<Task> {
  const out: Rec = {};
  if (!partial || "title" in input) {
    const title = text(input["title"], 200);
    if (!title || !title.trim()) throw new Error("Title required");
    out["title"] = title.trim();
  }
  for (const [key, max] of [["description", 4000], ["campaign_id", 100], ["owner", 100], ["due_date", 10]] as const) {
    if (key in input) out[key] = text(input[key], max);
    else if (!partial) out[key] = null;
  }
  if (out["due_date"] && !/^\d{4}-\d{2}-\d{2}$/.test(out["due_date"] as string)) throw new Error("Invalid date");
  if (!partial || "status" in input) out["status"] = oneOf(input["status"], STATUSES, "todo");
  if (!partial || "priority" in input) out["priority"] = oneOf(input["priority"], PRIORITIES, "medium");
  if (!partial || "source" in input) out["source"] = oneOf(input["source"], SOURCES, "manual");
  return out as Partial<Task>;
}

// Stored records are re-checked on every read: anything edited by hand or left by an older
// version is skipped instead of breaking a screen.
function storedTask(v: unknown): Task | null {
  if (!isObj(v) || typeof v["id"] !== "string" || !v["id"]) return null;
  if (typeof v["created_at"] !== "string" || typeof v["updated_at"] !== "string") return null;
  try {
    const f = taskFields(v, false);
    return { ...(f as Omit<Task, "id" | "created_at" | "updated_at">), id: v["id"], created_at: v["created_at"], updated_at: v["updated_at"] };
  } catch { return null; }
}

function storedSheet(v: unknown): SheetOverride | null {
  if (!isObj(v) || !isSheetKey(v["sheet"]) || !sheetRowsValid(v["sheet"], v["rows"])) return null;
  if ((v["source"] !== "edit" && v["source"] !== "upload") || typeof v["updated_at"] !== "string") return null;
  return { sheet: v["sheet"], rows: v["rows"], source: v["source"], updated_at: v["updated_at"], note: typeof v["note"] === "string" ? v["note"] : "" };
}

const byDeadline = (a: Task, b: Task) =>
  (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31") || a.created_at.localeCompare(b.created_at);

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* ---------- sheets ---------- */

export async function readSheets(): Promise<SheetOverride[]> {
  const rows = await (await backend()).all("sheets");
  return rows.map(storedSheet).filter((s): s is SheetOverride => s !== null);
}

/** Saves one or more replaced sheets in a single step. */
export async function writeSheets(sheets: Record<string, unknown>, source: SheetSource, note: string): Promise<void> {
  if (!isObj(sheets)) throw new Error("Invalid input");
  if (source !== "edit" && source !== "upload") throw new Error("Invalid source");
  const updated_at = new Date().toISOString();
  const ops: Op[] = [];
  for (const [sheet, rows] of Object.entries(sheets)) {
    if (!isSheetKey(sheet)) throw new Error("Unknown sheet");
    if (Array.isArray(rows) && rows.length > MAX_ROWS) throw new Error("Too many rows");
    if (!sheetRowsValid(sheet, rows)) throw new Error("Invalid sheet contents");
    ops.push({ store: "sheets", type: "put", value: { sheet, rows, source, updated_at, note: String(note).slice(0, 2000) } });
  }
  await (await backend()).write(ops);
  announce("sheets");
}

/** Removes every sheet edit and upload; tasks and planner settings are left alone. */
export async function clearSheets(): Promise<void> {
  await (await backend()).write([{ store: "sheets", type: "clear" }]);
  announce("sheets");
}

/* ---------- settings ---------- */

export async function readSettings(): Promise<StoredSettings | null> {
  const rec = await (await backend()).get("meta", SETTINGS_KEY);
  const value = isObj(rec) ? rec["value"] : null;
  if (!isObj(value) || !isObj(value["thresholds"]) || !isObj(value["plan"])) return null;
  return { thresholds: value["thresholds"], plan: value["plan"] };
}

export async function writeSettings(settings: { thresholds: unknown; plan: unknown }): Promise<void> {
  if (!isObj(settings) || !isObj(settings.thresholds) || !isObj(settings.plan)) throw new Error("Invalid settings");
  if (JSON.stringify(settings).length > MAX_SETTINGS_CHARS) throw new Error("Settings too large");
  const value = { thresholds: settings.thresholds, plan: settings.plan };
  await (await backend()).write([{ store: "meta", type: "put", value: { key: SETTINGS_KEY, value, updated_at: new Date().toISOString() } }]);
  announce("settings");
}

/* ---------- tasks ---------- */

let seeding: Promise<void> | null = null;
function seedStarterTasks(): Promise<void> {
  seeding ??= (async () => {
    const b = await backend();
    if (await b.get("meta", STARTER_KEY)) return;
    await b.write([
      ...STARTER_TASKS.map((t): Op => ({ store: "tasks", type: "put", value: { ...t } })),
      { store: "meta", type: "put", value: { key: STARTER_KEY, value: 1 } },
    ]);
  })().catch((e) => { seeding = null; throw e; });
  return seeding;
}

export async function readTasks(): Promise<Task[]> {
  await seedStarterTasks();
  const rows = await (await backend()).all("tasks");
  return rows.map(storedTask).filter((t): t is Task => t !== null).sort(byDeadline);
}

export async function createTask(input: Record<string, unknown>): Promise<Task> {
  const fields = taskFields(input ?? {}, false) as Omit<Task, "id" | "created_at" | "updated_at">;
  await seedStarterTasks();
  const now = new Date().toISOString();
  const task: Task = { ...fields, id: newId(), created_at: now, updated_at: now };
  await (await backend()).write([{ store: "tasks", type: "put", value: { ...task } }]);
  announce("tasks");
  return task;
}

export async function updateTask(id: string, patch: Record<string, unknown>): Promise<void> {
  if (typeof id !== "string" || !id) throw new Error("Invalid id");
  const fields = taskFields(patch ?? {}, true);
  const b = await backend();
  const current = storedTask(await b.get("tasks", id));
  if (!current) throw new Error("This task no longer exists");
  await b.write([{ store: "tasks", type: "put", value: { ...current, ...fields, id, updated_at: new Date().toISOString() } }]);
  announce("tasks");
}

export async function deleteTask(id: string): Promise<void> {
  if (typeof id !== "string" || !id) throw new Error("Invalid id");
  await seedStarterTasks();
  await (await backend()).write([{ store: "tasks", type: "delete", key: id }]);
  announce("tasks");
}

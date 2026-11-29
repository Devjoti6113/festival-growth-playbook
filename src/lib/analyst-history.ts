import { z } from "zod";

export const ANALYST_HISTORY_KEY = "campusfest.analyst.history.v1";

/** One entry in an answer's activity log: what the analyst did, in order. */
const stepSchema = z.object({
  kind: z.enum(["prepare", "change", "think", "read", "calc", "plan", "task", "check", "revise", "error"]),
  label: z.string(),
  detail: z.string().optional(),
  ms: z.number().optional(),
});
const changeSchema = z.object({ key: z.string(), label: z.string(), before: z.string(), after: z.string(), delta: z.string().nullable(), rank: z.union([z.literal(1), z.literal(2), z.literal(3)]) });
const factSchema = z.object({ key: z.string(), label: z.string(), value: z.union([z.number(), z.string(), z.null()]), unit: z.enum(["inr", "inr2", "count", "share", "multiple", "number", "text"]), rank: z.union([z.literal(1), z.literal(2), z.literal(3)]) });

/** Result of the code-run evidence check on an answer (see analyst-rigor.ts). */
const auditSchema = z.object({
  checked: z.number(), data: z.number(), calculated: z.number(), given: z.number(),
  assumptions: z.array(z.string()), untraced: z.array(z.string()), missing: z.array(z.string()),
  revised: z.boolean().optional(),
});

const messageSchema = z.object({
  // "notice" = written by the app when the workspace changed between two answers.
  role: z.enum(["user", "assistant", "notice"]),
  text: z.string(),
  steps: z.array(stepSchema).optional(),
  audit: auditSchema.optional(),
  elapsedMs: z.number().optional(),
  changes: z.array(changeSchema).optional(),
  hiddenChanges: z.number().optional(),
  tools: z.array(z.object({ name: z.string(), args: z.string(), result: z.string() })).optional(),
  proposals: z.array(z.object({
    id: z.string(),
    state: z.enum(["pending", "created", "discarded"]),
    task: z.object({
      title: z.string(), description: z.string(), priority: z.string(),
      campaign_id: z.string().nullable(), owner: z.string().nullable(), due_date: z.string().nullable(),
      due_date_adjusted: z.boolean().optional(),
    }),
  })).optional(),
  error: z.boolean().optional(),
});

const historySchema = z.object({
  version: z.literal(1),
  msgs: z.array(messageSchema),
  items: z.array(z.record(z.string(), z.unknown())),
  input: z.string(),
  dataRevision: z.string().optional(),
  /** The workspace facts the analyst last answered from; compared with the current ones to describe changes. */
  lastBrief: z.array(factSchema).optional(),
});

export type AnalystMessage = z.infer<typeof messageSchema>;
export type ActivityStep = z.infer<typeof stepSchema>;
export type AnalystHistory = z.infer<typeof historySchema>;

export async function analystDataRevision(context: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(context));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function reusableAnalystItems(history: Pick<AnalystHistory, "items" | "dataRevision">, currentRevision: string) {
  return history.dataRevision === currentRevision ? history.items : [];
}

const MAX_CONTEXT_TURNS = 10;
const MAX_ANSWER_CHARS = 2400;
/** Above this size, replaying every earlier lookup result costs more time than it saves. */
export const MAX_CONTEXT_CHARS = 48_000;

/**
 * Model context rebuilt from what was said, without earlier lookup results. Used when those results
 * describe a previous state of the workspace, or when the conversation has grown too long to replay.
 */
export function contextFromTranscript(msgs: AnalystMessage[]): { role: "user" | "assistant"; content: string }[] {
  const turns = msgs
    .filter((m): m is AnalystMessage & { role: "user" | "assistant" } => (m.role === "user" || m.role === "assistant") && !m.error && m.text.trim().length > 0)
    .slice(-MAX_CONTEXT_TURNS)
    .map((m) => ({ role: m.role, content: m.role === "assistant" && m.text.length > MAX_ANSWER_CHARS ? `${m.text.slice(0, MAX_ANSWER_CHARS)} …[shortened]` : m.text }));
  while (turns.length && turns[0]?.role !== "user") turns.shift();
  return turns;
}

/** Earlier evidence is reused only for the same workspace revision and while it is still cheap to replay. */
export function compactAnalystItems(items: Record<string, unknown>[], msgs: AnalystMessage[]): Record<string, unknown>[] {
  return JSON.stringify(items).length > MAX_CONTEXT_CHARS ? contextFromTranscript(msgs) : items;
}

export function readAnalystHistory(storage: Pick<Storage, "getItem">): AnalystHistory | null {
  try {
    const raw = storage.getItem(ANALYST_HISTORY_KEY);
    if (!raw) return null;
    const result = historySchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function writeAnalystHistory(storage: Pick<Storage, "setItem" | "removeItem">, history: AnalystHistory): boolean {
  try {
    if (!history.msgs.length && !history.items.length && !history.input) storage.removeItem(ANALYST_HISTORY_KEY);
    else storage.setItem(ANALYST_HISTORY_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}
import { z } from "zod";

export const ANALYST_HISTORY_KEY = "campusfest.analyst.history.v1";

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  tools: z.array(z.object({ name: z.string(), args: z.string(), result: z.string() })).optional(),
  proposals: z.array(z.object({
    id: z.string(),
    state: z.enum(["pending", "created", "discarded"]),
    task: z.object({
      title: z.string(), description: z.string(), priority: z.string(),
      campaign_id: z.string().nullable(), owner: z.string().nullable(), due_date: z.string().nullable(),
    }),
  })).optional(),
  error: z.boolean().optional(),
});

const historySchema = z.object({
  version: z.literal(1),
  msgs: z.array(messageSchema),
  items: z.array(z.record(z.string(), z.unknown())),
  input: z.string(),
});

export type AnalystMessage = z.infer<typeof messageSchema>;
export type AnalystHistory = z.infer<typeof historySchema>;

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
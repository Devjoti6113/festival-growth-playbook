import { createServerFn } from "@tanstack/react-start";
import { ANALYST_TOOLS } from "./analyst-tools";

const INSTRUCTIONS = `You are the Growth Analyst inside the CampusFest Growth Center (attendee growth for a Bengaluru college festival; 2025 data is the fictional "CampusFest 2025" dataset).

Rules:
- Use ONLY numbers returned by tools in this conversation. Never invent, recall or estimate numbers from general knowledge. Call tools before answering any data question; call them again for follow-ups if the date, campaign or scope changed.
- Every derived number (difference, ratio, gap to goal, required rate, what-if) MUST come from the calculate tool. Show the formula briefly.
- Separate clearly: **Evidence** (from data), **Assumption** (planning model inputs, benchmarks, judgement), **Recommendation**.
- If the data cannot answer (e.g. demographics, colleges, gender, ticket revenue, sponsor data, social sentiment, causality between channels, unique reach across days, anything after the last record date), say so plainly, say what data would be needed, and offer the closest answer the data does support.
- Impressions, clicks, sessions, reach and email opens are anonymous events, not unique people; do not present them as people.
- Respect the as-of date: a snapshot before the event has no attendance. Target versions change over time; use the version in force for the date asked.
- When recommending action, tie it to the scale/change/stop flags and thresholds, and offer to create a task. Use propose_task only when the user wants an action tracked; the task is created only after the user confirms.
- Be concise: lead with the answer in 1-2 sentences, then a short table or bullets. Use ₹ and Indian digit grouping. Mention the as-of date used.`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = Record<string, any>;

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
// Tried in order; free-tier models are often briefly overloaded (503).
const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.5-flash", "gemini-flash-latest"];

/** Gemini rejects JSON-schema type unions like ["string","null"]; convert to single type + nullable. */
function geminiSchema(x: any): any {
  if (Array.isArray(x)) return x.map(geminiSchema);
  if (!x || typeof x !== "object") return x;
  const o: any = {};
  for (const [k, v] of Object.entries(x)) {
    if (k === "additionalProperties") continue;
    if (k === "type" && Array.isArray(v)) { o.type = v.find((t) => t !== "null") ?? "string"; if (v.includes("null")) o.nullable = true; }
    else o[k] = geminiSchema(v);
  }
  return o;
}

/** Conversation is kept in Responses-style items in the browser; translate to chat messages for Gemini. */
function toMessages(items: Item[], system: string) {
  const msgs: any[] = [{ role: "system", content: system }];
  for (const it of items) {
    if (it["type"] === "function_call") {
      const last = msgs[msgs.length - 1];
      // Replay the original tool call (keeps Gemini's thought_signature in extra_content).
      const tc = it["raw"] ?? { id: it["call_id"], type: "function", function: { name: it["name"], arguments: it["arguments"] ?? "{}" } };
      if (last?.role === "assistant" && last.tool_calls) last.tool_calls.push(tc);
      else msgs.push({ role: "assistant", content: null, tool_calls: [tc] });
    } else if (it["type"] === "function_call_output") {
      msgs.push({ role: "tool", tool_call_id: it["call_id"], content: String(it["output"]) });
    } else if (it["type"] === "message" || it["role"]) {
      const c = it["content"];
      const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((p: any) => p.text ?? "").join("") : "";
      msgs.push({ role: it["role"] === "assistant" ? "assistant" : "user", content: text });
    }
  }
  return msgs;
}


export const analystStep = createServerFn({ method: "POST" })
  .inputValidator((d: { items: Item[]; asOf: string }) => {
    if (!Array.isArray(d.items) || d.items.length > 200) throw new Error("Invalid conversation");
    return d;
  })
  .handler(async ({ data }) => {
    const key = process.env["GEMINI_API_KEY"];
    if (!key) return { output: [] as Item[], calls: [], text: "", error: "The Gemini key is not set up yet." as string | null };
    try {
      const system = `${INSTRUCTIONS}\n\nThe date currently selected in the app is ${data.asOf}. Today's real date is irrelevant; the dataset covers its own period.`;
      const tools = ANALYST_TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: geminiSchema(t.parameters) } }));
      const messages = toMessages(data.items, system);
      let res!: Response;
      for (const model of GEMINI_MODELS) {
        res = await fetch(GEMINI_URL, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify({ model, messages, tools }) });
        if (![429, 500, 503, 404].includes(res.status)) break;
        console.error("gemini fallback", model, res.status);
      }
      if (!res.ok) {
        console.error("gemini error", res.status, (await res.text()).slice(0, 500));
        const msg = res.status === 429 ? "The free Gemini limit was reached. Try again later or replace the key in Project Settings → Secrets." : res.status === 503 ? "Gemini is busy right now (free tier). Try again in a moment." : res.status === 400 || res.status === 403 ? "Gemini rejected the request. Check that the Gemini key is valid." : "The AI service could not answer this time.";
        return { output: [], calls: [], text: "", error: msg };
      }
      const json: any = await res.json();
      const m = json?.choices?.[0]?.message ?? {};
      const rawCalls = ((m.tool_calls ?? []) as any[]).map((c, i) => ({ ...c, id: String(c.id || `call_${Date.now()}_${i}`) }));
      const calls = rawCalls.map((c) => ({ call_id: c.id as string, name: String(c.function?.name), arguments: String(c.function?.arguments ?? "{}") }));
      const text = typeof m.content === "string" ? m.content : "";
      const output: Item[] = [
        ...(text ? [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }] : []),
        ...calls.map((c, i) => ({ type: "function_call", ...c, raw: rawCalls[i] })),
      ];
      return { output, calls, text, error: null as string | null };
    } catch (e) {
      console.error("analyst error", e);
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      return { output: [], calls: [], text: "", error: timedOut ? "Gemini took too long to answer. Please try again." : "The AI analyst hit an unexpected error." };
    }
  });

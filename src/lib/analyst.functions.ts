import { createServerFn } from "@tanstack/react-start";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";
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

export const analystStep = createServerFn({ method: "POST" })
  .inputValidator((d: { items: Item[]; asOf: string }) => {
    if (!Array.isArray(d.items) || d.items.length > 200) throw new Error("Invalid conversation");
    return d;
  })
  .handler(async ({ data }) => {
    try {
      const res = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions: `${INSTRUCTIONS}\n\nThe date currently selected in the app is ${data.asOf}. Today's real date is irrelevant; the dataset covers its own period.`,
        input: data.items as never,
        tools: ANALYST_TOOLS as never,
        include: ["reasoning.encrypted_content"],
      });
      const output = (res as unknown as { output?: Item[] }).output ?? [];
      const calls = output
        .filter((o) => o["type"] === "function_call")
        .map((o) => ({ call_id: String(o["call_id"]), name: String(o["name"]), arguments: String(o["arguments"] ?? "{}") }));
      const text = output
        .filter((o) => o["type"] === "message")
        .flatMap((o) => ((o["content"] as Item[] | undefined) ?? []).filter((c) => c["type"] === "output_text").map((c) => String(c["text"])))
        .join("\n");
      return { output, calls, text, error: null as string | null };
    } catch (e) {
      if (e instanceof GatewayError) {
        console.error("analyst gateway error", e.code, e.message);
        const msg = e.code === "payment_required" ? "AI credits are used up for this workspace." : e.code === "rate_limited" ? "Too many requests right now. Wait a moment and try again." : "The AI service could not answer this time.";
        return { output: [], calls: [], text: "", error: msg };
      }
      console.error("analyst error", e);
      return { output: [], calls: [], text: "", error: "The AI analyst hit an unexpected error." };
    }
  });

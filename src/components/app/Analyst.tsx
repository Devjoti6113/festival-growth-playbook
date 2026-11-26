import { useRef, useState, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Check, Loader2, Send, Trash2, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { analystStep } from "@/lib/analyst.functions";
import { executeTool, type ProposedTask } from "@/lib/analyst-tools";
import { useData } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { analystDataRevision, reusableAnalystItems, readAnalystHistory, writeAnalystHistory, type AnalystHistory, type AnalystMessage } from "@/lib/analyst-history";

type ToolUse = { name: string; args: string; result: string };
type Proposal = { id: string; task: ProposedTask; state: "pending" | "created" | "discarded" };
type Msg = AnalystMessage;
type Item = Record<string, unknown>;

const SUGGESTIONS = [
  "Which campaigns should we scale, change or stop, and why?",
  "Where is the biggest drop-off in the funnel?",
  "Were we on track for the registration goal on 20 March 2025?",
  "If we move ₹30,000 from Paid Social to Student Referrals, what happens to the 2026 plan?",
  "How many attendees came from Instagram influencers in Koramangala?",
];

export function Analyst({ visible = true }: { visible?: boolean }) {
  const data = useData();
  const step = useServerFn(analystStep);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingData, setCheckingData] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [dataRevision, setDataRevision] = useState("");
  const storageWarning = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  function saveHistory(history: AnalystHistory) {
    let saved = false;
    try { saved = writeAnalystHistory(window.localStorage, history); }
    catch { /* Browser storage may be disabled. */ }
    if (!saved && !storageWarning.current) {
      storageWarning.current = true;
      toast.error("Chat cannot be saved in this browser. Refreshing may lose it.");
    }
  }
  useEffect(() => {
    try {
      const saved = readAnalystHistory(window.localStorage);
      if (saved) {
        setMsgs(saved.msgs);
        setItems(saved.items);
        setInput(saved.input);
        setDataRevision(saved.dataRevision ?? "");
      }
    } catch { /* Browser storage may be disabled. */ }
    setHistoryReady(true);
  }, []);
  useEffect(() => {
    if (!historyReady) return;
    let saved = false;
    try {
      saved = writeAnalystHistory(window.localStorage, { version: 1, msgs, items, input, dataRevision });
    } catch { /* Browser storage may be disabled. */ }
    if (!saved && !storageWarning.current) {
      storageWarning.current = true;
      toast.error("Chat cannot be saved in this browser. Refreshing may lose it.");
    }
  }, [historyReady, msgs, items, input, dataRevision]);
  // Move only the transcript. Page-level scrolling (scrollIntoView) would drag every page down to the chat.
  useEffect(() => { const list = listRef.current; if (list) list.scrollTop = list.scrollHeight; }, [msgs, busy, visible]);

  async function ask(q: string) {
    if (!q.trim() || busy || !historyReady) return;
    setInput("");
    setBusy(true);
    setCheckingData(false);
    const nextMsgs: Msg[] = [...msgs, { role: "user", text: q }];
    // Save before hashing or waiting for Gemini so even an immediate refresh retains the question.
    saveHistory({ version: 1, msgs: nextMsgs, items, input: "", dataRevision });
    setMsgs(nextMsgs);
    let conv: Item[] = [];
    const tools: ToolUse[] = [];
    const proposals: Proposal[] = [];
    let text = "";
    try {
      const ctx = { dataset: data.dataset, thresholds: data.thresholds, plan: data.plan, tasks: data.tasks, asOf: data.asOf };
      const revision = await analystDataRevision(ctx);
      conv = [...reusableAnalystItems({ items, dataRevision }, revision), { role: "user", content: q }];
      setDataRevision(revision);
      setItems(conv);
      saveHistory({ version: 1, msgs: nextMsgs, items: conv, input: "", dataRevision: revision });
      for (let i = 0; i < 10; i++) {
        setCheckingData(false);
        const res = await step({ data: { items: conv, asOf: data.asOf } });
        if (res.error) { const error = res.error; setItems(conv); setMsgs((m) => [...m, { role: "assistant", text: error, error: true }]); return; }
        conv = [...conv, ...(res.output as Item[])];
        if (res.text) text = res.text;
        if (!res.calls.length) break;
        setCheckingData(res.calls.some((call) => call.name !== "calculate" && call.name !== "propose_task"));
        for (const c of res.calls) {
          let args: Record<string, unknown> = {};
          try { args = JSON.parse(c.arguments) as Record<string, unknown>; } catch { /* keep empty */ }
          const out = executeTool(c.name, args, ctx);
          if (out.proposal) proposals.push({ id: c.call_id, task: out.proposal, state: "pending" });
          const result = JSON.stringify(out.result);
          tools.push({ name: c.name, args: c.arguments, result });
          conv.push({ type: "function_call_output", call_id: c.call_id, output: result });
        }
      }
      setItems(conv);
      setMsgs((m) => [...m, { role: "assistant", text: text || "I could not produce an answer.", tools, proposals }]);
    } catch (e) {
      setItems(conv);
      setMsgs((m) => [...m, { role: "assistant", text: `Something went wrong: ${(e as Error).message}`, error: true }]);
    } finally {
      setBusy(false);
      setCheckingData(false);
    }
  }

  async function decide(mi: number, pid: string, accept: boolean) {
    const p = msgs[mi]?.proposals?.find((x) => x.id === pid);
    if (!p) return;
    if (accept) {
      try {
        await data.createTask({ ...p.task, status: "todo", source: "ai" });
        toast.success("Task created");
      } catch (e) { toast.error((e as Error).message); return; }
    }
    const state = accept ? "created" : "discarded";
    setMsgs((m) => m.map((x, i) => (i !== mi ? x : { ...x, proposals: x.proposals?.map((y) => (y.id === pid ? { ...y, state } : y)) })));
    setItems((it) => [...it, { role: "user", content: `[system note] The user ${accept ? "confirmed and created" : "discarded"} the proposed task "${p.task.title}".` }]);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-[3.8125rem] items-center justify-between gap-2 border-b border-border px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Bot className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="text-sm font-semibold">Growth Analyst</div>
            <div className="text-[11px] text-muted-foreground">Answers from your current data · as of {data.asOf}</div>
          </div>
        </div>
        {msgs.length > 0 && (
          <Button size="icon" variant="ghost" aria-label="Clear conversation" disabled={busy} onClick={() => { saveHistory({ version: 1, msgs: [], items: [], input: "", dataRevision: "" }); setMsgs([]); setItems([]); setInput(""); setDataRevision(""); }}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div ref={listRef} data-testid="analyst-transcript" className="analyst-transcript flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {msgs.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Every number comes from a calculation on the data loaded in this app. Try:</p>
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => ask(s)} className="block w-full rounded-md border border-border bg-card/60 px-3 py-2 text-left text-xs hover:border-primary/50">{s}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ml-8 rounded-lg bg-primary/15 px-3 py-2 text-sm" : "text-sm"}>
            {m.role === "assistant" && m.tools && m.tools.length > 0 && (
              <details className="mb-2 rounded border border-border bg-card/50 px-2 py-1 text-[11px] text-muted-foreground">
                <summary className="flex cursor-pointer items-center gap-1"><Wrench className="h-3 w-3" /> Used {m.tools.length} data lookup{m.tools.length > 1 ? "s" : ""}: {[...new Set(m.tools.map((t) => t.name))].join(", ")}</summary>
                <div className="mt-1 max-h-60 space-y-1 overflow-auto">
                  {m.tools.map((t, j) => (
                    <div key={j} className="num break-all"><span className="text-primary">{t.name}</span>({t.args}) → {t.result.slice(0, 400)}{t.result.length > 400 ? "…" : ""}</div>
                  ))}
                </div>
              </details>
            )}
            {m.role === "assistant" ? (
              <div className={`prose-analyst ${m.error ? "text-destructive" : ""}`}><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown></div>
            ) : m.text}
            {m.proposals?.map((p) => (
              <div key={p.id} className="mt-2 rounded-md border border-primary/40 bg-accent/40 p-3 text-xs">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-primary">Proposed task</div>
                <div className="font-semibold">{p.task.title}</div>
                <div className="mt-1 text-muted-foreground">{p.task.description}</div>
                <div className="mt-1 text-muted-foreground">Owner: {p.task.owner ?? "—"} · Due: {p.task.due_date ?? "—"} · Priority: {p.task.priority}{p.task.campaign_id ? ` · ${p.task.campaign_id}` : ""}</div>
                {p.state === "pending" ? (
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" onClick={() => decide(i, p.id, true)}><Check className="h-3 w-3" /> Confirm</Button>
                    <Button size="sm" variant="ghost" onClick={() => decide(i, p.id, false)}><X className="h-3 w-3" /> Discard</Button>
                  </div>
                ) : <div className="mt-2 font-semibold">{p.state === "created" ? "✓ Added to Tasks" : "Discarded"}</div>}
              </div>
            ))}
          </div>
        ))}
        {busy && <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> {checkingData ? "Checking the data…" : "Thinking…"}</div>}
      </div>
      <form className="flex gap-2 border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
        <Textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about performance, bottlenecks, plans…" className="min-h-[44px] resize-none text-sm"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(input); } }} />
        <Button type="submit" size="icon" disabled={!historyReady || busy || !input.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
      </form>
    </div>
  );
}

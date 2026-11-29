import { useMemo, useRef, useState, useEffect, type ComponentType } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeftRight, Bot, Brain, Calculator, Check, ChevronRight, Database, FileSearch, LineChart, ListChecks, Loader2, PenLine, Send, ShieldAlert, ShieldCheck, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { analystStep } from "@/lib/analyst.functions";
import { executeTool, type ProposedTask } from "@/lib/analyst-tools";
import { useData } from "@/lib/store";
import { SHEET_LABELS } from "@/lib/data/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { analystDataRevision, compactAnalystItems, contextFromTranscript, readAnalystHistory, writeAnalystHistory, type ActivityStep, type AnalystHistory, type AnalystMessage } from "@/lib/analyst-history";
import { briefForModel, briefHeadline, buildBrief, changeNote, describeChange, diffBriefs, type Fact } from "@/lib/analyst-brief";
import { describeToolCall, summariseSteps, WORKSPACE_SOURCES } from "@/lib/analyst-activity";
import { auditAnswer, auditPasses, campaignsIn, challengeNote, collectEvidence, describeAudit, profileQuestion, revisionRequest, type AnswerAudit } from "@/lib/analyst-rigor";
import { addDays, ASK_ANALYST_EVENT, todayLocal } from "@/lib/dates";
import { fmtDate } from "@/lib/format";
import type { Snapshot } from "@/lib/metrics";
import type { Dataset } from "@/lib/data/types";

type ToolUse = { name: string; args: string; result: string };
type Proposal = { id: string; task: ProposedTask; state: "pending" | "created" | "discarded" };
type Msg = AnalystMessage;
type Item = Record<string, unknown>;
type Live = { doing: string; steps: ActivityStep[]; startedAt: number };

/** Starter questions built from the current data, so they stay answerable after any upload. */
export function buildSuggestions(snapshot: Snapshot, dataset: Dataset): string[] {
  const out = ["Which campaigns should we scale, change or stop, and why?", "Where is the biggest drop-off in the funnel?"];
  const stop = snapshot.campaigns.find((c) => c.flag === "stop");
  if (stop) out.push(`Why is ${stop.campaign_name} flagged Stop, and where should its budget go instead?`);
  const { history_end } = dataset.event;
  // One month before the end of the record (20 March for the original 2025 workbook).
  const mid = /^\d{4}-\d{2}-\d{2}$/.test(history_end) ? fmtDate(addDays(history_end, -31)) : null;
  if (mid && mid !== "—") out.push(`Were we on track for the registration goal on ${mid}?`);
  const ranked = [...snapshot.campaigns].filter((c) => c.rates.costPerAttendee !== null && c.funnel.spend > 0).sort((a, b) => b.rates.costPerAttendee! - a.rates.costPerAttendee!);
  const worst = ranked[0], best = ranked[ranked.length - 1];
  const planYear = (Number(history_end.slice(0, 4)) || 2025) + 1;
  if (worst && best && worst !== best) out.push(`If we move ₹30,000 from ${worst.campaign_name} to ${best.campaign_name}, what happens to the ${planYear} plan?`);
  out.push("How many attendees came from Instagram influencers in Koramangala?");
  return out.slice(0, 5);
}

/** Rounds allowed for one answer: lookups, calculations and at most one correction. */
const MAX_ROUNDS = 8;
const MAX_DETAIL_CHARS = 1500;
const MAX_SAVED_RESULT_CHARS = 2000;
const clip = (text: string, max = MAX_DETAIL_CHARS) => (text.length > max ? `${text.slice(0, max)}…` : text);

const STEP_ICON: Record<ActivityStep["kind"], ComponentType<{ className?: string }>> = {
  prepare: Database, change: ArrowLeftRight, think: Brain, read: FileSearch, calc: Calculator, plan: LineChart, task: ListChecks, check: ShieldCheck, revise: PenLine, error: TriangleAlert,
};

/** Every lookup result the model can currently see, with the tool that produced it. */
function lookupsIn(items: Item[]): { name: string; result: string }[] {
  const names = new Map<string, string>();
  const out: { name: string; result: string }[] = [];
  for (const it of items) {
    if (it["type"] === "function_call") names.set(String(it["call_id"]), String(it["name"]));
    else if (it["type"] === "function_call_output") out.push({ name: names.get(String(it["call_id"])) ?? "lookup", result: String(it["output"]) });
  }
  return out;
}

function ActivityLog({ steps }: { steps: ActivityStep[] }) {
  return (
    <ol className="mt-1.5 space-y-1.5">
      {steps.map((s, i) => {
        const Icon = STEP_ICON[s.kind];
        return (
          <li key={i} className="flex gap-1.5">
            <Icon className={`mt-0.5 h-3 w-3 shrink-0 ${s.kind === "error" ? "text-destructive" : "text-primary"}`} />
            <div className="min-w-0 flex-1">
              <div className="text-foreground/90">{s.label}{s.ms !== undefined && s.ms >= 100 ? <span className="text-muted-foreground"> · {(s.ms / 1000).toFixed(1)}s</span> : null}</div>
              {s.detail && <div className="mt-0.5 whitespace-pre-wrap break-words text-muted-foreground">{s.detail}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Seconds({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 500); return () => window.clearInterval(id); }, []);
  return <span className="num shrink-0 text-muted-foreground">{Math.max(0, Math.round((now - since) / 1000))}s</span>;
}

export function Analyst({ visible = true }: { visible?: boolean }) {
  const data = useData();
  const suggestions = useMemo(() => { try { return buildSuggestions(data.snapshot, data.dataset); } catch { return ["Which campaigns should we scale, change or stop, and why?", "Where is the biggest drop-off in the funnel?"]; } }, [data.snapshot, data.dataset]);
  const step = useServerFn(analystStep);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState("");
  // Other screens can hand the analyst a question; it is placed in the box for the user to review and send.
  useEffect(() => {
    const onAsk = (e: Event) => { const q = (e as CustomEvent<string>).detail; if (typeof q === "string") setInput(q); };
    window.addEventListener(ASK_ANALYST_EVENT, onAsk);
    return () => window.removeEventListener(ASK_ANALYST_EVENT, onAsk);
  }, []);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const [liveOpen, setLiveOpen] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [dataRevision, setDataRevision] = useState("");
  const [lastBrief, setLastBrief] = useState<Fact[] | undefined>(undefined);
  const storageWarning = useRef(false);
  const lastModel = useRef<string | undefined>(undefined);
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
        setLastBrief(saved.lastBrief);
      }
    } catch { /* Browser storage may be disabled. */ }
    setHistoryReady(true);
  }, []);
  useEffect(() => {
    if (!historyReady) return;
    saveHistory({ version: 1, msgs, items, input, dataRevision, ...(lastBrief ? { lastBrief } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyReady, msgs, items, input, dataRevision, lastBrief]);
  // Move only the transcript. Page-level scrolling (scrollIntoView) would drag every page down to the chat.
  useEffect(() => { const list = listRef.current; if (list) list.scrollTop = list.scrollHeight; }, [msgs, busy, visible, live?.doing]);

  async function ask(q: string) {
    if (!q.trim() || busy || !historyReady) return;
    const startedAt = Date.now();
    setInput("");
    setBusy(true);
    const steps: ActivityStep[] = [];
    let mark = startedAt;
    const doing = (text: string) => setLive({ doing: text, steps: [...steps], startedAt });
    const log = (kind: ActivityStep["kind"], label: string, detail?: string) => {
      const now = Date.now();
      steps.push({ kind, label, ...(detail ? { detail: clip(detail) } : {}), ms: now - mark });
      mark = now;
    };
    doing("Reading the workspace");
    let transcript: Msg[] = [...msgs, { role: "user", text: q }];
    // Save before hashing or waiting for Gemini so even an immediate refresh retains the question.
    saveHistory({ version: 1, msgs: transcript, items, input: "", dataRevision, ...(lastBrief ? { lastBrief } : {}) });
    setMsgs(transcript);
    let conv: Item[] = items;
    const tools: ToolUse[] = [];
    const proposals: Proposal[] = [];
    const finish = (message: Msg) => { setItems(conv); setMsgs([...transcript, { ...message, steps: [...steps], elapsedMs: Date.now() - startedAt }]); };
    try {
      const ctx = { dataset: data.dataset, thresholds: data.thresholds, plan: data.plan, tasks: data.tasks, asOf: data.asOf, today: todayLocal() };
      const facts = buildBrief({ ...ctx, changedSheets: data.overridden.map((o) => SHEET_LABELS[o.sheet] ?? o.sheet) });
      const revision = await analystDataRevision(ctx);
      log("prepare", "Read the workspace", `${WORKSPACE_SOURCES}\nFound: ${briefHeadline(facts)}`);

      // What the model is given from earlier turns. Lookup results are reused only for the same
      // workspace revision; after a change it gets what was said plus an exact before → now list.
      const notes: string[] = msgs.flatMap((m) => (m.role === "notice" && m.changes ? m.changes.map(describeChange) : []));
      let context: Item[];
      if (dataRevision === "" || dataRevision === revision) context = compactAnalystItems(items, msgs);
      else {
        doing("Comparing with the workspace at my last answer");
        const summary = lastBrief ? diffBriefs(lastBrief, facts) : null;
        const note = summary ? changeNote(summary) : "[Workspace update — written by the app, not typed by the user]\nThe workspace was edited since your last answer. Your earlier answers describe a previous state; use only the current snapshot.";
        notes.push(note);
        context = [...contextFromTranscript(msgs), { role: "user", content: note }];
        const count = summary?.changes.length ?? 0;
        const notice: Msg = { role: "notice", text: !summary ? "The workspace was edited since the last answer." : count ? `${count} value${count === 1 ? "" : "s"} changed since the last answer` : "Records were edited since the last answer, but no summary figure changed.", ...(summary ? { changes: summary.shown, hiddenChanges: summary.hidden } : {}) };
        transcript = [...msgs, notice, { role: "user", text: q }];
        setMsgs(transcript);
        log("change", count ? `Compared with my last answer: ${count} value${count === 1 ? "" : "s"} changed` : "Compared with my last answer: no summary figure changed", summary?.shown.slice(0, 8).map(describeChange).join("\n"));
      }
      const profile = profileQuestion(q);
      const previous = [...msgs].reverse().find((m) => m.role === "assistant" && !m.error);
      if (profile.challenge && previous) {
        context = [...context, { role: "user", content: challengeNote(previous.audit) }];
        log("check", "Re-opened my previous answer because you questioned it", previous.audit ? describeAudit(previous.audit)?.text : "It quoted no workspace figures, so it is re-examined on its reasoning.");
      }
      conv = [...context, { role: "user", content: q }];
      setDataRevision(revision);
      setLastBrief(facts);
      setItems(conv);
      saveHistory({ version: 1, msgs: transcript, items: conv, input: "", dataRevision: revision, lastBrief: facts });

      const brief = briefForModel(facts);
      const campaigns = campaignsIn(facts);
      const userTexts = [...msgs.filter((m) => m.role === "user").map((m) => m.text), q];
      let text = "";
      let audit: AnswerAudit | null = null;
      /** A draft that failed the evidence check: where it sits in the conversation, in case the correction fails. */
      let rejected: { at: number; text: string; audit: AnswerAudit } | null = null;
      let readSoFar: string[] = [];
      for (let round = 0; round < MAX_ROUNDS; round++) {
        doing(rejected ? "Rewriting the answer with the corrections" : round === 0 ? "Thinking about your question" : readSoFar.length ? `Reasoning over ${readSoFar.join(", ")}` : "Reasoning over the results");
        const res = await step({ data: { items: conv, asOf: data.asOf, today: todayLocal(), brief, ...(lastModel.current ? { model: lastModel.current } : {}) } });
        if (res.error) {
          if (!rejected) { log("error", "The AI service did not answer", res.error); finish({ role: "assistant", text: res.error, error: true }); return; }
          // The correction could not be fetched: show the draft, with what the check found.
          log("error", "Could not fetch the corrected answer", res.error);
          conv = conv.slice(0, rejected.at + 1);
          text = rejected.text;
          audit = { ...rejected.audit, revised: false };
          break;
        }
        if (res.model) lastModel.current = res.model;
        const at = conv.length;
        conv = [...conv, ...(res.output as Item[])];
        const notesFromModel = res.thoughts ? `Reasoning notes:\n${res.thoughts}` : undefined;
        if (res.calls.length) {
          log("think", round === 0 ? "Thought about the question and chose what to check" : "Reasoned over the results and chose what else to check", notesFromModel);
          readSoFar = [];
          for (const c of res.calls) {
            let args: Record<string, unknown> = {};
            try { args = JSON.parse(c.arguments) as Record<string, unknown>; } catch { /* keep empty */ }
            const out = executeTool(c.name, args, ctx);
            const activity = describeToolCall(c.name, args, out.result);
            doing(activity.doing);
            if (out.proposal) proposals.push({ id: c.call_id, task: out.proposal, state: "pending" });
            const result = JSON.stringify(out.result);
            tools.push({ name: c.name, args: c.arguments, result: clip(result, MAX_SAVED_RESULT_CHARS) });
            conv.push({ type: "function_call_output", call_id: c.call_id, output: result });
            log(activity.kind, activity.label, activity.detail);
            readSoFar.push(activity.label.replace(/^(Read|Ran|Calculated|Drafted)\s+/, "").split(" · ")[0] ?? activity.label);
          }
          continue;
        }
        log("think", rejected ? "Rewrote the answer" : round === 0 ? "Thought it through and wrote the answer" : "Reasoned over the results and wrote the answer", notesFromModel);
        text = res.text;
        doing("Checking every figure against the data");
        const checked = auditAnswer(text, collectEvidence({ facts, lookups: lookupsIn(conv), userTexts, notes }), { question: q, campaigns });
        const verdict = describeAudit(checked);
        if (text && !auditPasses(checked) && !rejected) {
          log("check", "Checked the draft against the data: not good enough to show", verdict?.text);
          rejected = { at, text, audit: checked };
          conv = [...conv, { role: "user", content: revisionRequest(checked) }];
          continue;
        }
        audit = { ...checked, revised: Boolean(rejected) };
        log("check", checked.checked ? `Checked ${checked.checked} figure${checked.checked === 1 ? "" : "s"} against the data` : "Checked the answer: it quotes no workspace figures", describeAudit(audit)?.text);
        // The rejected draft and the correction request are not kept as context for later questions.
        if (rejected) conv = [...conv.slice(0, rejected.at), ...conv.slice(rejected.at + 2)];
        break;
      }
      finish({ role: "assistant", text: text || "I could not produce an answer.", tools, proposals, ...(audit && text ? { audit } : {}) });
    } catch (e) {
      log("error", "Something went wrong", (e as Error).message);
      finish({ role: "assistant", text: `Something went wrong: ${(e as Error).message}`, error: true });
    } finally {
      setBusy(false);
      setLive(null);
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

  function clearConversation() {
    saveHistory({ version: 1, msgs: [], items: [], input: "", dataRevision: "" });
    setMsgs([]); setItems([]); setInput(""); setDataRevision(""); setLastBrief(undefined);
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
          <Button size="icon" variant="ghost" aria-label="Clear conversation" disabled={busy} onClick={clearConversation}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div ref={listRef} data-testid="analyst-transcript" className="analyst-transcript flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {msgs.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Every figure in an answer is checked against the data loaded in this app before you see it. Try:</p>
            {suggestions.map((s) => (
              <button key={s} onClick={() => ask(s)} className="block w-full rounded-md border border-border bg-card/60 px-3 py-2 text-left text-xs hover:border-primary/50">{s}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => {
          if (m.role === "notice") {
            return (
              <div key={i} data-testid="workspace-notice" className="rounded-md border border-dashed border-primary/40 bg-accent/30 px-3 py-2 text-[11px] text-muted-foreground">
                <div className="flex items-center gap-1.5 font-medium text-foreground/90"><ArrowLeftRight className="h-3 w-3 shrink-0 text-primary" /> {m.text}</div>
                {m.changes && m.changes.length > 0 && (
                  <details className="mt-1">
                    <summary className="cursor-pointer">Show what changed (before → now)</summary>
                    <ul className="mt-1 max-h-56 space-y-0.5 overflow-auto">
                      {m.changes.map((c) => <li key={c.key} className="break-words">{describeChange(c)}</li>)}
                      {m.hiddenChanges ? <li>…and {m.hiddenChanges} more</li> : null}
                    </ul>
                  </details>
                )}
              </div>
            );
          }
          const verdict = m.role === "assistant" && m.audit ? describeAudit(m.audit) : null;
          return (
            <div key={i} className={m.role === "user" ? "ml-8 rounded-lg bg-primary/15 px-3 py-2 text-sm" : "text-sm"}>
              {m.role === "assistant" && m.steps && m.steps.length > 0 && (
                <details data-testid="analyst-activity" className="group mb-2 rounded border border-border bg-card/50 px-2 py-1 text-[11px] text-muted-foreground">
                  <summary className="flex cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden"><ChevronRight className="h-3 w-3 shrink-0 transition-transform group-open:rotate-90" /> {summariseSteps(m.steps, m.elapsedMs)}</summary>
                  <ActivityLog steps={m.steps} />
                  {m.tools && m.tools.length > 0 && (
                    <details className="mt-2 border-t border-border pt-1.5">
                      <summary className="cursor-pointer">Raw results of {m.tools.length} step{m.tools.length === 1 ? "" : "s"}</summary>
                      <div className="mt-1 max-h-60 space-y-1 overflow-auto">
                        {m.tools.map((t, j) => (
                          <div key={j} className="num break-all"><span className="text-primary">{t.name}</span>({t.args}) → {t.result.slice(0, 400)}{t.result.length > 400 ? "…" : ""}</div>
                        ))}
                      </div>
                    </details>
                  )}
                </details>
              )}
              {m.role === "assistant" ? (
                <div className={`prose-analyst ${m.error ? "text-destructive" : ""}`}><ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[[rehypeKatex, { trust: false }]]}>{m.text}</ReactMarkdown></div>
              ) : m.text}
              {verdict && (
                <div data-testid="analyst-audit" className={`mt-2 flex items-start gap-1.5 text-[11px] ${verdict.ok ? "text-muted-foreground" : "text-destructive"}`}>
                  {verdict.ok ? <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-primary" /> : <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />}
                  <span className="min-w-0 break-words">{verdict.text}</span>
                </div>
              )}
              {m.proposals?.map((p) => (
                <div key={p.id} className="mt-2 rounded-md border border-primary/40 bg-accent/40 p-3 text-xs">
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-primary">Proposed task</div>
                  <div className="font-semibold">{p.task.title}</div>
                  <div className="mt-1 text-muted-foreground">{p.task.description}</div>
                  <div className="mt-1 text-muted-foreground">Owner: {p.task.owner ?? "—"} · Due: {p.task.due_date ?? "—"} · Priority: {p.task.priority}{p.task.campaign_id ? ` · ${p.task.campaign_id}` : ""}</div>
                  {p.task.due_date_adjusted ? <div className="mt-1 text-warning">Due date adjusted to a future date</div> : null}
                  {p.state === "pending" ? (
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" onClick={() => decide(i, p.id, true)}><Check className="h-3 w-3" /> Confirm</Button>
                      <Button size="sm" variant="ghost" onClick={() => decide(i, p.id, false)}><X className="h-3 w-3" /> Discard</Button>
                    </div>
                  ) : <div className="mt-2 font-semibold">{p.state === "created" ? "✓ Added to Tasks" : "Discarded"}</div>}
                </div>
              ))}
            </div>
          );
        })}
        {busy && live && (
          <details open={liveOpen} onToggle={(e) => setLiveOpen(e.currentTarget.open)} className="group rounded border border-border bg-card/50 px-2 py-1.5 text-[11px] text-muted-foreground">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden" title="Show each step so far">
              <Loader2 className="h-3 w-3 shrink-0 animate-spin text-primary" />
              <span role="status" className="min-w-0 flex-1 text-foreground/90">{live.doing}…</span>
              <Seconds since={live.startedAt} />
              <ChevronRight className="h-3 w-3 shrink-0 transition-transform group-open:rotate-90" />
            </summary>
            {live.steps.length > 0 ? <ActivityLog steps={live.steps} /> : <div className="mt-1.5">Steps appear here as they finish.</div>}
          </details>
        )}
      </div>
      <form className="flex gap-2 border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
        <Textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about performance, bottlenecks, plans…" className="min-h-[44px] resize-none text-sm"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(input); } }} />
        <Button type="submit" size="icon" disabled={!historyReady || busy || !input.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
      </form>
    </div>
  );
}

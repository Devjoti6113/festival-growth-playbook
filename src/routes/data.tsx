import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CircleCheck, Download, FileSpreadsheet, RotateCcw, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { buildDataset, parseWorkbook, type ParseIssue, type ParseResult } from "@/lib/data/parse";
import { SHEET_KEYS, SHEET_LABELS, type Dataset, type SheetKey } from "@/lib/data/types";
import { computeSnapshot, type Snapshot, type Thresholds } from "@/lib/metrics";
import { runPlan, type PlanSettings } from "@/lib/planner";
import { buildTemplateWorkbook } from "@/lib/data/template";
import { inr, int } from "@/lib/format";
import { PageHeader, Panel, Stat, Tag } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import originalWorkbook from "@/assets/Attendee_Dataset.xlsx.asset.json";

export const Route = createFileRoute("/data")({
  head: () => ({
    meta: [
      { title: "Data · CampusFest Growth Center" },
      { name: "description", content: "Validate and upload a changed Excel workbook, edit any sheet, inspect impacts and restore the original data. Changes stay in your browser." },
      { property: "og:title", content: "Data · CampusFest Growth Center" },
      { property: "og:description", content: "Validate and upload a changed Excel workbook, edit any sheet, inspect impacts and restore the original data. Changes stay in your browser." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DataPage,
});

const changedAt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

type UploadPreview = { name: string; result: ParseResult; summary: Summary | null };
type Summary = { attended: number; registered: number; spend: number; costPerAttendee: number | null; base: number; stretch: number; projected: boolean; rows: Record<string, number> };

/** Headline numbers for a dataset, computed defensively so a strange upload can never crash the preview. */
function summarise(d: Dataset, thresholds: Thresholds, plan: PlanSettings): Summary {
  const s: Snapshot = computeSnapshot(d, d.event.history_end, thresholds);
  const p = runPlan(s, plan);
  const rows = Object.fromEntries(SHEET_KEYS.map((k) => [SHEET_LABELS[k], Array.isArray(d[k]) ? (d[k] as unknown[]).length : 1]));
  return { attended: s.totals.attended, registered: s.totals.registered, spend: s.totals.spend, costPerAttendee: s.totalsRates.costPerAttendee, base: p.capacity.baseCapped, stretch: p.capacity.stretchCapped, projected: p.projected, rows };
}

function IssueList({ title, items, tone }: { title: string; items: ParseIssue[]; tone: "error" | "warn" }) {
  if (!items.length) return null;
  const Icon = tone === "error" ? XCircle : AlertTriangle;
  return (
    <div className={tone === "error" ? "mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-3" : "mt-3 rounded-md border border-warning/40 bg-warning/5 p-3"}>
      <div className={tone === "error" ? "flex items-center gap-2 text-xs font-medium text-destructive" : "flex items-center gap-2 text-xs font-medium text-warning"}><Icon className="h-4 w-4" />{title} ({items.length})</div>
      <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-auto pl-5 text-xs">{items.map((i, n) => <li key={n}><span className="font-medium">{i.sheet}{i.row ? ` row ${i.row}` : ""}{i.column ? ` · ${i.column}` : ""}</span>: {i.message}</li>)}</ul>
    </div>
  );
}

function Delta({ label, before, after, fmt }: { label: string; before: number | null; after: number | null; fmt: (n: number | null) => string }) {
  const diff = before !== null && after !== null ? after - before : null;
  const changed = diff !== null && Math.abs(diff) > 0.005;
  return (
    <tr className="border-t border-border">
      <td className="py-1.5 pr-3 text-muted-foreground">{label}</td>
      <td className="num py-1.5 pr-3 text-right">{fmt(before)}</td>
      <td className="num py-1.5 pr-3 text-right font-medium">{fmt(after)}</td>
      <td className={changed ? "num py-1.5 text-right text-primary" : "num py-1.5 text-right text-muted-foreground"}>{changed ? `${diff! > 0 ? "+" : "−"}${fmt(Math.abs(diff!))}` : "no change"}</td>
    </tr>
  );
}
const MAX_FILE_BYTES = 15 * 1024 * 1024;

function DataPage() {
  const { dataset, overridden, savedInBrowser, replaceAll, resetAll, saveSheet, thresholds, plan } = useData();
  const [upload, setUpload] = useState<UploadPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetKey>("daily");
  const [text, setText] = useState("");
  const [issues, setIssues] = useState<ParseIssue[]>([]);
  const [checked, setChecked] = useState<Dataset | null>(null);
  const current = useMemo(() => computeSnapshot(dataset, dataset.event.history_end, thresholds), [dataset, thresholds]);
  const currentSummary = useMemo(() => { try { return summarise(dataset, thresholds, plan); } catch { return null; } }, [dataset, thresholds, plan]);
  function downloadTemplate() {
    try {
      const blob = new Blob([buildTemplateWorkbook()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "CampusFest_blank_template.xlsx"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { toast.error(`Could not build the template: ${(e as Error).message}`); }
  }
  useEffect(() => { const value = dataset[sheet]; setText(JSON.stringify(value, null, 2)); setChecked(null); setIssues([]); }, [dataset, sheet]);

  async function readFile(file: File, input: HTMLInputElement) {
    if (file.size > MAX_FILE_BYTES) { setUpload(null); toast.error("File is over 15 MB; split it into smaller workbooks"); input.value = ""; return; }
    setBusy(true);
    try {
      if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) { setUpload({ name: file.name, result: { dataset: null, issues: [{ sheet: "Workbook", message: "Upload an Excel workbook (.xlsx, .xlsm or .xls). Download the blank template for the expected layout." }], warnings: [], counts: {} }, summary: null }); return; }
      const result = parseWorkbook(await file.arrayBuffer());
      let summary: Summary | null = null;
      if (result.dataset) {
        try { summary = summarise(result.dataset, thresholds, plan); }
        catch (e) { result.issues.push({ sheet: "Workbook", message: `The data loaded but could not be analysed: ${(e as Error).message}. Nothing was changed.` }); result.dataset = null; }
      }
      setUpload({ name: file.name, result, summary });
    } catch { setUpload({ name: file.name, result: { dataset: null, issues: [{ sheet: "Workbook", message: "This is not a readable Excel workbook" }], warnings: [], counts: {} }, summary: null }); }
    finally { setBusy(false); input.value = ""; }
  }
  async function confirmUpload() {
    if (!upload?.result.dataset) return;
    setBusy(true);
    try { await replaceAll(upload.result.dataset, `${upload.name}: validated ${Object.values(upload.result.counts).reduce((a, b) => a + b, 0)} rows`); toast.success("Workbook saved in this browser — every screen recalculated"); setUpload(null); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  function rawFor(d: Dataset) {
    return { event: [d.event as unknown as Record<string, unknown>], targets: d.targets, campaigns: d.campaigns, daily: d.daily, people: d.people, interactions: d.interactions, registrations: d.registrations, history: d.history, checkins: d.checkins };
  }
  function checkEdit() {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (sheet === "event" ? !parsed || Array.isArray(parsed) || typeof parsed !== "object" : !Array.isArray(parsed)) throw new Error(sheet === "event" ? "Event must be one JSON object" : "This sheet must be a JSON array of rows");
      const candidate = { ...dataset, [sheet]: parsed } as Dataset;
      const result = buildDataset(rawFor(candidate));
      setIssues(result.issues);
      setChecked(result.dataset);
      if (result.dataset) toast.success("Sheet is valid; review the impact and save");
      else toast.error("Fix the validation issues before saving");
    } catch (e) { setChecked(null); setIssues([{ sheet: SHEET_LABELS[sheet], message: (e as Error).message }]); }
  }
  async function saveEdit() {
    if (!checked) return;
    setBusy(true);
    try { await saveSheet(sheet, checked[sheet], `Edited ${SHEET_LABELS[sheet]} as JSON`); toast.success("Sheet saved — all metrics updated"); setChecked(null); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  async function reset() {
    if (!window.confirm("Remove every uploaded file and sheet edit saved in this browser, and restore the original 2025 workbook? Tasks and planner settings stay unchanged.")) return;
    setBusy(true);
    try { await resetAll(); toast.success("Original 2025 data restored"); setUpload(null); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  const after = upload?.summary;
  const checkedSnap = checked ? computeSnapshot(checked, checked.event.history_end, thresholds) : null;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="One dataset → every calculation" title="Data & audit controls"><Tag tone={overridden.length ? "primary" : "muted"}>{overridden.length ? `${overridden.length} sheet overrides` : "Original 2025 data"}</Tag></PageHeader>
      {!savedInBrowser && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">This browser is blocking site storage, so uploads, edits, settings and tasks will last only until this tab is closed. Use a normal (non-private) window to keep them.</p>}
      <div className="grid gap-4 @xl:grid-cols-3"><Stat label="Current verified attendees" value={int(current.totals.attended)} sub={`${int(current.walkIns)} walk-ins`} /><Stat label="Current registrations" value={int(current.totals.registered)} sub="Distinct external people" /><Stat label="Current net spend" value={inr(current.totals.spend)} sub="Includes negative vendor credits" /></div>

      <Panel title="How to test this app (for reviewers)" subtitle="Every screen and the AI analyst read the same workbook, so one change should flow everywhere.">
        <ol className="grid gap-2 text-sm @3xl:grid-cols-3">
          {[
            ["Download", "Download the original Excel (or the blank template below)."],
            ["Change", "Edit anything, e.g. one marketing_spend_inr value or a campaign's check-ins."],
            ["Preview", "Upload it here: see blocking errors, warnings and before → after numbers before anything is saved."],
            ["Save", "Replace the data; Overview, Campaigns, Diagnose, Planner and Strategy recalculate."],
            ["Ask", "Ask the analyst about the change, e.g. “what changed in spend and cost per attendee?”"],
            ["Reset", "Reset to the original 2025 data at the bottom of this page. Tasks and settings are kept."],
          ].map(([t, d], i) => <li key={t} className="rounded-md border border-border p-3"><div className="text-xs font-medium text-primary">{i + 1}. {t}</div><div className="mt-1 text-xs text-muted-foreground">{d}</div></li>)}
        </ol>
      </Panel>

      <Panel title="Upload a changed Excel workbook" subtitle="Nothing is replaced until you review the preview. Sheet and column names are matched ignoring case and spaces; dates may be Excel dates, YYYY-MM-DD or DD/MM/YYYY. Maximum 15 MB and 50,000 rows per sheet.">
        <div className="flex flex-wrap items-center gap-3">
          <Input type="file" accept=".xlsx,.xlsm,.xls" className="max-w-sm" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f, e.currentTarget); }} />
          <a href={originalWorkbook.url} download="Attendee_Dataset.xlsx"><Button variant="secondary" size="sm"><Download className="h-4 w-4" /> Download original Excel</Button></a>
          <Button variant="secondary" size="sm" onClick={downloadTemplate}><FileSpreadsheet className="h-4 w-4" /> Download blank template</Button>
        </div>
        {upload && <div className="mt-5 rounded-lg border border-border bg-muted/20 p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><Upload className="h-4 w-4 text-primary" />{upload.name}
            {upload.result.dataset ? <span className="inline-flex items-center gap-1 text-xs text-success"><CircleCheck className="h-4 w-4" /> Ready to save{upload.result.warnings.length ? ` · ${upload.result.warnings.length} warning(s)` : ""}</span> : <span className="inline-flex items-center gap-1 text-xs text-destructive"><XCircle className="h-4 w-4" /> Blocked — current data unchanged</span>}
          </div>
          <IssueList title="Blocking errors — fix these in the file and upload again" items={upload.result.issues} tone="error" />
          <IssueList title="Warnings — you can still save" items={upload.result.warnings} tone="warn" />
          {after && <div className="mt-4 grid gap-4 @4xl:grid-cols-2">
            <div className="table-scroll"><table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="pb-1.5">Headline</th><th className="pb-1.5 pr-3 text-right">Now</th><th className="pb-1.5 pr-3 text-right">After upload</th><th className="pb-1.5 text-right">Change</th></tr></thead><tbody>
              <Delta label="Unique attendees" before={currentSummary?.attended ?? null} after={after.attended} fmt={(n) => int(n)} />
              <Delta label="Registered people" before={currentSummary?.registered ?? null} after={after.registered} fmt={(n) => int(n)} />
              <Delta label="Net spend" before={currentSummary?.spend ?? null} after={after.spend} fmt={(n) => inr(n)} />
              <Delta label="Cost per attendee" before={currentSummary?.costPerAttendee ?? null} after={after.costPerAttendee} fmt={(n) => inr(n)} />
              <Delta label="Next-season base target" before={currentSummary?.base ?? null} after={after.base} fmt={(n) => int(n)} />
              <Delta label="Next-season stretch target" before={currentSummary?.stretch ?? null} after={after.stretch} fmt={(n) => int(n)} />
            </tbody></table>{after.projected && <p className="mt-2 text-[11px] text-info">No check-ins in this file: plan targets are projected from registrations × assumed show-up.</p>}</div>
            <div className="table-scroll"><table className="w-full text-xs"><thead><tr className="text-left text-muted-foreground"><th className="pb-1.5">Sheet</th><th className="pb-1.5 pr-3 text-right">Rows now</th><th className="pb-1.5 text-right">Rows after</th></tr></thead><tbody>
              {Object.entries(after.rows).map(([k, v]) => { const was = currentSummary?.rows[k] ?? null; return <tr key={k} className="border-t border-border"><td className="py-1.5">{k}</td><td className="num py-1.5 pr-3 text-right">{int(was)}</td><td className={was !== v ? "num py-1.5 text-right font-medium text-primary" : "num py-1.5 text-right"}>{int(v)}</td></tr>; })}
            </tbody></table></div>
          </div>}
          {after && <Button className="mt-4" onClick={confirmUpload} disabled={busy}>{busy ? "Saving…" : "Replace data with this workbook"}</Button>}
        </div>}
      </Panel>

      <Panel title="Edit any sheet" subtitle="For advanced audits, edit the selected sheet as JSON. Check validates the whole workbook and previews the metric impact before saving. Campaign and daily-row forms are also available on Campaign pages.">
        <div className="mb-3 max-w-sm"><Label>Worksheet</Label><Select value={sheet} onValueChange={(v) => setSheet(v as SheetKey)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{SHEET_KEYS.map((k) => <SelectItem key={k} value={k}>{SHEET_LABELS[k]}</SelectItem>)}</SelectContent></Select></div>
        <Textarea aria-label="Sheet JSON" value={text} onChange={(e) => { setText(e.target.value); setChecked(null); }} className="num min-h-[320px] resize-y text-xs" spellCheck={false} />
        <IssueList title="Fix before saving" items={issues} tone="error" />
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" onClick={checkEdit}>Check changes</Button><Button onClick={saveEdit} disabled={!checked || busy}>Save checked sheet</Button></div>
        {checkedSnap && <p className="mt-3 text-sm text-muted-foreground">Checked result: <span className="num text-foreground">{int(checkedSnap.totals.attended)}</span> attendees, <span className="num text-foreground">{int(checkedSnap.totals.registered)}</span> registrations, <span className="num text-foreground">{inr(checkedSnap.totals.spend)}</span> net spend.</p>}
      </Panel>

      <Panel title="Worksheet status" subtitle="Uploads and edits are saved in this browser only, so every visitor starts from the original 2025 data and nobody else can change yours. Reset removes only data changes, never tasks or planner settings.">
        <div className="table-scroll"><table className="w-full min-w-[600px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2">Sheet</th><th className="pb-2 pr-4 text-right">Rows</th><th className="pb-2 pr-4">Source</th><th className="pb-2 pr-4">Last changed</th><th className="pb-2">Change note</th></tr></thead><tbody>{SHEET_KEYS.map((k) => { const value = dataset[k]; const over = overridden.find((o) => o.sheet === k); return <tr key={k} className="border-t border-border"><td className="py-2">{SHEET_LABELS[k]}</td><td className="num pr-4 text-right">{Array.isArray(value) ? int(value.length) : 1}</td><td className="py-2 pr-4">{over ? <Tag tone="primary">{over.source}</Tag> : <Tag>Original</Tag>}</td><td className="whitespace-nowrap py-2 pr-4 text-xs text-muted-foreground">{over ? changedAt(over.updated_at) : "—"}</td><td className="py-2 text-xs text-muted-foreground">{over?.note || "—"}</td></tr>; })}</tbody></table></div>
        <Button className="mt-4" variant="destructive" size="sm" onClick={reset} disabled={busy}><RotateCcw className="h-4 w-4" /> Reset to original 2025 data</Button>
      </Panel>
    </div>
  );
}

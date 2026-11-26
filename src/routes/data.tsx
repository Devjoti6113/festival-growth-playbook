import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Download, RotateCcw, Upload } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { buildDataset, parseWorkbook, type ParseIssue, type ParseResult } from "@/lib/data/parse";
import { SHEET_KEYS, SHEET_LABELS, type Dataset, type SheetKey } from "@/lib/data/types";
import { computeSnapshot, type Snapshot } from "@/lib/metrics";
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

type UploadPreview = { name: string; result: ParseResult; snapshot: Snapshot | null };
const MAX_FILE_BYTES = 15 * 1024 * 1024;

function DataPage() {
  const { dataset, overridden, savedInBrowser, replaceAll, resetAll, saveSheet, thresholds } = useData();
  const [upload, setUpload] = useState<UploadPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetKey>("daily");
  const [text, setText] = useState("");
  const [issues, setIssues] = useState<ParseIssue[]>([]);
  const [checked, setChecked] = useState<Dataset | null>(null);
  const current = useMemo(() => computeSnapshot(dataset, dataset.event.history_end, thresholds), [dataset, thresholds]);
  useEffect(() => { const value = dataset[sheet]; setText(JSON.stringify(value, null, 2)); setChecked(null); setIssues([]); }, [dataset, sheet]);

  async function readFile(file: File, input: HTMLInputElement) {
    if (file.size > MAX_FILE_BYTES) { setUpload(null); toast.error("File is over 15 MB; split it into smaller workbooks"); input.value = ""; return; }
    setBusy(true);
    try {
      const result = parseWorkbook(await file.arrayBuffer());
      setUpload({ name: file.name, result, snapshot: result.dataset ? computeSnapshot(result.dataset, result.dataset.event.history_end, thresholds) : null });
    } catch { setUpload({ name: file.name, result: { dataset: null, issues: [{ sheet: "Workbook", message: "This is not a readable Excel workbook" }], counts: {} }, snapshot: null }); }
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
  const uploadSnap = upload?.snapshot;
  const checkedSnap = checked ? computeSnapshot(checked, checked.event.history_end, thresholds) : null;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="One dataset → every calculation" title="Data & audit controls"><Tag tone={overridden.length ? "primary" : "muted"}>{overridden.length ? `${overridden.length} sheet overrides` : "Original 2025 data"}</Tag></PageHeader>
      {!savedInBrowser && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">This browser is blocking site storage, so uploads, edits, settings and tasks will last only until this tab is closed. Use a normal (non-private) window to keep them.</p>}
      <div className="grid gap-4 @xl:grid-cols-3"><Stat label="Current verified attendees" value={int(current.totals.attended)} sub={`${int(current.walkIns)} walk-ins`} /><Stat label="Current registrations" value={int(current.totals.registered)} sub="Distinct external people" /><Stat label="Current net spend" value={inr(current.totals.spend)} sub="Includes negative vendor credits" /></div>

      <Panel title="Upload a changed Excel workbook" subtitle="Nothing is replaced until validation and review. Use the original nine worksheet names and columns; aliases from the field guide are accepted. Maximum 15 MB and 50,000 rows per sheet.">
        <div className="flex flex-wrap items-center gap-3"><Input type="file" accept=".xlsx,.xls" className="max-w-sm" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f, e.currentTarget); }} /><a href={originalWorkbook.url} download="Attendee_Dataset.xlsx"><Button variant="secondary" size="sm"><Download className="h-4 w-4" /> Download original Excel</Button></a></div>
        {upload && <div className="mt-5 rounded-lg border border-border bg-muted/20 p-4"><div className="flex items-center gap-2 text-sm font-medium"><Upload className="h-4 w-4 text-primary" />{upload.name}<Tag>{upload.result.dataset ? "Valid" : "Blocked"}</Tag></div>{upload.result.issues.length > 0 && <ul className="mt-3 max-h-48 list-disc space-y-1 overflow-auto pl-5 text-xs text-destructive">{upload.result.issues.map((i, n) => <li key={n}>{i.sheet}{i.row ? ` row ${i.row}` : ""}: {i.message}</li>)}</ul>}{Object.keys(upload.result.counts).length > 0 && <div className="mt-3 grid grid-cols-2 gap-2 text-xs @xl:grid-cols-3 @4xl:grid-cols-5">{Object.entries(upload.result.counts).map(([k, v]) => <div key={k} className="rounded border border-border p-2"><span className="text-muted-foreground">{k}</span><div className="num text-lg">{int(v)}</div></div>)}</div>}{uploadSnap && <><div className="mt-4 grid gap-3 @3xl:grid-cols-3"><Stat label="Attendees after upload" value={int(uploadSnap.totals.attended)} sub={`Currently ${int(current.totals.attended)}`} /><Stat label="Registrations after upload" value={int(uploadSnap.totals.registered)} sub={`Currently ${int(current.totals.registered)}`} /><Stat label="Spend after upload" value={inr(uploadSnap.totals.spend)} sub={`Currently ${inr(current.totals.spend)}`} /></div><Button className="mt-4" onClick={confirmUpload} disabled={busy}>{busy ? "Saving…" : "Replace data with this workbook"}</Button></>}</div>}
      </Panel>

      <Panel title="Edit any sheet" subtitle="For advanced audits, edit the selected sheet as JSON. Check validates the whole workbook and previews the metric impact before saving. Campaign and daily-row forms are also available on Campaign pages.">
        <div className="mb-3 max-w-sm"><Label>Worksheet</Label><Select value={sheet} onValueChange={(v) => setSheet(v as SheetKey)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{SHEET_KEYS.map((k) => <SelectItem key={k} value={k}>{SHEET_LABELS[k]}</SelectItem>)}</SelectContent></Select></div>
        <Textarea aria-label="Sheet JSON" value={text} onChange={(e) => { setText(e.target.value); setChecked(null); }} className="num min-h-[320px] resize-y text-xs" spellCheck={false} />
        {issues.length > 0 && <ul className="mt-3 max-h-40 list-disc space-y-1 overflow-auto pl-5 text-xs text-destructive">{issues.map((i, n) => <li key={n}>{i.sheet}{i.row ? ` row ${i.row}` : ""}: {i.message}</li>)}</ul>}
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

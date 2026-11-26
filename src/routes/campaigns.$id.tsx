import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { bottlenecks, weeklySeries } from "@/lib/metrics";
import type { Daily } from "@/lib/data/types";
import { inr, int, pct, fmtDate } from "@/lib/format";
import { FlagBadge, PageHeader, Panel, Stat } from "@/components/app/bits";
import { CampaignEditor } from "@/components/app/CampaignEditor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/campaigns/$id")({
  head: ({ params }) => ({
    meta: [
      { title: `Campaign ${params.id} · CampusFest Growth Center` },
      { name: "description", content: "Campaign funnel, weekly trend, daily marketing records and linked tasks." },
      { property: "og:title", content: `Campaign ${params.id} · CampusFest Growth Center` },
      { property: "og:description", content: "Campaign funnel, weekly trend, daily marketing records and linked tasks." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CampaignDetail,
});

const tooltipStyle = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 };
const FIELDS: { k: keyof Daily; label: string }[] = [
  { k: "impressions", label: "Impressions" }, { k: "clicks", label: "Clicks" }, { k: "reported_reach", label: "Reported reach" },
  { k: "landing_page_sessions", label: "Landing sessions" }, { k: "registration_starts", label: "Registration starts" }, { k: "marketing_spend_inr", label: "Spend (₹, net)" },
];

function CampaignDetail() {
  const { id } = Route.useParams();
  const { snapshot: s, dataset, asOf, tasks, saveSheet } = useData();
  const c = s.campaigns.find((x) => x.campaign_id === id);
  const meta = dataset.campaigns.find((x) => x.campaign_id === id);
  const weeks = useMemo(() => weeklySeries(dataset, asOf, id), [dataset, asOf, id]);
  const bn = useMemo(() => bottlenecks(s).find((b) => b.campaign_id === id), [s, id]);
  const days = useMemo(() => dataset.daily.filter((d) => d.campaign_id === id).sort((a, b) => b.activity_date.localeCompare(a.activity_date)), [dataset, id]);
  const [edit, setEdit] = useState<Daily | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [showAll, setShowAll] = useState(false);

  if (!c || !meta) return <div className="py-20 text-center text-muted-foreground">Campaign {id} not found. <Link to="/campaigns" className="text-primary">Back to campaigns</Link></div>;

  async function saveDay() {
    if (!edit) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(edit.activity_date)) return toast.error("Pick a date");
    const rows = isNew ? [...dataset.daily, edit] : dataset.daily.map((d) => (d.activity_id === edit.activity_id ? edit : d));
    try {
      await saveSheet("daily", rows, `${isNew ? "Added" : "Edited"} ${edit.activity_id}: spend ₹${edit.marketing_spend_inr}, sessions ${edit.landing_page_sessions}`);
      toast.success("Daily record saved — all analytics updated");
      setEdit(null);
    } catch (e) { toast.error((e as Error).message); }
  }
  async function removeDay(d: Daily) {
    try { await saveSheet("daily", dataset.daily.filter((x) => x.activity_id !== d.activity_id), `Deleted ${d.activity_id}`); toast.success("Record deleted"); }
    catch (e) { toast.error((e as Error).message); }
  }
  const linked = tasks.filter((t) => t.campaign_id === id);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`${c.campaign_id} · ${c.channel} · owner ${c.owner_name}`} title={c.campaign_name}>
        <FlagBadge flag={c.flag} />
        <CampaignEditor campaign={meta} trigger={<Button size="sm" variant="secondary"><Pencil className="h-4 w-4" /> Edit campaign</Button>} />
      </PageHeader>
      <p className="-mt-3 text-sm text-muted-foreground">{meta.objective} · Planned {fmtDate(meta.planned_start_at)} – {fmtDate(meta.planned_end_at)} · {c.flagReason}</p>

      <div className="grid gap-4 @md:grid-cols-2 @2xl:grid-cols-3 @6xl:grid-cols-5">
        <Stat label="Spend" value={inr(c.funnel.spend)} sub={`${pct(c.shareOfSpend, 0)} of all spend`} />
        <Stat label="Registered" value={int(c.funnel.registered)} sub={`${inr(c.rates.costPerRegistration)} each`} />
        <Stat label="Attended" value={int(c.funnel.attended)} sub={`${pct(c.shareOfAttendees, 0)} of attendees`} />
        <Stat label="Cost per attendee" value={inr(c.rates.costPerAttendee)} sub={`Blended ${inr(s.totalsRates.costPerAttendee)}`} tone={c.rates.costPerAttendee !== null && s.totalsRates.costPerAttendee !== null ? (c.rates.costPerAttendee <= s.totalsRates.costPerAttendee ? "good" : "bad") : undefined} />
        <Stat label="Weakest stage" value={<span className="text-base">{bn?.stage ?? "—"}</span>} sub={bn?.gapPct != null ? `${pct(bn.value)} vs ${pct(bn.blended)} blended (${(bn.gapPct * 100).toFixed(0)}%)` : ""} />
      </div>

      <Panel title="Weekly trend" subtitle="Bars: spend. Lines: new registrations and new identified people (first registration / first seen).">
        <div className="h-64">
          <ResponsiveContainer>
            <ComposedChart data={weeks}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="week" tickFormatter={(w: string) => w.slice(5)} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
              <YAxis yAxisId="l" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
              <YAxis yAxisId="r" orientation="right" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar yAxisId="r" dataKey="spend" name="Spend ₹" fill="var(--chart-4)" opacity={0.6} radius={[4, 4, 0, 0]} />
              <Line yAxisId="l" dataKey="registrations" name="Registrations" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
              <Line yAxisId="l" dataKey="identified" name="Identified" stroke="var(--chart-3)" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <div className="grid gap-6 @5xl:grid-cols-3">
        <Panel title="Daily marketing records" subtitle="Edit or add a day; every chart, flag and the analyst recalculate. Duplicate IDs count once." className="@5xl:col-span-2"
          action={<Button size="sm" onClick={() => { setIsNew(true); setEdit({ activity_id: `AD-${id}-${Date.now().toString(36)}`, campaign_id: id, activity_date: asOf, impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0, registration_starts: 0, marketing_spend_inr: 0, platform: "manual entry" }); }}><Plus className="h-4 w-4" /> Add day</Button>}>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card"><tr className="text-left text-xs uppercase tracking-wider text-muted-foreground"><th className="pb-2">Date</th><th className="pb-2 text-right">Impr.</th><th className="pb-2 text-right">Clicks</th><th className="pb-2 text-right">Sessions</th><th className="pb-2 text-right">Reg. starts</th><th className="pb-2 text-right">Spend</th><th /></tr></thead>
              <tbody>
                {(showAll ? days : days.slice(0, 30)).map((d) => (
                  <tr key={d.activity_id + d.activity_date} className="border-t border-border">
                    <td className="py-1.5">{d.activity_date}{d.activity_date > asOf && <span className="ml-1 text-[10px] text-muted-foreground">(after as-of)</span>}</td>
                    <td className="num text-right">{int(d.impressions)}</td><td className="num text-right">{int(d.clicks)}</td><td className="num text-right">{int(d.landing_page_sessions)}</td>
                    <td className="num text-right">{int(d.registration_starts)}</td><td className={`num text-right ${d.marketing_spend_inr < 0 ? "text-success" : ""}`}>{inr(d.marketing_spend_inr)}</td>
                    <td className="whitespace-nowrap text-right">
                      <Button size="icon" variant="ghost" aria-label="Edit day" onClick={() => { setIsNew(false); setEdit(d); }}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Delete day" onClick={() => removeDay(d)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {days.length > 30 && !showAll && <Button variant="link" size="sm" onClick={() => setShowAll(true)}>Show all {days.length} days</Button>}
          </div>
        </Panel>
        <Panel title="Linked tasks" action={<Link to="/tasks" className="text-xs text-primary hover:underline">All tasks →</Link>}>
          {linked.length === 0 ? <p className="text-sm text-muted-foreground">No tasks yet for this campaign.</p> : (
            <ul className="space-y-2 text-sm">{linked.map((t) => <li key={t.id} className="rounded border border-border p-2"><div className="font-medium">{t.title}</div><div className="text-xs text-muted-foreground">{t.owner ?? "—"} · due {fmtDate(t.due_date)} · {t.status.replace("_", " ")}</div></li>)}</ul>
          )}
        </Panel>
      </div>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{isNew ? "Add daily record" : `Edit ${edit?.activity_id}`}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2"><Label>Date</Label><Input type="date" value={edit.activity_date} onChange={(e) => setEdit({ ...edit, activity_date: e.target.value })} /></div>
              {FIELDS.map((f) => (
                <div key={f.k}><Label>{f.label}</Label><Input type="number" value={edit[f.k] as number} onChange={(e) => setEdit({ ...edit, [f.k]: Number(e.target.value) })} /></div>
              ))}
            </div>
          )}
          <DialogFooter><Button onClick={saveDay}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

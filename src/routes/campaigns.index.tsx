import { createFileRoute, Link } from "@tanstack/react-router";
import { downloadCsv } from "@/lib/csv";
import { useState } from "react";
import { Download, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { inr, int, pct } from "@/lib/format";
import type { CampaignMetrics, Thresholds } from "@/lib/metrics";
import { FlagBadge, PageHeader, Panel, Tag } from "@/components/app/bits";
import { CampaignEditor } from "@/components/app/CampaignEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/campaigns/")({
  head: () => ({
    meta: [
      { title: "Campaigns · CampusFest Growth Center" },
      { name: "description", content: "Campaign-level funnel KPIs, cost per attendee and scale, change or stop decisions." },
      { property: "og:title", content: "Campaigns · CampusFest Growth Center" },
      { property: "og:description", content: "Campaign-level funnel KPIs, cost per attendee and scale, change or stop decisions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Campaigns,
});

type SortKey = "cpa" | "attended" | "spend" | "showUp" | "cpr";
const sorters: Record<SortKey, (c: CampaignMetrics) => number> = {
  cpa: (c) => c.rates.costPerAttendee ?? 1e12,
  cpr: (c) => c.rates.costPerRegistration ?? 1e12,
  attended: (c) => -c.funnel.attended,
  spend: (c) => -c.funnel.spend,
  showUp: (c) => -(c.rates.showUp ?? 0),
};

function Campaigns() {
  const { snapshot: s, dataset, thresholds, saveSettings } = useData();
  const [sort, setSort] = useState<SortKey>("cpa");
  const [th, setTh] = useState<Thresholds>(thresholds);
  const rows = [...s.campaigns].sort((a, b) => sorters[sort](a) - sorters[sort](b));
  const H = ({ k, children }: { k: SortKey; children: React.ReactNode }) => (
    <th className="cursor-pointer px-2 pb-2 text-right hover:text-primary" onClick={() => setSort(k)}>{children}{sort === k ? " ↓" : ""}</th>
  );
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Measure & decide" title="Campaigns">
        <Button size="sm" variant="secondary" onClick={() => downloadCsv(`campaigns_as_of_${s.asOf}.csv`, [
          ["campaign_id", "campaign", "channel", "spend_inr", "identified", "registered", "attended", "show_up", "cost_per_registration_inr", "cost_per_attendee_inr", "decision", "reason"],
          ...rows.map((c) => [c.campaign_id, c.campaign_name, c.channel, c.funnel.spend, c.funnel.identified, c.funnel.registered, c.funnel.attended, c.rates.showUp === null ? null : Number(c.rates.showUp.toFixed(4)), c.rates.costPerRegistration === null ? null : Math.round(c.rates.costPerRegistration * 100) / 100, c.rates.costPerAttendee === null ? null : Math.round(c.rates.costPerAttendee * 100) / 100, c.flag, c.flagReason]),
        ])}><Download className="h-4 w-4" /> CSV</Button>
        <CampaignEditor trigger={<Button size="sm"><Plus className="h-4 w-4" /> New campaign</Button>} />
      </PageHeader>

      <Panel title="Performance by campaign" subtitle="Attribution: registration campaign, else first-touch. Show-up = attendees with a registration ÷ registered. Click a header to sort.">
        <div className="table-scroll pin-first">
          <table className="w-full min-w-[1160px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="pb-2">Campaign</th><th className="px-2 pb-2">Owner</th>
                <H k="spend">Spend</H><th className="px-2 pb-2 text-right">CTR</th><th className="px-2 pb-2 text-right">Identified</th><th className="px-2 pb-2 text-right">Registered</th>
                <th className="px-2 pb-2 text-right">Confirmed</th><H k="attended">Attended</H><H k="showUp">Show-up</H><H k="cpr">₹/reg.</H><H k="cpa">₹/attendee</H><th className="px-2 pb-2">Decision</th><th />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const meta = dataset.campaigns.find((m) => m.campaign_id === c.campaign_id)!;
                return (
                  <tr key={c.campaign_id} className="border-t border-border align-top">
                    <td className="min-w-[150px] py-2.5 pr-3"><Link to="/campaigns/$id" params={{ id: c.campaign_id }} className="font-medium hover:text-primary">{c.campaign_name}</Link>
                      <div className="text-[11px] text-muted-foreground">{c.campaign_id} · {c.channel} {c.status !== "active" && <Tag>{c.status}</Tag>}</div></td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-muted-foreground">{c.owner_name}</td>
                    <td className="num px-2 py-2.5 text-right">{inr(c.funnel.spend)}{meta.planned_budget_inr ? <div className="text-[11px] text-muted-foreground">of {inr(meta.planned_budget_inr)}</div> : null}</td>
                    <td className="num px-2 py-2.5 text-right">{pct(c.rates.ctr)}</td>
                    <td className="num px-2 py-2.5 text-right">{int(c.funnel.identified)}</td>
                    <td className="num px-2 py-2.5 text-right">{int(c.funnel.registered)}</td>
                    <td className="num px-2 py-2.5 text-right">{int(c.funnel.confirmed)}</td>
                    <td className="num px-2 py-2.5 text-right">{int(c.funnel.attended)}</td>
                    <td className="num px-2 py-2.5 text-right">{pct(c.rates.showUp, 0)}</td>
                    <td className="num px-2 py-2.5 text-right">{inr(c.rates.costPerRegistration)}</td>
                    <td className="num px-2 py-2.5 text-right font-medium">{inr(c.rates.costPerAttendee)}</td>
                    <td className="min-w-[240px] max-w-[300px] px-2 py-2.5"><FlagBadge flag={c.flag} /><div className="mt-1 text-[11px] text-muted-foreground">{c.flagReason}</div></td>
                    <td className="py-2.5"><CampaignEditor campaign={meta} trigger={<Button size="icon" variant="ghost" aria-label={`Edit ${c.campaign_name}`}><Pencil className="h-4 w-4" /></Button>} /></td>
                  </tr>
                );
              })}
              <tr className="border-t-2 border-border font-medium">
                <td className="py-2.5 pr-3">All campaigns + walk-ins</td><td />
                <td className="num px-2 text-right">{inr(s.totals.spend)}</td><td className="num px-2 text-right">{pct(s.totalsRates.ctr)}</td>
                <td className="num px-2 text-right">{int(s.totals.identified)}</td><td className="num px-2 text-right">{int(s.totals.registered)}</td>
                <td className="num px-2 text-right">{int(s.totals.confirmed)}</td><td className="num px-2 text-right">{int(s.totals.attended)}</td>
                <td className="num px-2 text-right">{pct(s.totalsRates.showUp, 0)}</td><td className="num px-2 text-right">{inr(s.totalsRates.costPerRegistration)}</td>
                <td className="num px-2 text-right">{inr(s.totalsRates.costPerAttendee)}</td><td colSpan={2} className="px-2 text-[11px] text-muted-foreground">{int(s.walkIns)} walk-ins unattributed</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Decision thresholds" subtitle="These rules set every Scale / Change / Stop flag in the app and the analyst. Change them and the flags update everywhere.">
        <div className="grid items-end gap-4 @md:grid-cols-2 @4xl:grid-cols-4">
          <div><Label>Scale if ₹/attendee ≤</Label><Input type="number" value={th.scaleMaxCpa} onChange={(e) => setTh({ ...th, scaleMaxCpa: Number(e.target.value) })} /></div>
          <div><Label>…and show-up ≥ (%)</Label><Input type="number" value={Math.round(th.scaleMinShowUp * 100)} onChange={(e) => setTh({ ...th, scaleMinShowUp: Number(e.target.value) / 100 })} /></div>
          <div><Label>Stop if ₹/attendee ≥</Label><Input type="number" value={th.stopMinCpa} onChange={(e) => setTh({ ...th, stopMinCpa: Number(e.target.value) })} /></div>
          <div><Label>…or show-up ≤ (%)</Label><Input type="number" value={Math.round(th.stopMaxShowUp * 100)} onChange={(e) => setTh({ ...th, stopMaxShowUp: Number(e.target.value) / 100 })} /></div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={async () => { try { await saveSettings({ thresholds: th }); toast.success("Thresholds saved"); } catch (e) { toast.error((e as Error).message); } }}>Save thresholds</Button>
          <span className="text-xs text-muted-foreground">Blended cost per attendee right now: {inr(s.totalsRates.costPerAttendee)}. Everything in between is “Change”.</span>
        </div>
      </Panel>
    </div>
  );
}

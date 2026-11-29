import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useData } from "@/lib/store";
import { bottlenecks, weeklySeries } from "@/lib/metrics";
import { fmtDate, inr, int, pct } from "@/lib/format";
import { FlagBadge, PageHeader, Panel, Stat, Tag } from "@/components/app/bits";

export const Route = createFileRoute("/diagnose")({
  head: () => ({
    meta: [
      { title: "Diagnose · CampusFest Growth Center" },
      { name: "description", content: "Find campaign bottlenecks, cancellation and no-show patterns, and data-quality exclusions." },
      { property: "og:title", content: "Diagnose · CampusFest Growth Center" },
      { property: "og:description", content: "Find campaign bottlenecks, cancellation and no-show patterns, and data-quality exclusions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Diagnose,
});

function Diagnose() {
  const { snapshot: s, dataset, asOf } = useData();
  const weak = useMemo(() => bottlenecks(s).sort((a, b) => (a.gapPct ?? 0) - (b.gapPct ?? 0)), [s]);
  const weeks = useMemo(() => weeklySeries(dataset, asOf).slice(-8), [dataset, asOf]);
  const noShows = Math.max(0, s.totals.registered - s.attendedRegistered);
  const q = s.quality;
  const excludedPeople = Object.values(q.nonExternalPeople).reduce((a, b) => a + b, 0);
  const quality = [
    ["Duplicate daily rows removed", q.duplicateDailyRows],
    ["Duplicate history rows removed", q.duplicateHistoryRows],
    ["Duplicate check-ins removed", q.duplicateCheckins],
    ["Internal / staff / test people excluded", excludedPeople],
    ["Denied / pending check-ins", q.checkinsDenied + q.checkinsPending],
    ["Unverified check-ins", q.checkinsUnverified],
    ["Repeat admissions beyond first per person", q.repeatAdmissions],
    ["Admitted check-ins outside event days", q.checkinsOutsideEvent],
    ["Check-ins with unknown / missing person", q.checkinsWithoutPerson],
    ["Negative spend rows (vendor credits)", q.negativeSpendRows],
  ] as const;
  const unknownSpendNote = q.unknownCampaignIds.length
    ? `Unknown campaign ${q.unknownCampaignIds.slice(0, 5).join(", ")} — ${inr(q.unknownCampaignSpend)} spend is counted in totals but under no campaign. Add it to the Campaigns sheet or correct the campaign_id.`
    : null;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`Evidence through ${fmtDate(asOf)}`} title="Diagnose performance">
        <Tag tone="info">Distinct people, not event counts</Tag>
      </PageHeader>

      <div className="grid gap-4 @md:grid-cols-2 @5xl:grid-cols-4">
        <Stat label="Registered no-shows" value={int(noShows)} sub={`${pct(s.totalsRates.showUp === null ? null : 1 - s.totalsRates.showUp)} of registered people`} tone="bad" />
        <Stat label="Cancelled" value={int(s.totals.cancelled)} sub={`${pct(s.totals.registered ? s.totals.cancelled / s.totals.registered : null)} of registered people`} />
        <Stat label="Opt-outs" value={int(s.totals.optOuts)} sub={`${pct(s.totals.identified ? s.totals.optOuts / s.totals.identified : null)} of identified people`} />
        <Stat label="Walk-ins" value={int(s.walkIns)} sub="Verified attendees without a registration" />
      </div>

      <Panel title="Campaign bottlenecks" subtitle="Weakest conversion is the stage furthest below the all-campaign rate. No-show = registered minus attended-with-registration.">
        <div className="table-scroll pin-first">
          <table className="w-full min-w-[1080px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-muted-foreground"><th className="pb-2">Campaign</th><th className="px-2 pb-2">Weakest stage</th><th className="px-2 pb-2 text-right">Campaign</th><th className="px-2 pb-2 text-right">Blended</th><th className="px-2 pb-2 text-right">Gap</th><th className="px-2 pb-2 text-right">No-shows</th><th className="px-2 pb-2 text-right">Cancelled</th><th className="px-2 pb-2 text-right">Opt-outs</th><th className="px-2 pb-2 text-right">CPA</th><th className="pb-2">Decision</th></tr></thead>
            <tbody>
              {s.campaigns.map((c) => {
                const b = weak.find((x) => x.campaign_id === c.campaign_id);
                const ns = Math.max(0, c.funnel.registered - c.attendedRegistered);
                return <tr key={c.campaign_id} className="border-t border-border">
                  <td className="whitespace-nowrap py-2.5 pr-3"><Link to="/campaigns/$id" params={{ id: c.campaign_id }} className="font-medium hover:text-primary">{c.campaign_name}</Link></td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-muted-foreground">{b?.stage ?? "—"}</td>
                  <td className="num px-2 py-2.5 text-right">{pct(b?.value)}</td>
                  <td className="num px-2 py-2.5 text-right">{pct(b?.blended)}</td>
                  <td className={`num px-2 py-2.5 text-right ${(b?.gapPct ?? 0) < 0 ? "text-destructive" : "text-success"}`}>{b?.gapPct === null || b?.gapPct === undefined ? "—" : pct(b.gapPct, 0)}</td>
                  <td className="num px-2 py-2.5 text-right">{int(ns)}</td>
                  <td className="px-2 py-2.5"><div className="grid grid-cols-[minmax(0,1fr)_3.5rem] items-baseline gap-1"><span className="num text-right">{int(c.funnel.cancelled)}</span><span className="num text-right text-xs text-muted-foreground">({pct(c.funnel.registered ? c.funnel.cancelled / c.funnel.registered : null, 0)})</span></div></td>
                  <td className="num px-2 py-2.5 text-right">{int(c.funnel.optOuts)}</td>
                  <td className="num px-2 py-2.5 text-right">{inr(c.rates.costPerAttendee)}</td>
                  <td className="py-2.5"><FlagBadge flag={c.flag} /></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-6 @6xl:grid-cols-2">
        <Panel title="Data-quality ledger" subtitle="These records are cleaned or excluded before any KPI, plan or analyst answer is calculated.">
          <div className="grid gap-2 @xl:grid-cols-2">
            {quality.map(([label, value]) => <div key={label} className="flex items-center justify-between gap-3 rounded border border-border bg-muted/30 px-3 py-2 text-xs"><span className="text-muted-foreground">{label}</span><span className="num text-base">{int(value)}</span></div>)}
            {unknownSpendNote && <p role="alert" className="rounded border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">{unknownSpendNote}</p>}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Vendor credits total {inr(q.negativeSpendTotal)} and remain in net spend. Verified admissions on non-event days and non-external people never enter the attendee count.</p>
        </Panel>
        <Panel title="What changed recently" subtitle="Latest eight active weeks; registrations are first registrations of distinct external people.">
          <div className="table-scroll"><table className="w-full min-w-[380px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2">Week</th><th className="pb-2 text-right">New identified</th><th className="pb-2 text-right">New registered</th><th className="pb-2 text-right">Spend</th></tr></thead><tbody>{weeks.map((w) => <tr key={w.week} className="border-t border-border"><td className="py-2">{fmtDate(w.week)}</td><td className="num text-right">{int(w.identified)}</td><td className="num text-right">{int(w.registrations)}</td><td className="num text-right">{inr(w.spend)}</td></tr>)}</tbody></table></div>
        </Panel>
      </div>
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { computeSnapshot } from "@/lib/metrics";
import { buildStrategy, type StrategyBet } from "@/lib/strategy";
import { inr, int } from "@/lib/format";
import { PageHeader, Panel, Stat, Tag } from "@/components/app/bits";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/strategy")({
  head: () => ({
    meta: [
      { title: "Strategy · CampusFest Growth Center" },
      { name: "description", content: "Five ranked attendee-growth bets with contribution, budget, experiments and scale/change/stop rules." },
      { property: "og:title", content: "Strategy · CampusFest Growth Center" },
      { property: "og:description", content: "Five ranked attendee-growth bets with contribution, budget, experiments and scale/change/stop rules." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Strategy,
});

function Strategy() {
  const { dataset, thresholds, plan, createTask } = useData();
  const s = useMemo(() => computeSnapshot(dataset, dataset.event.history_end, thresholds), [dataset, thresholds]);
  const model = useMemo(() => buildStrategy(s, plan, thresholds), [s, plan, thresholds]);
  async function track(bet: StrategyBet) {
    try { await createTask({ title: `Test: ${bet.name}`, description: `${bet.test}\n\nKPIs: ${bet.kpis}\nScale: ${bet.scale}\nChange: ${bet.change}\nStop: ${bet.stop}`, owner: null, due_date: null, campaign_id: null, status: "todo", priority: "high", source: "manual" }); toast.success("Test added to Tasks"); }
    catch (e) { toast.error((e as Error).message); }
  }
  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`Challenge A · Bengaluru · ${inr(plan.budget)} planning budget`} title="Attendee growth strategy"><Tag tone="primary">Five explicit bets</Tag></PageHeader>
      <div className="grid gap-4 @xl:grid-cols-3"><Stat label="Base case" value={int(model.plan.capacity.baseCapped)} sub="Reallocated campaigns + observed walk-ins" /><Stat label="Stretch case" value={int(model.plan.capacity.stretchCapped)} sub="Four ideas + reallocated core campaigns" /><Stat label="Current constraint" value={<span className="capitalize">{model.plan.capacity.binding}</span>} sub={`${int(model.plan.capacity.perDay)} seats/day`} /></div>

      <Panel title="Why Bengaluru; who we can reach" subtitle="City choice is qualitative research; potential size below means observed 2025 reachable people, not an invented city-market estimate.">
        <p className="mb-4 text-sm text-muted-foreground">Bengaluru combines a large higher-education network, a technology/startup ecosystem and expanding metro connectivity. That supports club partnerships, peer referrals and creator/community distribution. No supplied field measures the total Bengaluru student market, so we do not claim one.</p>
        <div className="table-scroll pin-first"><table className="w-full min-w-[700px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2">Priority audience / route</th><th className="pb-2">Observed segment definition</th><th className="pb-2 text-right">Identified pool</th><th className="pb-2 text-right">Attendees</th><th className="pb-2 text-right">CPA</th></tr></thead><tbody>{[...s.campaigns].sort((a, b) => (a.rates.costPerAttendee ?? 1e9) - (b.rates.costPerAttendee ?? 1e9)).map((c) => <tr key={c.campaign_id} className="border-t border-border"><td className="whitespace-nowrap py-2 pr-3 font-medium">{c.campaign_name}</td><td className="max-w-md py-2 text-xs text-muted-foreground">{dataset.campaigns.find((x) => x.campaign_id === c.campaign_id)?.target_audience}</td><td className="num text-right">{int(c.funnel.identified)}</td><td className="num text-right">{int(c.funnel.attended)}</td><td className="num text-right">{inr(c.rates.costPerAttendee)}</td></tr>)}</tbody></table></div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs"><a className="text-primary hover:underline" href="https://bangaloreuniversity.karnataka.gov.in/27/overview/en" target="_blank" rel="noreferrer">Bangalore University overview</a><a className="text-primary hover:underline" href="https://investkarnataka.co.in/our-districts/bengaluru-urban/" target="_blank" rel="noreferrer">Invest Karnataka: Bengaluru Urban</a><a className="text-primary hover:underline" href="https://www.pmindia.gov.in/en/news_updates/cabinet-approves-two-corridors-of-bangalore-metro-rail-project-phase-3-project-for-44-65-km-with-31stations/" target="_blank" rel="noreferrer">PM India: Bengaluru Metro Phase 3</a></div>
      </Panel>

      <Panel title="Prioritization framework" subtitle="Priority = impact × confidence × speed ÷ cost; each is scored 1–5. Impact and cost scale from current model outputs. Confidence and speed are disclosed judgement assumptions, not data.">
        <div className="space-y-4">{model.bets.map((b, index) => <article key={b.key} className="rounded-lg border border-border bg-muted/20 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="mb-1 flex items-center gap-2"><span className="num text-primary">#{index + 1}</span><h3 className="font-display text-xl">{b.name}</h3><Tag>score {b.score}</Tag></div><p className="text-sm text-muted-foreground">{b.concept}</p></div><Button size="sm" variant="secondary" onClick={() => track(b)}><Plus className="h-4 w-4" /> Track test</Button></div><div className="mt-3 grid grid-cols-2 gap-3 @3xl:grid-cols-4"><div><div className="text-[10px] uppercase text-muted-foreground">Model contribution</div><div className="num text-lg text-primary">+{int(b.contribution)}</div></div><div><div className="text-[10px] uppercase text-muted-foreground">Budget</div><div className="num text-lg">{b.budget === 0 ? "₹0 incremental" : inr(b.budget)}</div></div><div><div className="text-[10px] uppercase text-muted-foreground">Resources / timing</div><div className="text-xs">{b.resources} · {b.timeline}</div></div><div><div className="text-[10px] uppercase text-muted-foreground">Scores</div><div className="num text-xs">I {b.impact} · C {b.confidence} · S {b.speed} · Cost {b.cost}</div></div></div><div className="mt-3 grid gap-3 text-xs @2xl:grid-cols-2"><p><span className="font-semibold text-foreground">Why / test:</span> <span className="text-muted-foreground">{b.why} {b.test}</span></p><p><span className="font-semibold text-foreground">KPIs / early signal:</span> <span className="text-muted-foreground">{b.kpis}; {b.leading}.</span></p><p><span className="font-semibold text-success">Scale:</span> <span className="text-muted-foreground">{b.scale}</span></p><p><span className="font-semibold text-warning">Change:</span> <span className="text-muted-foreground">{b.change}</span></p><p><span className="font-semibold text-destructive">Stop:</span> <span className="text-muted-foreground">{b.stop}</span></p><p><span className="font-semibold text-foreground">Risk / overlap:</span> <span className="text-muted-foreground">{b.risk}</span></p></div></article>)}</div>
      </Panel>

      <Panel title="What not to do"><ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground"><li>Do not scale Creator Partners while its observed CPA remains above the stop threshold; the reallocated planner gives STOP campaigns ₹0.</li><li>Do not buy registrations as the primary outcome: rewards and optimization use verified attendance.</li><li>Do not add each stretch idea to the base target independently. Shared audiences overlap, and idea budgets replace part of core campaign spend.</li><li>Do not call impressions, clicks, sessions or repeat scans unique people.</li></ul></Panel>
    </div>
  );
}

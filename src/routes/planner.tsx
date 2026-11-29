import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useData } from "@/lib/store";
import { computeSnapshot } from "@/lib/metrics";
import { capacitySweep, DEFAULT_PLAN, runPlan, type IdeaSettings, type PlanSettings } from "@/lib/planner";
import { inr, int, pct } from "@/lib/format";
import { PageHeader, Panel, Stat, Tag } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/planner")({
  head: () => ({
    meta: [
      { title: "2026 Planner · CampusFest Growth Center" },
      { name: "description", content: "Editable attendee targets, campaign reallocation, growth ideas and 3,000–5,000 capacity scenarios." },
      { property: "og:title", content: "2026 Planner · CampusFest Growth Center" },
      { property: "og:description", content: "Editable attendee targets, campaign reallocation, growth ideas and 3,000–5,000 capacity scenarios." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Planner,
});

function NumberField({ label, value, onChange, step = 1, min = 0 }: { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number }) {
  return <div><Label>{label}</Label><Input type="number" min={min} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /></div>;
}

function Planner() {
  const { dataset, thresholds, plan, saveSettings } = useData();
  const [draft, setDraft] = useState<PlanSettings>(plan);
  const [saving, setSaving] = useState(false);
  const s = useMemo(() => computeSnapshot(dataset, dataset.event.history_end, thresholds), [dataset, thresholds]);
  const result = useMemo(() => runPlan(s, draft), [s, draft]);
  const sweep = useMemo(() => capacitySweep(s, draft), [s, draft]);
  const baseYear = Number(dataset.event.history_end.slice(0, 4)) || 2025;
  const planYear = baseYear + 1;
  const workbookBudget = s.target?.marketing_budget_inr && s.target.marketing_budget_inr > 0 ? s.target.marketing_budget_inr : null;
  const set = <K extends keyof PlanSettings>(k: K, v: PlanSettings[K]) => setDraft((x) => ({ ...x, [k]: v }));
  const idea = <K extends keyof IdeaSettings>(k: K, v: IdeaSettings[K]) => setDraft((x) => ({ ...x, ideas: { ...x.ideas, [k]: v } }));
  async function save() {
    if (result.budget < 0 || draft.capacityPerDay < 1 || draft.elasticityBase <= 0 || draft.elasticityStretch <= 0) return toast.error("Budget, capacity and response values must be positive");
    setSaving(true);
    try { await saveSettings({ plan: draft }); toast.success("Planner settings saved"); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={`Model based on all data through ${dataset.event.history_end}`} title={`${planYear} attendee planner`}>
        <Tag tone="primary">Assumptions, not observed results</Tag>
        <Button size="sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save plan"}</Button>
      </PageHeader>

      {result.projected && <p role="status" className="rounded-lg border border-info/40 bg-info/10 px-4 py-3 text-sm">Projected from registrations × {Math.round(draft.showUpAssumption * 100)}% assumed show-up (no check-ins yet). Targets update automatically once verified check-ins are uploaded.</p>}
      <div className="grid gap-4 @md:grid-cols-2 @5xl:grid-cols-4">
        <Stat label="Same-mix counterfactual" value={int(result.sameMix.attendees)} sub={`${inr(result.sameMix.spend)} · current campaign mix`} />
        <Stat label="Base target" value={int(result.capacity.baseCapped)} sub={`${inr(result.base.spend)} · uncapped ${int(result.base.attendees)}`} />
        <Stat label="Stretch target" value={int(result.capacity.stretchCapped)} sub={`${inr(result.stretch.spend)} · uncapped ${int(result.stretch.attendees)}`} tone="good" />
        <Stat label="Limiting factor" value={<span className="capitalize">{result.capacity.binding}</span>} sub={`Venue allows ${int(result.capacity.uniqueLimit)} unique attendees`} />
      </div>

      <Panel title="Model controls" subtitle="Every control recalculates the targets, allocations, analyst answers and capacity table. Save to keep them after reload.">
        <div className="grid items-end gap-4 @md:grid-cols-2 @4xl:grid-cols-4">
          <div>
            <NumberField label={result.budgetSource === "workbook" ? "Total budget (₹) · from workbook" : "Total budget (₹)"} value={result.budget} step={5000} onChange={(n) => setDraft((x) => ({ ...x, budget: n, budgetMode: 1 }))} />
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>Workbook budget: {workbookBudget ? inr(workbookBudget) : "not set"}</span>
              {draft.budgetMode === 1 && workbookBudget ? <button type="button" className="text-primary hover:underline" onClick={() => setDraft((x) => ({ ...x, budgetMode: 0 }))}>Use workbook budget</button> : null}
            </div>
          </div>
          <NumberField label="Base response elasticity" value={draft.elasticityBase} step={0.1} min={0.1} onChange={(n) => set("elasticityBase", n)} />
          <NumberField label="Stretch response elasticity" value={draft.elasticityStretch} step={0.1} min={0.1} onChange={(n) => set("elasticityStretch", n)} />
          <NumberField label={`Maximum scale × ${baseYear} spend`} value={draft.maxScale} step={0.1} min={0.1} onChange={(n) => set("maxScale", n)} />
          <NumberField label="Minimum test allocation × spend" value={draft.minScale} step={0.1} onChange={(n) => set("minScale", n)} />
          <NumberField label="Pre-event show-up assumption (%)" value={Math.round(draft.showUpAssumption * 100)} onChange={(n) => set("showUpAssumption", n / 100)} />
          <div className="col-span-full"><Label>Venue capacity per day: <span className="num text-primary">{int(draft.capacityPerDay)}</span></Label><input aria-label="Venue capacity per day" className="mt-3 w-full accent-primary" type="range" min={3000} max={5000} step={100} value={Math.max(3000, Math.min(5000, draft.capacityPerDay))} onChange={(e) => set("capacityPerDay", Number(e.target.value))} /><div className="flex justify-between text-xs text-muted-foreground"><span>3,000</span><span>5,000</span></div></div>
        </div>
      </Panel>

      <div className="grid gap-6 @6xl:grid-cols-2">
        <Panel title="Base campaign allocation" subtitle="STOP campaigns get ₹0. Greedy allocation buys the highest modelled marginal attendee in ₹1,000 steps.">
          <div className="table-scroll"><table className="w-full min-w-[480px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2">Campaign</th><th className="pb-2 text-right">{baseYear} spend</th><th className="pb-2 text-right">{planYear} spend</th><th className="pb-2 text-right">Attendees</th><th className="pb-2 text-right">Marginal CPA</th></tr></thead><tbody>{[...result.base.campaigns].sort((a, b) => b.spend - a.spend).map((c) => <tr key={c.campaign_id} className="border-t border-border"><td className="py-2">{c.campaign_name}</td><td className="num text-right">{inr(c.spend2025)}</td><td className="num text-right font-medium">{inr(c.spend)}</td><td className="num text-right">{int(c.attendees)}</td><td className="num text-right">{inr(c.marginalCpa)}</td></tr>)}</tbody></table></div>
        </Panel>
        <Panel title="Four stretch ideas" subtitle="Idea outputs are standalone model contributions. The stretch total also includes reduced core-campaign spend, so do not add them again.">
          <div className="space-y-3">{result.stretch.ideas.map((i) => <div key={i.key} className="rounded border border-border p-3"><div className="flex justify-between gap-3"><span className="text-sm font-medium">{i.name}</span><span className="num text-primary">+{int(i.attendees)}</span></div><div className="mt-1 text-xs text-muted-foreground">{inr(i.budget)} · {inr(i.costPerAttendee)} / attendee</div><div className="mt-1 text-xs text-muted-foreground">{i.basis}</div></div>)}</div>
        </Panel>
      </div>

      <Panel title="Idea assumptions" subtitle="Budgets stay inside the total only when their sum does not exceed it. Percentage-point lift is not a percentage increase.">
        <div className="grid items-end gap-4 @md:grid-cols-2 @4xl:grid-cols-4">
          <NumberField label="Reminder budget (₹)" value={draft.ideas.remindersBudget} step={1000} onChange={(n) => idea("remindersBudget", n)} />
          <NumberField label="Show-up lift (percentage pts)" value={draft.ideas.showUpLiftPts} onChange={(n) => idea("showUpLiftPts", n)} />
          <NumberField label="Club-pass budget (₹)" value={draft.ideas.clubPassesBudget} step={1000} onChange={(n) => idea("clubPassesBudget", n)} />
          <NumberField label="Club CPA × partnership CPA" value={draft.ideas.clubCpaFactor} step={0.05} min={0.1} onChange={(n) => idea("clubCpaFactor", n)} />
          <NumberField label="Referral budget (₹)" value={draft.ideas.referralBudget} step={1000} onChange={(n) => idea("referralBudget", n)} />
          <NumberField label="Referral CPA × referral CPA" value={draft.ideas.referralCpaFactor} step={0.05} min={0.1} onChange={(n) => idea("referralCpaFactor", n)} />
          <NumberField label="Win-back budget (₹)" value={draft.ideas.winbackBudget} step={1000} onChange={(n) => idea("winbackBudget", n)} />
          <NumberField label="Win-back recovery (%)" value={Math.round(draft.ideas.winbackRecoveryRate * 100)} onChange={(n) => idea("winbackRecoveryRate", n / 100)} />
        </div>
      </Panel>

      <Panel title="Capacity sensitivity: 3,000–5,000 per day" subtitle="Unique limit = capacity/day ÷ observed peak-day share. Budget to fill searches in ₹10,000 steps up to ₹20,00,000; — means scale caps prevent a full venue.">
        <div className="table-scroll pin-first"><table className="w-full min-w-[850px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2">Capacity/day</th><th className="pb-2 text-right">Unique limit</th><th className="pb-2 text-right">Base</th><th className="pb-2 text-right">Stretch</th><th className="pb-2 text-right">Binding</th><th className="pb-2 text-right">Budget to fill</th><th className="pb-2 text-right">₹/attendee at fill</th><th className="pb-2 text-right">Max reachable</th></tr></thead><tbody>{sweep.map((r) => <tr key={r.perDay} data-current={r.perDay === draft.capacityPerDay ? "" : undefined} className={r.perDay === draft.capacityPerDay ? "border-t border-border bg-primary/5" : "border-t border-border"}><td className="num py-2">{int(r.perDay)}</td><td className="num text-right">{int(r.uniqueLimit)}</td><td className="num text-right">{int(r.base)}</td><td className="num text-right">{int(r.stretch)}</td><td className="text-right capitalize">{r.binding}</td><td className="num text-right">{inr(r.budgetToFill)}</td><td className="num text-right">{inr(r.costPerAttendeeAtFill)}</td><td className="num text-right">{int(r.maxReachable)}</td></tr>)}</tbody></table></div>
      </Panel>

      <Panel title="Calculation contract">
        <div className="space-y-2 text-xs text-muted-foreground"><p>Campaign attendees = {baseYear} attendees × ({planYear} spend ÷ {baseYear} spend)<sup>elasticity</sup>{result.projected ? " (attendees projected from registrations × assumed show-up)" : ""}. Walk-ins remain {int(result.walkIns)}. Peak-day share = {pct(s.peakDayShare)}.</p><p>Win-back = cancelled + waitlisted + undecided × recovery × observed show-up. Club and referral ideas use their named campaign CPA (or the closest matching campaign, shown in each idea) with the stated penalty. Capacity caps unique attendance, not daily visits.</p>{result.warnings.map((w) => <p key={w} className="text-warning">{w}</p>)}</div>
        <Button className="mt-4" variant="ghost" size="sm" onClick={() => setDraft({ ...DEFAULT_PLAN, ideas: { ...DEFAULT_PLAN.ideas } })}>Restore default assumptions</Button>
      </Panel>
    </div>
  );
}

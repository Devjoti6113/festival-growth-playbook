import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "@/lib/store";
import { weeklySeries } from "@/lib/metrics";
import { inr, int, pct, fmtDate } from "@/lib/format";
import { FlagBadge, PageHeader, Panel, Stat, Tag } from "@/components/app/bits";
import { buildAlerts, type Alert } from "@/lib/alerts";
import { askAnalyst, todayLocal } from "@/lib/dates";
import { AlertTriangle, Info, OctagonAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Overview · CampusFest Growth Center" },
      { name: "description", content: "Festival attendee funnel, goals versus actuals, budget pace and projected attendance." },
      { property: "og:title", content: "Overview · CampusFest Growth Center" },
      { property: "og:description", content: "Festival attendee funnel, goals versus actuals, budget pace and projected attendance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Overview,
});

const tooltipStyle = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 };

function Overview() {
  const { snapshot: s, dataset, asOf, plan, tasks, thresholds } = useData();
  const alerts = useMemo(() => { try { return buildAlerts(s, tasks, thresholds, todayLocal()); } catch { return [] as Alert[]; } }, [s, tasks, thresholds]);
  const weeks = useMemo(() => weeklySeries(dataset, asOf), [dataset, asOf]);
  const t = s.totals;
  const funnel = [
    { stage: "Landing sessions", value: t.sessions, note: "anonymous events" },
    { stage: "Registration starts", value: t.registrationStarts, note: "anonymous events" },
    { stage: "Identified people", value: t.identified, note: "distinct external" },
    { stage: "Registered", value: t.registered, note: "distinct external" },
    { stage: "Confirmed (latest)", value: t.confirmed, note: "latest status" },
    { stage: "Attended", value: t.attended, note: "admitted + verified" },
  ];
  const max = Math.max(...funnel.map((f) => f.value), 1);

  // Projection before the event: recent 14-day registration pace × days left, × show-up ASSUMPTION.
  const projection = useMemo(() => {
    if (s.eventStarted) return null;
    const evDay = dataset.event.event_starts_at.slice(0, 10);
    const daysLeft = Math.max(0, (Date.parse(`${evDay}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86400000);
    const from = new Date(Date.parse(`${asOf}T00:00:00Z`) - 13 * 86400000).toISOString().slice(0, 10);
    const ext = new Set(dataset.people.filter((p) => p.person_type === "external").map((p) => p.person_id));
    const seen = new Set<string>();
    let recent = 0;
    for (const r of [...dataset.registrations].sort((a, b) => a.registered_at.localeCompare(b.registered_at))) {
      if (!ext.has(r.person_id) || seen.has(r.person_id)) continue;
      seen.add(r.person_id);
      const d = r.registered_at.slice(0, 10);
      if (d >= from && d <= asOf) recent++;
    }
    const pace = recent / 14;
    const projRegs = t.registered + pace * daysLeft;
    return { pace, daysLeft, projRegs, projAtt: projRegs * plan.showUpAssumption };
  }, [s.eventStarted, dataset, asOf, t.registered, plan.showUpAssumption]);

  const g = s.goals;
  return (
    <div data-tour="overview" className="space-y-6">
      <PageHeader eyebrow={`${s.eventName} · as of ${fmtDate(asOf)}`} title="Attendee growth overview">
        <Tag tone="primary">{s.target?.target_version ?? "No target"}</Tag>
      </PageHeader>

      {alerts.length > 0 && <Panel title="What needs attention" subtitle="Generated from the current data, thresholds and tasks. Each alert links to the next step." className="@container">
        <ul className="space-y-2">
          {alerts.map((a) => {
            const Icon = a.level === "high" ? OctagonAlert : a.level === "medium" ? AlertTriangle : Info;
            return (
              <li key={a.id} className="flex flex-col gap-2 rounded-md border border-border p-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
                <div className="flex min-w-0 gap-2.5">
                  <Icon className={a.level === "high" ? "mt-0.5 h-4 w-4 shrink-0 text-destructive" : a.level === "medium" ? "mt-0.5 h-4 w-4 shrink-0 text-warning" : "mt-0.5 h-4 w-4 shrink-0 text-info"} />
                  <div className="min-w-0"><div className="text-sm font-medium">{a.title}</div><div className="text-xs text-muted-foreground">{a.detail}</div></div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {a.actions.map((x) => x.kind === "campaign" ? <Link key={x.label} to="/campaigns/$id" params={{ id: x.campaignId }}><Button size="sm" variant="secondary">{x.label}</Button></Link>
                    : x.kind === "tasks" ? <Link key={x.label} to="/tasks"><Button size="sm" variant="secondary">{x.label}</Button></Link>
                    : x.kind === "data" ? <Link key={x.label} to="/data"><Button size="sm" variant="secondary">{x.label}</Button></Link>
                    : <Button key={x.label} size="sm" variant="secondary" onClick={() => askAnalyst(x.question)}>{x.label}</Button>)}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>}

      <div className="overview-stats grid gap-4">
        <Stat label="Unique attendees" value={int(g.attended.actual)} sub={<>Goal {int(g.attended.goal)} · {pct(g.attended.pct, 0)} · incl. {int(s.walkIns)} walk-ins</>} tone={g.attended.pct !== null && g.attended.pct >= 1 ? "good" : undefined} progress={g.attended.pct} />
        <Stat label="Registered people" value={int(g.registered.actual)} sub={<>Goal {int(g.registered.goal)} · {pct(g.registered.pct, 0)}</>} progress={g.registered.pct} />
        <Stat label="Identified people" value={int(g.identified.actual)} sub={<>Goal {int(g.identified.goal)} · {pct(g.identified.pct, 0)}</>} progress={g.identified.pct} />
        <Stat label="Marketing spend" value={inr(g.budget.spent)} sub={<>Budget {inr(g.budget.budget)} · {pct(g.budget.pct, 0)} used</>} tone={g.budget.pct !== null && g.budget.pct > 1 ? "bad" : undefined} progress={g.budget.pct} />
      </div>

      <div className="overview-funnel grid gap-6">
        <Panel title="Funnel" subtitle="Top two rows are anonymous platform events, not people. Below are distinct external people." className="@container min-w-0">
          <div className="space-y-2.5">
            {funnel.map((f, i) => {
              const prev = funnel[i - 1];
              const conv = prev && i >= 3 ? f.value / Math.max(prev.value, 1) : null;
              return (
                <div key={f.stage} className="grid grid-cols-[minmax(90px,9rem)_minmax(32px,1fr)_4.5rem_3.25rem] items-center gap-3 text-sm">
                  <div className="text-muted-foreground">{f.stage}</div>
                  <div className="h-6 rounded bg-muted">
                    <div className={`h-6 rounded ${i < 2 ? "bg-info/60" : "bg-primary/80"}`} style={{ width: `${(f.value / max) * 100}%` }} />
                  </div>
                  <div className="num text-right">{int(f.value)}</div>
                  <div className="num text-right text-[11px] text-muted-foreground">{conv !== null ? pct(conv, 0) : ""}</div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-muted-foreground @md:grid-cols-4">
            <div>Cost / registration <div className="num text-base text-foreground">{inr(s.totalsRates.costPerRegistration)}</div></div>
            <div>Cost / attendee <div className="num text-base text-foreground">{inr(s.totalsRates.costPerAttendee)}</div></div>
            <div>Show-up (registered) <div className="num text-base text-foreground">{pct(s.totalsRates.showUp)}</div></div>
            <div>Cancelled · waitlisted <div className="num text-base text-foreground">{int(t.cancelled)} · {int(t.waitlisted)}</div></div>
          </div>
        </Panel>

        <Panel title={s.eventStarted ? "Event days" : "Projection to event"} className="min-w-0"
          subtitle={s.eventStarted ? "Distinct verified external visitors per day" : "Recent pace × days left; show-up rate is an assumption you can change in the Planner"}>
          {s.eventStarted ? (
            <div className="space-y-3">
              {s.dayVisitors.map((d) => (
                <div key={d.day} className="flex items-baseline justify-between border-b border-border pb-2"><span className="text-sm text-muted-foreground">{fmtDate(d.day)}</span><span className="num text-2xl">{int(d.visitors)}</span></div>
              ))}
              <div className="text-xs text-muted-foreground">Came both days: {pct(s.repeatVisitorShare, 0)} of attendees · Peak day held {pct(s.peakDayShare, 0)} of all unique attendees (used for venue capacity).</div>
            </div>
          ) : projection && (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Registrations / day (last 14 days)</span><span className="num">{projection.pace.toFixed(1)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Days to event</span><span className="num">{int(projection.daysLeft)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Projected registrations</span><span className="num">{int(projection.projRegs)}</span></div>
              <div className="flex justify-between border-t border-border pt-2"><span className="text-muted-foreground">Projected attendees <Tag>assumption {pct(plan.showUpAssumption, 0)} show-up</Tag></span><span className="num text-2xl text-primary">{int(projection.projAtt)}</span></div>
              <div className="text-xs text-muted-foreground">vs goal {int(g.attended.goal)} → gap {int((g.attended.goal ?? 0) - projection.projAtt)}</div>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Registrations vs goal" subtitle="Cumulative distinct registered people by week, against the registration goal in force on the selected date">
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={weeks}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
              <XAxis dataKey="week" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(w: string) => w.slice(5)} />
              <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} />
              {g.registered.goal && <ReferenceLine y={g.registered.goal} stroke="var(--primary)" strokeDasharray="4 4" label={{ value: "Registration goal", fill: "var(--primary)", fontSize: 11, position: "insideTopLeft" }} />}
              <Line type="monotone" dataKey="cumRegistrations" name="Registered" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="cumIdentified" name="Identified" stroke="var(--chart-3)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Campaigns at a glance" action={<Link to="/campaigns" className="text-xs text-primary hover:underline">Open campaigns →</Link>}>
        <div className="campaign-glance grid min-w-0 gap-6">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={s.campaigns.map((c) => ({ name: c.campaign_name, spend: (c.shareOfSpend ?? 0) * 100, attendees: (c.shareOfAttendees ?? 0) * 100 }))} layout="vertical" margin={{ left: 40 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis type="number" unit="%" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => `${v.toFixed(1)}%`} />
                <Bar dataKey="spend" name="Share of spend" fill="var(--chart-4)" radius={[0, 4, 4, 0]} />
                <Bar dataKey="attendees" name="Share of attendees" fill="var(--chart-3)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="table-scroll min-w-0"><table className="campaign-summary w-full min-w-[420px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-muted-foreground"><th className="pb-2">Campaign</th><th className="whitespace-nowrap px-2 pb-2 text-right">Cost/att.</th><th className="whitespace-nowrap px-2 pb-2 text-right">Attended</th><th className="whitespace-nowrap px-2 pb-2 text-right">Flag</th></tr></thead>
            <tbody>
              {[...s.campaigns].sort((a, b) => (a.rates.costPerAttendee ?? 1e9) - (b.rates.costPerAttendee ?? 1e9)).map((c) => (
                <tr key={c.campaign_id} className="border-t border-border">
                  <td className="min-w-[130px] py-3 pr-3"><Link to="/campaigns/$id" params={{ id: c.campaign_id }} className="hover:text-primary">{c.campaign_name}</Link></td>
                  <td className="num whitespace-nowrap px-2 py-3 text-right">{inr(c.rates.costPerAttendee)}</td>
                  <td className="num whitespace-nowrap px-2 py-3 text-right">{int(c.funnel.attended)}</td>
                  <td className="whitespace-nowrap pl-3 py-3 text-right"><FlagBadge flag={c.flag} /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      </Panel>
    </div>
  );
}

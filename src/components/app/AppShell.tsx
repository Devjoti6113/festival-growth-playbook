import { useEffect, useState, type ReactNode } from "react";

function useNarrow(px: number) {
  const [n, setN] = useState(false);
  useEffect(() => {
    const f = () => setN(window.innerWidth < px);
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [px]);
  return n;
}
import { Link } from "@tanstack/react-router";
import { BarChart3, Bot, ClipboardList, Database, Flame, Gauge, Lightbulb, Megaphone, Stethoscope, X } from "lucide-react";
import { useData } from "@/lib/store";
import { fmtDate } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Analyst } from "./Analyst";


const NAV = [
  { to: "/", label: "Overview", icon: Gauge },
  { to: "/campaigns", label: "Campaigns", icon: Megaphone },
  { to: "/diagnose", label: "Diagnose", icon: Stethoscope },
  { to: "/planner", label: "2026 Planner", icon: BarChart3 },
  { to: "/strategy", label: "Strategy", icon: Lightbulb },
  { to: "/tasks", label: "Tasks", icon: ClipboardList },
  { to: "/data", label: "Data", icon: Database },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { asOf, setAsOf, dataset, overridden, snapshot } = useData();
  const [open, setOpen] = useState(true);
  const mobile = useNarrow(1150);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <Flame className="h-5 w-5 text-primary" />
          <div>
            <div className="font-display text-lg font-semibold leading-none">Growth Center</div>
            <div className="mt-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">CampusFest · Bengaluru</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-3">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              activeProps={{ className: "bg-sidebar-accent text-primary" }}>
              <n.icon className="h-4 w-4" /> {n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-sidebar-border p-4 text-xs text-muted-foreground">
          <div>{dataset.event.event_name}</div>
          <div>{overridden.length ? `${overridden.length} part(s) changed from original` : "Original 2025 data"}</div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur md:px-8">
          <nav className="flex gap-1 overflow-x-auto md:hidden">
            {NAV.map((n) => (
              <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }} className="rounded px-2 py-1 text-xs text-muted-foreground" activeProps={{ className: "bg-muted text-primary" }}>{n.label}</Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="asof" className="text-muted-foreground">Data as of</label>
            <Input id="asof" type="date" className="h-8 w-40" value={asOf} min={dataset.event.history_start} max={dataset.event.history_end}
              onChange={(e) => e.target.value && setAsOf(e.target.value)} />
            <span className="hidden text-xs text-muted-foreground lg:inline">
              {snapshot.target ? `Targets: ${snapshot.target.target_version}` : "No targets"} · Event {fmtDate(dataset.event.event_starts_at)}
            </span>
          </div>
          <div className="ml-auto">
            <Button size="sm" variant={open ? "secondary" : "default"} onClick={() => setOpen((o) => !o)}>
              {open ? <X className="h-4 w-4" /> : <Bot className="h-4 w-4" />} {open ? "Hide analyst" : "Ask the analyst"}
            </Button>
          </div>
        </header>
        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
          {open && !mobile && (
            <aside className="sticky top-[57px] h-[calc(100vh-57px)] w-[400px] shrink-0 border-l border-border bg-sidebar">
              <Analyst />
            </aside>
          )}
        </div>
        {open && mobile && <div className="border-t border-border bg-sidebar"><div className="h-[80vh]"><Analyst /></div></div>}
      </div>
    </div>
  );
}

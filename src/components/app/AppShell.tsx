import { useCallback, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BarChart3, Bot, ClipboardList, Database, Flame, Gauge, Lightbulb, Megaphone, Stethoscope, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useData } from "@/lib/store";
import { fmtDate } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Analyst } from "./Analyst";
import { ResizeHandle, WelcomeTour, WorkspaceControls, useWorkspacePreferences } from "./WorkspaceControls";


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
  const { preferences, setPreferences } = useWorkspacePreferences();
  const [tourReplay, setTourReplay] = useState(0);
  const openAnalyst = useCallback(() => setOpen(true), []);
  const layoutStyle = { "--nav-width": `${preferences.collapsed ? 64 : preferences.sidebar}px`, "--analyst-width": `${preferences.analyst}px`, "--chat-height": `${preferences.chatHeight}px` } as CSSProperties;
  return (
    <div className="workspace-shell flex min-h-screen" style={layoutStyle}>
      <aside className="relative sticky top-0 hidden h-screen w-[var(--nav-width)] shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex min-w-0 items-center gap-2 px-5 py-5">
          <Flame className="h-5 w-5 shrink-0 text-primary" />
          <div className={preferences.collapsed ? "hidden" : "min-w-0"}>
            <div className="font-display text-lg font-semibold leading-none">Growth Center</div>
            <div className="mt-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">CampusFest · Bengaluru</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-3">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }} title={preferences.collapsed ? n.label : undefined} aria-label={n.label}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              activeProps={{ className: "bg-sidebar-accent text-primary" }}>
              <n.icon className="h-4 w-4 shrink-0" /> {!preferences.collapsed && <span className="min-w-0 truncate">{n.label}</span>}
            </Link>
          ))}
        </nav>
        <Button size="icon" variant="ghost" className="mx-auto mb-3" title={preferences.collapsed ? "Expand navigation" : "Collapse navigation"} aria-label={preferences.collapsed ? "Expand navigation" : "Collapse navigation"} onClick={() => setPreferences({ ...preferences, collapsed: !preferences.collapsed })}>{preferences.collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}</Button>
        <div className={preferences.collapsed ? "hidden" : "border-t border-sidebar-border p-4 text-xs text-muted-foreground"}>
          <div>{dataset.event.event_name}</div>
          <div>{overridden.length ? `${overridden.length} part(s) changed from original` : "Original 2025 data"}</div>
        </div>
        {!preferences.collapsed && <ResizeHandle label="Resize navigation" value={preferences.sidebar} min={192} max={320} onChange={(sidebar) => setPreferences({ ...preferences, sidebar })} className="absolute inset-y-0 -right-1 z-30" />}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="workspace-header sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border bg-background/90 px-4 py-3 backdrop-blur md:px-8">
          <nav className="col-span-2 flex min-w-0 gap-1 overflow-x-auto md:hidden">
            {NAV.map((n) => (
              <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }} className="shrink-0 whitespace-nowrap rounded px-2 py-1 text-xs text-muted-foreground" activeProps={{ className: "bg-muted text-primary" }}>{n.label}</Link>
            ))}
          </nav>
          <div data-tour="date" className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
            <label htmlFor="asof" className="text-muted-foreground">Data as of</label>
            <Input id="asof" type="date" className="h-8 w-36 shrink-0" value={asOf} min={dataset.event.history_start} max={dataset.event.history_end}
              onChange={(e) => e.target.value && setAsOf(e.target.value)} />
            <span className="hidden text-xs text-muted-foreground lg:inline">
              {snapshot.target ? `Targets: ${snapshot.target.target_version}` : "No targets"} · Event {fmtDate(dataset.event.event_starts_at)}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <WorkspaceControls preferences={preferences} onChange={setPreferences} onTour={() => setTourReplay((v) => v + 1)} />
            <Button aria-label={open ? "Hide analyst" : "Ask the analyst"} size="sm" variant={open ? "secondary" : "default"} onClick={() => setOpen((o) => !o)}>
              {open ? <X className="h-4 w-4" /> : <Bot className="h-4 w-4" />} <span className="hidden sm:inline">{open ? "Hide analyst" : "Ask the analyst"}</span>
            </Button>
          </div>
        </header>
        <div className="workspace-body flex min-h-0 flex-1 flex-col">
          <main data-tour="content" className="workspace-content min-w-0 flex-1 px-4 py-6 md:px-6">{children}</main>
          {open && (
            <aside data-tour="analyst" className="analyst-panel relative h-[var(--chat-height)] w-full min-w-0 shrink-0 border-t border-border bg-sidebar">
              <ResizeHandle label="Resize analyst" value={preferences.analyst} min={320} max={640} reverse onChange={(analyst) => setPreferences({ ...preferences, analyst })} className="analyst-resizer absolute inset-y-0 -left-1 z-30 hidden" />
              <Analyst />
            </aside>
          )}
        </div>
      </div>
      <WelcomeTour replay={tourReplay} onOpenAnalyst={openAnalyst} />
    </div>
  );
}

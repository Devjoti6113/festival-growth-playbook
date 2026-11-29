import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ASK_ANALYST_EVENT } from "@/lib/dates";
import { Link } from "@tanstack/react-router";
import { BarChart3, Bot, ClipboardList, Database, Flame, Gauge, Lightbulb, Megaphone, Stethoscope, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useData } from "@/lib/store";
import { fmtDate } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Analyst } from "./Analyst";
import { ThemeToggle } from "./ThemeToggle";
import { DEFAULT_PREFERENCES, LIMITS, ResizeHandle, WelcomeTour, WorkspaceControls, useWorkspacePreferences, type WorkspacePreferences } from "./WorkspaceControls";

const NAV = [
  { to: "/", label: "Overview", icon: Gauge },
  { to: "/campaigns", label: "Campaigns", icon: Megaphone },
  { to: "/diagnose", label: "Diagnose", icon: Stethoscope },
  { to: "/planner", label: "Planner", icon: BarChart3 },
  { to: "/strategy", label: "Strategy", icon: Lightbulb },
  { to: "/tasks", label: "Tasks", icon: ClipboardList },
  { to: "/data", label: "Data", icon: Database },
] as const;

/**
 * Frame: navigation | page | analyst, laid out by the CSS grid in styles.css (.workspace-shell).
 * The analyst is one always-mounted instance: a full-height right column from tablet-landscape
 * width upward and a block under the page only on narrower screens. Widths come from saved
 * preferences via CSS variables; the grid guarantees the page a minimum width, and on mid-size
 * screens the menu shrinks to its icon rail (CSS only) so the analyst can stay on the right.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { asOf, setAsOf, dataset, overridden, snapshot } = useData();
  const [open, setOpen] = useState(true);
  const { preferences, setPreferences } = useWorkspacePreferences();
  const [tourReplay, setTourReplay] = useState(0);
  const analystRef = useRef<HTMLElement>(null);
  const revealAnalyst = useRef(false);
  const openAnalyst = useCallback(() => setOpen(true), []);
  useEffect(() => {
    const onAsk = () => { revealAnalyst.current = true; setOpen(true); };
    window.addEventListener(ASK_ANALYST_EVENT, onAsk);
    return () => window.removeEventListener(ASK_ANALYST_EVENT, onAsk);
  }, []);
  const update = useCallback((patch: Partial<WorkspacePreferences>) => setPreferences((current) => ({ ...current, ...patch })), [setPreferences]);
  const collapsed = preferences.collapsed;

  // Only an explicit click on "Ask the analyst" may move the page; nothing scrolls on load.
  useEffect(() => {
    if (!open || !revealAnalyst.current) return;
    revealAnalyst.current = false;
    const panel = analystRef.current;
    if (panel && typeof panel.scrollIntoView === "function") panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);

  const layoutStyle = {
    "--nav-width": `${preferences.sidebar}px`,
    "--analyst-width": `${preferences.analyst}px`,
    "--chat-height": `${preferences.chatHeight}px`,
  } as CSSProperties;

  return (
    <div className="workspace-shell" data-analyst={open ? "open" : "closed"} data-nav={collapsed ? "collapsed" : "expanded"} style={layoutStyle}>
      <aside className="workspace-nav hidden min-w-0 flex-col border-r border-sidebar-border bg-sidebar md:flex" aria-label="Main navigation">
        <div className="flex min-w-0 items-center gap-2 px-5 py-5">
          <Flame className="h-5 w-5 shrink-0 text-primary" />
          <div className="nav-expanded-only min-w-0">
            <div className="truncate font-display text-lg font-semibold leading-none">Growth Center</div>
            <div className="mt-1 truncate text-[10px] uppercase tracking-[0.2em] text-muted-foreground">CampusFest · Bengaluru</div>
          </div>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }} title={n.label} aria-label={n.label}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              activeProps={{ className: "bg-sidebar-accent text-primary" }}>
              <n.icon className="h-4 w-4 shrink-0" /> <span className="nav-expanded-only min-w-0 truncate">{n.label}</span>
            </Link>
          ))}
        </nav>
        <Button size="icon" variant="ghost" className="nav-collapse-toggle mx-auto my-3 shrink-0" title={collapsed ? "Expand navigation" : "Collapse navigation"} aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} onClick={() => update({ collapsed: !collapsed })}>
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </Button>
        <div className="nav-expanded-only shrink-0 border-t border-sidebar-border p-4 text-xs text-muted-foreground">
          <div className="truncate">{dataset.event.event_name}</div>
          <div>{overridden.length ? `${overridden.length} part(s) changed from original` : "Original 2025 data"}</div>
        </div>
        {!collapsed && (
          <ResizeHandle label="Resize navigation" className="nav-resizer nav-expanded-only" value={preferences.sidebar} min={LIMITS.sidebar.min} max={LIMITS.sidebar.max}
            defaultValue={DEFAULT_PREFERENCES.sidebar} onChange={(sidebar) => update({ sidebar })} />
        )}
      </aside>

      <div className="workspace-main">
        <header className="workspace-header sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border bg-background/90 px-4 py-3 backdrop-blur md:px-6">
          <nav className="col-span-2 flex min-w-0 gap-1 overflow-x-auto md:hidden" aria-label="Pages">
            {NAV.map((n) => (
              <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }} className="shrink-0 whitespace-nowrap rounded px-2 py-1 text-xs text-muted-foreground" activeProps={{ className: "bg-muted text-primary" }}>{n.label}</Link>
            ))}
          </nav>
          <div data-tour="date" className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
            <label htmlFor="asof" className="whitespace-nowrap text-muted-foreground">Data as of</label>
            <Input id="asof" type="date" className="h-8 w-36 shrink-0" value={asOf} min={dataset.event.history_start} max={dataset.event.history_end}
              onChange={(e) => e.target.value && setAsOf(e.target.value)} />
            <span className="hidden min-w-0 truncate text-xs text-muted-foreground @[52rem]:inline">
              {snapshot.target ? `Targets: ${snapshot.target.target_version}` : "No targets"} · Event {fmtDate(dataset.event.event_starts_at)}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <ThemeToggle />
            <WorkspaceControls preferences={preferences} onChange={setPreferences} onTour={() => setTourReplay((v) => v + 1)} />
            <Button aria-label={open ? "Hide analyst" : "Ask the analyst"} aria-expanded={open} size="sm" variant={open ? "secondary" : "default"}
              onClick={() => { revealAnalyst.current = !open; setOpen(!open); }}>
              {open ? <X className="h-4 w-4" /> : <Bot className="h-4 w-4" />} <span className="hidden sm:inline">{open ? "Hide analyst" : "Ask the analyst"}</span>
            </Button>
          </div>
        </header>
        <main data-tour="content" className="workspace-content min-w-0 flex-1 px-4 py-6 md:px-6">{children}</main>
      </div>

      <aside ref={analystRef} data-tour="analyst" aria-label="Growth analyst" className="analyst-panel border-t border-border bg-sidebar">
        <ResizeHandle label="Resize analyst" className="analyst-resizer" reverse value={preferences.analyst} min={LIMITS.analyst.min} max={LIMITS.analyst.max}
          defaultValue={DEFAULT_PREFERENCES.analyst} measure={() => analystRef.current?.getBoundingClientRect().width}
          onChange={(analyst) => update({ analyst })} />
        <Analyst visible={open} />
      </aside>

      <WelcomeTour replay={tourReplay} onOpenAnalyst={openAnalyst} />
    </div>
  );
}

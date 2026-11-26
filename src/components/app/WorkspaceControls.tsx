import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, HelpCircle, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";

/** Allowed range for every adjustable size; the schema, sliders and drag handles all read from here. */
export const LIMITS = {
  sidebar: { min: 192, max: 320 },
  analyst: { min: 320, max: 640 },
  chatHeight: { min: 360, max: 900 },
  textSize: { min: 90, max: 120 },
} as const;
const preferencesSchema = z.object({
  sidebar: z.number().min(LIMITS.sidebar.min).max(LIMITS.sidebar.max),
  analyst: z.number().min(LIMITS.analyst.min).max(LIMITS.analyst.max),
  chatHeight: z.number().min(LIMITS.chatHeight.min).max(LIMITS.chatHeight.max),
  textSize: z.number().min(LIMITS.textSize.min).max(LIMITS.textSize.max),
  collapsed: z.boolean(),
});
export type WorkspacePreferences = z.infer<typeof preferencesSchema>;
export const DEFAULT_PREFERENCES: WorkspacePreferences = { sidebar: 224, analyst: 360, chatHeight: 560, textSize: 100, collapsed: false };
// v2: sizes saved under v1 were tuned for the old layout where the analyst sat below the page on laptops.
export const PREFERENCES_KEY = "campusfest.workspace.layout.v2";
export function parsePreferences(value: string | null): WorkspacePreferences {
  try { const parsed = preferencesSchema.safeParse(JSON.parse(value ?? "null")); return parsed.success ? parsed.data : DEFAULT_PREFERENCES; }
  catch { return DEFAULT_PREFERENCES; }
}
export function useWorkspacePreferences() {
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try { setPreferences(parsePreferences(localStorage.getItem(PREFERENCES_KEY))); } catch { /* Optional browser storage. */ }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    document.documentElement.style.fontSize = `${16 * preferences.textSize / 100}px`;
    try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences)); } catch { /* Layout still works without storage. */ }
  }, [preferences, ready]);
  return { preferences, setPreferences };
}

// `only` hides a control in the layout where it has no visible effect (see .layout-*-only in styles.css).
const CONTROLS = [
  { key: "sidebar", label: "Menu width", unit: "px", step: 8, only: "desktop", extra: "layout-menu-only" },
  { key: "analyst", label: "Analyst width", unit: "px", step: 8, only: "side", extra: "" },
  { key: "chatHeight", label: "Analyst height", unit: "px", step: 8, only: "stacked", extra: "" },
  { key: "textSize", label: "Text size", unit: "%", step: 5, only: null, extra: "" },
] as const;

export function WorkspaceControls({ preferences, onChange, onTour }: { preferences: WorkspacePreferences; onChange: (value: WorkspacePreferences) => void; onTour: () => void }) {
  return <>
    <Button size="icon" variant="ghost" title="Welcome tour" aria-label="Welcome tour" onClick={onTour}><HelpCircle className="h-4 w-4" /></Button>
    <Popover><PopoverTrigger asChild><Button size="icon" variant="ghost" title="Adjust layout" aria-label="Adjust layout"><SlidersHorizontal className="h-4 w-4" /></Button></PopoverTrigger>
      <PopoverContent align="end" className="w-72 max-w-[calc(100vw-24px)] space-y-5">
        <div>
          <h2 className="text-sm font-semibold">Workspace layout</h2>
          <p className="layout-desktop-only mt-1 text-xs leading-relaxed text-muted-foreground">You can also drag the divider lines beside the menu and the analyst. Double-click a divider to reset it.</p>
        </div>
        {CONTROLS.map(({ key, label, unit, step, only, extra }) => <div key={key} className={`space-y-3 ${only ? `layout-${only}-only` : ""} ${extra}`}>
          <div className="flex justify-between gap-2 text-xs"><span id={`layout-${key}`}>{label}</span><output className="num text-muted-foreground">{preferences[key]}{unit}</output></div>
          <Slider aria-labelledby={`layout-${key}`} min={LIMITS[key].min} max={LIMITS[key].max} step={step} value={[preferences[key]]} onValueChange={([value]) => { if (value !== undefined) onChange({ ...preferences, [key]: value }); }} />
        </div>)}
        <Button size="sm" variant="secondary" className="w-full" onClick={() => onChange(DEFAULT_PREFERENCES)}><RotateCcw className="h-3 w-3" />Reset layout</Button>
      </PopoverContent>
    </Popover>
  </>;
}

type ResizeHandleProps = {
  label: string; value: number; min: number; max: number;
  /** Size restored on double-click. */
  defaultValue?: number;
  /** True when dragging left should grow the panel (a panel docked on the right). */
  reverse?: boolean;
  /** Size actually on screen, when the layout may show less than the saved value; the drag starts from it. */
  measure?: () => number | undefined;
  onChange: (value: number) => void;
  className?: string;
};

/**
 * Draggable divider. Tracks the drag on the window rather than on the 14px strip, so it keeps
 * working when the pointer outruns the divider, crosses another panel or leaves the browser window.
 */
export function ResizeHandle({ label, value, min, max, defaultValue, reverse = false, measure, onChange, className }: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(onChange);
  latest.current = onChange;
  const stop = useRef<(() => void) | null>(null);
  const direction = reverse ? -1 : 1;
  const clamp = (n: number) => Math.round(Math.max(min, Math.min(max, n)));
  useEffect(() => () => stop.current?.(), []);

  function startDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    stop.current?.();
    const startX = e.clientX;
    const startValue = clamp(measure?.() ?? value);
    const move = (ev: PointerEvent) => latest.current(clamp(startValue + (ev.clientX - startX) * direction));
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", end);
      document.body.classList.remove("is-resizing");
      stop.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", end);
    document.body.classList.add("is-resizing");
    stop.current = end;
    setDragging(true);
  }

  return <div role="separator" aria-label={label} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} tabIndex={0}
    title="Drag to resize · double-click to reset" data-dragging={dragging ? "true" : undefined}
    className={`panel-resizer ${className ?? ""}`}
    onPointerDown={startDrag}
    onDoubleClick={() => { if (defaultValue !== undefined) onChange(clamp(defaultValue)); }}
    onKeyDown={(e) => {
      const next = e.key === "ArrowRight" ? value + 16 * direction : e.key === "ArrowLeft" ? value - 16 * direction : e.key === "Home" ? min : e.key === "End" ? max : null;
      if (next === null) return;
      e.preventDefault();
      onChange(clamp(next));
    }} />;
}

const TOUR_KEY = "campusfest.welcome.seen.v1";
const STEPS = [
  { title: "Welcome to Growth Center", text: "Start with the 2025 attendance, funnel and spend. Every page uses the same workbook and selected date.", to: "/", target: "overview" },
  { title: "Choose your snapshot", text: "Change Data as of to inspect progress before the event or the final result. Goals follow the selected date.", to: "/", target: "date" },
  { title: "Compare and diagnose", text: "Campaigns compares cost and attendance. Diagnose separates drop-offs, no-shows and data-quality exclusions.", to: "/campaigns", target: "content" },
  { title: "Build a 2026 scenario", text: "Adjust budget, venue capacity and assumptions in the Planner. Forecasts are scenarios, not guarantees.", to: "/planner", target: "content" },
  { title: "Turn decisions into work", text: "Strategy ranks the growth bets. Tasks keeps actions, owners and deadlines together.", to: "/tasks", target: "content" },
  { title: "Try your own data", text: "Upload a changed Excel workbook or edit a sheet. Preview the impact, then save. Your changes stay in this browser only, and Reset restores the original workbook.", to: "/data", target: "content" },
  { title: "Your analyst, your workspace", text: "Ask the analyst about the current data. Chat stays in this browser after refresh. Drag the divider lines, or use Adjust layout, to make room; the question-mark button replays this tour.", to: "/", target: "analyst" },
] as const;

export function WelcomeTour({ replay, onOpenAnalyst }: { replay: number; onOpenAnalyst: () => void }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState<number | null>(null);
  // The address the visitor opened, captured before the tour's own navigation can change it.
  const openedPath = useRef((typeof window === "undefined" ? "/" : window.location.pathname).replace(/\/+$/, "") || "/");
  const step = index === null ? undefined : STEPS[index];
  function finish() { setIndex(null); try { localStorage.setItem(TOUR_KEY, "true"); } catch { /* Tour remains skippable. */ } }
  // Auto-start only when the visitor opened the app itself; a page opened directly stays put.
  useEffect(() => { try { if (!localStorage.getItem(TOUR_KEY) && openedPath.current === "/") setIndex(0); } catch { /* Do not block access. */ } }, []);
  useEffect(() => { if (replay > 0) setIndex(0); }, [replay]);
  useEffect(() => {
    if (!step) return;
    void navigate({ to: step.to });
    if (step.target === "analyst") onOpenAnalyst();
    const timer = window.setTimeout(() => {
      const target = document.querySelector(`[data-tour="${step.target}"]`);
      target?.classList.add("tour-highlight");
      // Page steps start from the top of the page (scrolling the target itself would tuck its heading
      // under the sticky top bar); only the analyst step may move the page, and only as far as needed.
      if (step.target === "analyst") target?.scrollIntoView({ behavior: "instant", block: "nearest" });
      else window.scrollTo({ top: 0, behavior: "instant" });
    }, 200);
    return () => { clearTimeout(timer); document.querySelectorAll(".tour-highlight").forEach((el) => el.classList.remove("tour-highlight")); };
  }, [step, navigate, onOpenAnalyst]);
  useEffect(() => { if (!step) return; const escape = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); }; window.addEventListener("keydown", escape); return () => window.removeEventListener("keydown", escape); }, [step]);
  if (!step || index === null) return null;
  return <section role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-description" className="welcome-tour fixed bottom-4 left-4 z-40 w-[360px] max-w-[calc(100vw-32px)] rounded-lg border border-primary bg-popover p-5 text-popover-foreground shadow-lg">
    <div className="mb-3 flex items-center justify-between"><span className="text-xs font-medium text-primary">CAMPUSFEST · {index + 1} / {STEPS.length}</span><Button size="icon" variant="ghost" aria-label="Skip tour" onClick={finish}><X className="h-4 w-4" /></Button></div>
    <h2 id="tour-title" className="font-display text-xl font-semibold">{step.title}</h2>
    <p id="tour-description" className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
    <div className="mt-5 flex items-center justify-between gap-2"><Button size="sm" variant="ghost" onClick={finish}>Skip</Button><div className="flex gap-2"><Button size="icon" variant="secondary" disabled={index === 0} aria-label="Previous tour step" onClick={() => setIndex(index - 1)}><ArrowLeft className="h-4 w-4" /></Button><Button size="sm" onClick={() => index === STEPS.length - 1 ? finish() : setIndex(index + 1)}>{index === STEPS.length - 1 ? "Get started" : "Next"}<ArrowRight className="h-4 w-4" /></Button></div></div>
  </section>;
}
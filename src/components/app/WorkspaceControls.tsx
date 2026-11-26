import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, HelpCircle, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";

const preferencesSchema = z.object({
  sidebar: z.number().min(192).max(320),
  analyst: z.number().min(320).max(640),
  chatHeight: z.number().min(360).max(900),
  textSize: z.number().min(90).max(120),
  collapsed: z.boolean(),
});
export type WorkspacePreferences = z.infer<typeof preferencesSchema>;
export const DEFAULT_PREFERENCES: WorkspacePreferences = { sidebar: 224, analyst: 400, chatHeight: 560, textSize: 100, collapsed: false };
export const PREFERENCES_KEY = "campusfest.workspace.layout.v1";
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

export function WorkspaceControls({ preferences, onChange, onTour }: { preferences: WorkspacePreferences; onChange: (value: WorkspacePreferences) => void; onTour: () => void }) {
  const controls = [
    { key: "sidebar", label: "Navigation width", min: 192, max: 320, unit: "px" },
    { key: "analyst", label: "Analyst width", min: 320, max: 640, unit: "px" },
    { key: "chatHeight", label: "Stacked analyst height", min: 360, max: 900, unit: "px" },
    { key: "textSize", label: "Text size", min: 90, max: 120, unit: "%" },
  ] as const;
  return <>
    <Button size="icon" variant="ghost" title="Welcome tour" aria-label="Welcome tour" onClick={onTour}><HelpCircle className="h-4 w-4" /></Button>
    <Popover><PopoverTrigger asChild><Button size="icon" variant="ghost" title="Adjust layout" aria-label="Adjust layout"><SlidersHorizontal className="h-4 w-4" /></Button></PopoverTrigger>
      <PopoverContent align="end" className="w-72 max-w-[calc(100vw-24px)] space-y-5">
        <h2 className="text-sm font-semibold">Workspace layout</h2>
        {controls.map(({ key, label, min, max, unit }) => <div key={key} className="space-y-3">
          <div className="flex justify-between gap-2 text-xs"><span id={`layout-${key}`}>{label}</span><output className="num text-muted-foreground">{preferences[key]}{unit}</output></div>
          <Slider aria-labelledby={`layout-${key}`} min={min} max={max} step={key === "textSize" ? 5 : 8} value={[preferences[key]]} onValueChange={([value]) => { if (value !== undefined) onChange({ ...preferences, [key]: value }); }} />
        </div>)}
        <Button size="sm" variant="secondary" className="w-full" onClick={() => onChange(DEFAULT_PREFERENCES)}><RotateCcw className="h-3 w-3" />Reset layout</Button>
      </PopoverContent>
    </Popover>
  </>;
}

export function ResizeHandle({ label, value, min, max, reverse = false, onChange, className }: { label: string; value: number; min: number; max: number; reverse?: boolean; onChange: (value: number) => void; className?: string }) {
  const origin = useRef({ x: 0, value: 0 });
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return <div role="separator" aria-label={label} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} tabIndex={0}
    className={`panel-resizer ${className ?? ""}`}
    onPointerDown={(e) => { origin.current = { x: e.clientX, value }; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); }}
    onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) onChange(clamp(origin.current.value + (e.clientX - origin.current.x) * (reverse ? -1 : 1))); }}
    onPointerUp={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}
    onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); onChange(clamp(value + (e.key === "ArrowRight" ? 16 : -16) * (reverse ? -1 : 1))); } }} />;
}

const TOUR_KEY = "campusfest.welcome.seen.v1";
const STEPS = [
  { title: "Welcome to Growth Center", text: "Start with the 2025 attendance, funnel and spend. Every page uses the same workbook and selected date.", to: "/", target: "overview" },
  { title: "Choose your snapshot", text: "Change Data as of to inspect progress before the event or the final result. Goals follow the selected date.", to: "/", target: "date" },
  { title: "Compare and diagnose", text: "Campaigns compares cost and attendance. Diagnose separates drop-offs, no-shows and data-quality exclusions.", to: "/campaigns", target: "content" },
  { title: "Build a 2026 scenario", text: "Adjust budget, venue capacity and assumptions in the Planner. Forecasts are scenarios, not guarantees.", to: "/planner", target: "content" },
  { title: "Turn decisions into work", text: "Strategy ranks the growth bets. Tasks keeps actions, owners and deadlines together.", to: "/tasks", target: "content" },
  { title: "Try your own data", text: "Upload a changed Excel workbook or edit a sheet. Preview the impact, then save. Reset restores the original workbook.", to: "/data", target: "content" },
  { title: "Your analyst, your workspace", text: "Ask the analyst about the current data. Chat stays in this browser after refresh. Use Adjust layout or drag the dividers to make room; the question-mark button replays this tour.", to: "/", target: "analyst" },
] as const;

export function WelcomeTour({ replay, onOpenAnalyst }: { replay: number; onOpenAnalyst: () => void }) {
  const navigate = useNavigate();
  const [index, setIndex] = useState<number | null>(null);
  const step = index === null ? undefined : STEPS[index];
  function finish() { setIndex(null); try { localStorage.setItem(TOUR_KEY, "true"); } catch { /* Tour remains skippable. */ } }
  useEffect(() => { try { if (!localStorage.getItem(TOUR_KEY)) setIndex(0); } catch { /* Do not block access. */ } }, []);
  useEffect(() => { if (replay > 0) setIndex(0); }, [replay]);
  useEffect(() => {
    if (!step) return;
    void navigate({ to: step.to });
    if (step.target === "analyst") onOpenAnalyst();
    const timer = window.setTimeout(() => {
      const target = document.querySelector(`[data-tour="${step.target}"]`);
      target?.classList.add("tour-highlight");
      target?.scrollIntoView({ behavior: "instant", block: "start" });
    }, 200);
    return () => { clearTimeout(timer); document.querySelectorAll(".tour-highlight").forEach((el) => el.classList.remove("tour-highlight")); };
  }, [step, navigate, onOpenAnalyst]);
  useEffect(() => { if (!step) return; const escape = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); }; window.addEventListener("keydown", escape); return () => window.removeEventListener("keydown", escape); }, [step]);
  if (!step || index === null) return null;
  return <section role="dialog" aria-modal="false" aria-labelledby="tour-title" aria-describedby="tour-description" className="welcome-tour fixed bottom-4 right-4 z-40 w-[360px] max-w-[calc(100vw-32px)] rounded-lg border border-primary bg-popover p-5 text-popover-foreground shadow-lg">
    <div className="mb-3 flex items-center justify-between"><span className="text-xs font-medium text-primary">CAMPUSFEST · {index + 1} / {STEPS.length}</span><Button size="icon" variant="ghost" aria-label="Skip tour" onClick={finish}><X className="h-4 w-4" /></Button></div>
    <h2 id="tour-title" className="font-display text-xl font-semibold">{step.title}</h2>
    <p id="tour-description" className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
    <div className="mt-5 flex items-center justify-between gap-2"><Button size="sm" variant="ghost" onClick={finish}>Skip</Button><div className="flex gap-2"><Button size="icon" variant="secondary" disabled={index === 0} aria-label="Previous tour step" onClick={() => setIndex(index - 1)}><ArrowLeft className="h-4 w-4" /></Button><Button size="sm" onClick={() => index === STEPS.length - 1 ? finish() : setIndex(index + 1)}>{index === STEPS.length - 1 ? "Get started" : "Next"}<ArrowRight className="h-4 w-4" /></Button></div></div>
  </section>;
}
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Flag } from "@/lib/metrics";

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 grid min-w-0 gap-4 border-b border-border pb-5">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs uppercase tracking-[0.2em] text-primary">{eyebrow}</div>}
        <h1 className="font-display text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] @md:text-3xl @2xl:text-4xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Panel({ title, subtitle, children, className, action }: { title?: string; subtitle?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-border bg-card/80 p-5 backdrop-blur", className)}>
      {(title || action) && (
        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">{title}</h2>}
            {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone, progress }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "neutral"; progress?: number | null }) {
  return (
    <div className="stat-card h-full min-w-0 rounded-lg border border-border bg-card/80 p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("stat-value num mt-2 text-3xl font-medium", tone === "good" && "text-success", tone === "bad" && "text-destructive")}>{value}</div>
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
      {progress !== undefined && <div className="stat-progress"><Progress value={progress} /></div>}
    </div>
  );
}

export function Progress({ value }: { value: number | null }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full", (value ?? 0) >= 1 ? "bg-success" : "bg-primary")} style={{ width: `${v * 100}%` }} />
    </div>
  );
}

const FLAG_STYLE: Record<Flag, string> = {
  scale: "bg-success/15 text-success border-success/30",
  change: "bg-warning/15 text-warning border-warning/30",
  stop: "bg-destructive/15 text-destructive border-destructive/30",
  "too early": "bg-muted text-muted-foreground border-border",
};
export function FlagBadge({ flag }: { flag: Flag }) {
  return <span className={cn("inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider", FLAG_STYLE[flag])}>{flag}</span>;
}

export function Tag({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "primary" | "info" }) {
  return (
    <span className={cn("inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
      tone === "muted" && "bg-muted text-muted-foreground", tone === "primary" && "bg-primary/15 text-primary", tone === "info" && "bg-info/15 text-info")}>
      {children}
    </span>
  );
}

import type { ReactNode } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Info, RefreshCw } from "lucide-react";

import { cn, RISK_META, type RiskBand } from "../lib/format";

export function Card({
  children,
  className,
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-line bg-surface shadow-card",
        padded && "p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SectionHeading({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-3", className)}>
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight text-ink-950">{title}</h2>
        {subtitle && <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-ink-500">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "teal" | "amber" | "rose" | "emerald" | "slate" | "violet";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "border-line bg-panel text-ink-700",
    slate: "border-line bg-panel-strong text-ink-600",
    teal: "border-brand-100 bg-brand-50 text-brand-700",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    rose: "border-rose-200 bg-rose-50 text-rose-700",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
    violet: "border-violet-200 bg-violet-50 text-violet-700",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function RiskPill({ band, className }: { band: RiskBand; className?: string }) {
  const meta = RISK_META[band];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        meta.bg,
        meta.border,
        meta.text,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

export function DeltaChip({
  value,
  suffix = "",
  positiveIsGood = true,
  className,
}: {
  value: number | null | undefined;
  suffix?: string;
  positiveIsGood?: boolean;
  className?: string;
}) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return <span className={cn("text-[11px] text-ink-400", className)}>No prior period</span>;
  }
  const positive = value > 0;
  const negative = value < 0;
  const good = positive ? positiveIsGood : negative ? !positiveIsGood : true;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular",
        value === 0
          ? "bg-panel-strong text-ink-500"
          : good
            ? "bg-emerald-50 text-emerald-700"
            : "bg-rose-50 text-rose-700",
        className,
      )}
    >
      {positive ? (
        <ArrowUpRight className="h-3 w-3" />
      ) : negative ? (
        <ArrowDownRight className="h-3 w-3" />
      ) : null}
      {positive ? "+" : negative ? "−" : ""}
      {Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 1 })}
      {suffix}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  icon,
  delta,
  hint,
  accent = "teal",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  delta?: ReactNode;
  hint?: string;
  accent?: "teal" | "rose" | "amber" | "slate" | "emerald";
}) {
  const accentBg: Record<string, string> = {
    teal: "bg-brand-50 text-brand-700",
    rose: "bg-rose-50 text-rose-700",
    amber: "bg-amber-50 text-amber-700",
    slate: "bg-panel-strong text-ink-700",
    emerald: "bg-emerald-50 text-emerald-700",
  };
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-500" title={hint}>
          {label}
        </p>
        {icon && (
          <span className={cn("flex h-8 w-8 items-center justify-center rounded-xl", accentBg[accent])}>
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2 text-[26px] font-semibold leading-none tracking-tight text-ink-950 tabular">
        {value}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-ink-500">
        {delta}
        {sub && <span>{sub}</span>}
      </div>
    </Card>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} />;
}

export function LoadingCards({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4", className)}>
      {Array.from({ length: count }).map((_, index) => (
        <Card key={index} className="p-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-8 w-32" />
          <Skeleton className="mt-3 h-3 w-40" />
        </Card>
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  title = "Something went wrong",
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <Card className="border-rose-200 bg-rose-50/60 p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-rose-900">{title}</p>
          <p className="mt-1 break-words text-xs leading-relaxed text-rose-800">{message}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-surface px-3 py-1.5 text-xs font-medium text-rose-800 transition hover:bg-rose-50"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}

export function InfoNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl border border-brand-100 bg-brand-50/60 px-3 py-2 text-[11px] leading-relaxed text-brand-700",
        className,
      )}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  className?: string;
}) {
  return (
    <label className={cn("block min-w-0", className)}>
      {label && (
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
          {label}
        </span>
      )}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full appearance-none rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RangeField({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold text-ink-700">{label}</span>
        <span className="rounded-md bg-panel-strong px-1.5 py-0.5 text-[11px] font-semibold text-ink-900 tabular">
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-line-strong accent-brand-500"
      />
    </label>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
  className,
}: {
  tabs: Array<{ id: string; label: string; icon?: ReactNode }>;
  active: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "scroll-thin inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1 shadow-sm",
        className,
      )}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={cn(
            "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition",
            active === tab.id
              ? "bg-ink-950 text-white shadow-sm dark:bg-brand-500/20 dark:text-brand-700 dark:ring-1 dark:ring-brand-500/40"
              : "text-ink-500 hover:bg-panel hover:text-ink-900",
          )}
        >
          {tab.icon}
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function StatTile({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "neutral" | "rose" | "amber" | "emerald" | "teal";
}) {
  const toneClass: Record<string, string> = {
    neutral: "bg-panel/80 border-line",
    rose: "bg-rose-50/70 border-rose-100",
    amber: "bg-amber-50/70 border-amber-100",
    emerald: "bg-emerald-50/70 border-emerald-100",
    teal: "bg-brand-50/70 border-brand-100",
  };
  return (
    <div className={cn("rounded-xl border px-3.5 py-3", toneClass[tone])}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-500">{label}</p>
      <p className="mt-1 text-lg font-semibold leading-tight text-ink-950 tabular">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-ink-500">{sub}</p>}
    </div>
  );
}

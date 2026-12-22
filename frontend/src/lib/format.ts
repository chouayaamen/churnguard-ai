export type RiskBand = "low" | "medium" | "high";

export const RISK_META: Record<
  RiskBand,
  { label: string; text: string; bg: string; border: string; dot: string; chart: string }
> = {
  high: {
    label: "High risk",
    text: "text-risk-high",
    bg: "bg-risk-high-soft",
    border: "border-rose-200 dark:border-rose-900/60",
    dot: "bg-risk-high",
    chart: "var(--av-chart-4)",
  },
  medium: {
    label: "Medium risk",
    text: "text-risk-medium",
    bg: "bg-risk-medium-soft",
    border: "border-amber-200 dark:border-amber-900/60",
    dot: "bg-risk-medium",
    chart: "var(--av-chart-3)",
  },
  low: {
    label: "Low risk",
    text: "text-risk-low",
    bg: "bg-risk-low-soft",
    border: "border-emerald-200 dark:border-emerald-900/60",
    dot: "bg-risk-low",
    chart: "var(--av-chart-5)",
  },
};

export const BRAND = {
  ink: "var(--av-text-primary)",
  teal: "var(--av-chart-1)",
  tealLight: "var(--color-chart-teal-soft)",
  slate: "var(--av-chart-neutral)",
  amber: "var(--av-chart-3)",
  rose: "var(--av-chart-4)",
  emerald: "var(--av-chart-5)",
};

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function formatCurrency(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatCompactCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatPercent(
  value: number | null | undefined,
  digits = 1,
  alreadyPercent = false,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  const amount = alreadyPercent ? value : value * 100;
  return `${amount.toFixed(digits)}%`;
}

export function formatSignedPoints(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  const points = value * 100;
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  return `${sign}${Math.abs(points).toFixed(digits)} pts`;
}

export function formatSignedPercentPoints(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "-";
  const points = value * 100;
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  return `${sign}${Math.abs(points).toFixed(digits)} pp`;
}

export function titleCase(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export function humanizeFeature(value: string): string {
  const labels: Record<string, string> = {
    days_since_last_successful_payment: "Days since last successful payment",
    days_to_renewal: "Days to renewal",
    failed_payments_90d: "Failed payments (90d)",
    tenure_days: "Tenure days",
    active_days_30d: "Active days (30d)",
    active_days_60d: "Active days (60d)",
    active_days_90d: "Active days (90d)",
    logins_30d: "Logins (30d)",
    logins_60d: "Logins (60d)",
    logins_90d: "Logins (90d)",
    events_30d: "Events (30d)",
    active_users_30d: "Active users (30d)",
    feature_adoption_count: "Feature adoption count",
    support_tickets_30d: "Support tickets (30d)",
    high_priority_tickets_30d: "High-priority tickets (30d)",
    unresolved_tickets_at_snapshot: "Unresolved tickets at snapshot",
    avg_resolution_hours_90d: "Avg resolution hours (90d)",
    mrr_change_30d: "MRR change (30d)",
    plan_changes_90d: "Plan changes (90d)",
  };
  return labels[value] ?? titleCase(value);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return "-";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function riskBand(value: string): RiskBand {
  return value === "high" || value === "medium" ? value : "low";
}

export function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (cell: unknown) => {
    const text = cell === null || cell === undefined ? "" : String(cell);
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = [
    headers.join(","),
    ...rows.map((row) => headers.map((key) => escape(row[key])).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

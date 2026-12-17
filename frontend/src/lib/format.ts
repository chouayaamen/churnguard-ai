export type RiskBand = "low" | "medium" | "high";

export const RISK_META: Record<
  RiskBand,
  { label: string; text: string; bg: string; border: string; dot: string; chart: string }
> = {
  high: {
    label: "High risk",
    text: "text-risk-high",
    bg: "bg-risk-high-soft",
    border: "border-rose-200",
    dot: "bg-risk-high",
    chart: "#e11d48",
  },
  medium: {
    label: "Medium risk",
    text: "text-risk-medium",
    bg: "bg-risk-medium-soft",
    border: "border-amber-200",
    dot: "bg-risk-medium",
    chart: "#d97706",
  },
  low: {
    label: "Low risk",
    text: "text-risk-low",
    bg: "bg-risk-low-soft",
    border: "border-emerald-200",
    dot: "bg-risk-low",
    chart: "#059669",
  },
};

export const BRAND = {
  ink: "#0b1f33",
  teal: "#0f766e",
  tealLight: "#5eada6",
  slate: "#94a3b8",
  amber: "#d97706",
  rose: "#e11d48",
  emerald: "#059669",
};

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function formatCurrency(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatCompactCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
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
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const amount = alreadyPercent ? value : value * 100;
  return `${amount.toFixed(digits)}%`;
}

export function formatSignedPoints(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const points = value * 100;
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  return `${sign}${Math.abs(points).toFixed(digits)} pts`;
}

export function titleCase(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function riskBand(value: string): RiskBand {
  return value === "high" || value === "medium" ? value : "low";
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (cell: unknown) => {
    const text = cell === null || cell === undefined ? "" : String(cell);
    return `"${text.replace(/"/g, '""')}"`;
  };
  const csv = [headers.join(","), ...rows.map((row) => headers.map((key) => escape(row[key])).join(","))].join(
    "\n",
  );
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

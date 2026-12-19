import { createLibrary, defineComponent, useTriggerAction } from "@openuidev/react-lang";
import { ArrowUpRight, Info, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { z } from "zod/v4";

import { cn, formatNumber } from "./format";

const TONES = ["neutral", "teal", "rose", "amber", "emerald", "slate"] as const;
type Tone = (typeof TONES)[number];

const BAR_TONES: Record<Tone, string> = {
  neutral: "bg-ink-400",
  teal: "bg-brand-500",
  rose: "bg-risk-high",
  amber: "bg-risk-medium",
  emerald: "bg-risk-low",
  slate: "bg-ink-400",
};

const TILE_TONES: Record<Tone, string> = {
  neutral: "border-line bg-panel/70",
  teal: "border-brand-100 bg-brand-50/70",
  rose: "border-rose-100 bg-rose-50/70",
  amber: "border-amber-100 bg-amber-50/70",
  emerald: "border-emerald-100 bg-emerald-50/70",
  slate: "border-line bg-panel/70",
};

const LINE_COLORS: Record<string, string> = {
  teal: "var(--color-chart-teal)",
  rose: "var(--color-chart-rose)",
  amber: "var(--color-chart-amber)",
  emerald: "var(--color-chart-emerald)",
};

// ---------------------------------------------------------------------------
// Components available to the model (keep this library small and focused)
// ---------------------------------------------------------------------------

const Heading = defineComponent({
  name: "Heading",
  description: "Answer title with an optional one-line subtitle.",
  props: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
  }),
  component: ({ props }) => (
    <div>
      <h3 className="text-xl font-semibold tracking-tight text-ink-950 sm:text-2xl">
        {props.title}
      </h3>
      {props.subtitle ? (
        <p className="mt-1.5 text-xs leading-relaxed text-ink-500">{props.subtitle}</p>
      ) : null}
    </div>
  ),
});

const TextBlock = defineComponent({
  name: "TextBlock",
  description:
    "Short analyst paragraph (2-4 sentences). Plain text; line breaks are preserved. Keep concise and use only numbers from the provided context.",
  props: z.object({
    text: z.string(),
  }),
  component: ({ props }) => (
    <p className="whitespace-pre-line text-[13px] leading-relaxed text-ink-700">{props.text}</p>
  ),
});

const Callout = defineComponent({
  name: "Callout",
  description:
    "Callout box for caveats, limitations, or important notes. tone: info (neutral/method explanation), warning (risk/limitation), caveat (non-causal or synthetic-data reminder).",
  props: z.object({
    tone: z.enum(["info", "warning", "caveat"]),
    title: z.string(),
    body: z.string(),
  }),
  component: ({ props }) => {
    const styles =
      props.tone === "warning"
        ? "border-amber-200 bg-amber-50/70 text-amber-900"
        : props.tone === "caveat"
          ? "border-line bg-panel/80 text-ink-700"
          : "border-brand-100 bg-brand-50/60 text-brand-700";
    const Icon = props.tone === "info" ? Info : TriangleAlert;
    return (
      <div className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-3", styles)}>
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-semibold">{props.title}</p>
          <p className="mt-0.5 whitespace-pre-line text-[11px] leading-relaxed opacity-90">
            {props.body}
          </p>
        </div>
      </div>
    );
  },
});

const KpiRow = defineComponent({
  name: "KpiRow",
  description:
    "Row of 2-5 KPI tiles for headline numbers (label, formatted value, optional sub text, optional tone). Use formatted strings from the context, e.g. '$562,437' or '3.7%'.",
  props: z.object({
    items: z
      .array(
        z.object({
          label: z.string(),
          value: z.string(),
          sub: z.string().optional(),
          tone: z.enum(TONES).optional(),
        }),
      )
      .min(1)
      .max(5),
  }),
  component: ({ props }) => (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {props.items.map((item, index) => (
        <div
          key={`${item.label}-${index}`}
          className={cn("rounded-xl border px-3.5 py-3", TILE_TONES[item.tone ?? "neutral"])}
        >
          <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-500">
            {item.label}
          </p>
          <p className="mt-1 text-xl font-semibold leading-tight tracking-tight text-ink-950 tabular">
            {item.value}
          </p>
          {item.sub ? <p className="mt-0.5 text-[11px] text-ink-500">{item.sub}</p> : null}
        </div>
      ))}
    </div>
  ),
});

const DataTable = defineComponent({
  name: "DataTable",
  description:
    "Compact table. columns = header labels; rows = array of rows, each an array of string/number cells in the same order as columns. Keep to at most 10 rows. Optional title and note.",
  props: z.object({
    columns: z.array(z.string()).min(1),
    rows: z.array(z.array(z.union([z.string(), z.number()]))).min(1).max(20),
    title: z.string().optional(),
    note: z.string().optional(),
  }),
  component: ({ props }) => (
    <div className="rounded-xl border border-line bg-surface p-3.5">
      {props.title ? (
        <p className="mb-2 text-xs font-semibold text-ink-900">{props.title}</p>
      ) : null}
      <div className="scroll-thin overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[420px] text-left text-xs">
          <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
            <tr>
              {props.columns.map((column) => (
                <th key={column} className="px-3 py-2 font-semibold">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {props.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="bg-surface">
                {props.columns.map((_, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={cn(
                      "px-3 py-2 tabular",
                      cellIndex === 0
                        ? "font-medium text-ink-900"
                        : "text-ink-700",
                    )}
                  >
                    {String(row[cellIndex] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {props.note ? <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{props.note}</p> : null}
    </div>
  ),
});

const BarChart = defineComponent({
  name: "BarChart",
  description:
    "Horizontal bar chart for comparing up to 8 categories (e.g. segments or plans by MRR or churn rate). items: label, numeric value, optional tone (teal default). Optional title, subtitle and unit suffix (e.g. '%').",
  props: z.object({
    title: z.string(),
    items: z
      .array(
        z.object({
          label: z.string(),
          value: z.number(),
          tone: z.enum(TONES).optional(),
        }),
      )
      .min(1)
      .max(10),
    subtitle: z.string().optional(),
    unit: z.string().optional(),
  }),
  component: ({ props }) => {
    const max = Math.max(...props.items.map((item) => Math.abs(item.value)), 0.0001);
    return (
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-xs font-semibold text-ink-900">{props.title}</p>
        {props.subtitle ? (
          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">{props.subtitle}</p>
        ) : null}
        <div className="mt-3 space-y-2.5">
          {props.items.map((item, index) => (
            <div key={`${item.label}-${index}`} className="grid grid-cols-[128px_1fr_auto] items-center gap-2.5">
              <span className="truncate text-[11px] font-medium text-ink-700" title={item.label}>
                {item.label}
              </span>
              <div className="h-2 overflow-hidden rounded-full bg-panel-strong">
                <div
                  className={cn("h-full rounded-full", BAR_TONES[item.tone ?? "teal"])}
                  style={{ width: `${Math.max(2, (Math.abs(item.value) / max) * 100)}%` }}
                />
              </div>
              <span className="min-w-[52px] text-right text-[11px] font-semibold tabular text-ink-900">
                {formatNumber(item.value, Math.abs(item.value) < 10 ? 1 : 0)}
                {props.unit ?? ""}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  },
});

const TrendChart = defineComponent({
  name: "TrendChart",
  description:
    "Line chart over ordered time points (2-24 points). points: label (e.g. 'Jan 2024'), numeric value. Optional title, subtitle, unit suffix ('%' or '') and tone.",
  props: z.object({
    title: z.string(),
    points: z
      .array(
        z.object({
          label: z.string(),
          value: z.number(),
        }),
      )
      .min(2)
      .max(24),
    subtitle: z.string().optional(),
    unit: z.string().optional(),
    tone: z.enum(["teal", "rose", "amber", "emerald"]).optional(),
  }),
  component: ({ props }) => {
    const color = LINE_COLORS[props.tone ?? "teal"];
    const suffix = props.unit ?? "";
    return (
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-xs font-semibold text-ink-900">{props.title}</p>
        {props.subtitle ? (
          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">{props.subtitle}</p>
        ) : null}
        <div className="mt-2">
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={props.points} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-chart-grid)" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                minTickGap={18}
                tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }}
              />
              <YAxis
                tickFormatter={(value) =>
                  `${formatNumber(Number(value), Math.abs(Number(value)) < 10 ? 1 : 0)}${suffix}`
                }
                width={52}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }}
              />
              <Tooltip
                cursor={{ stroke: "var(--color-line-strong)", strokeDasharray: "3 3" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload || !payload.length) return null;
                  const value = Number(payload[0].value);
                  return (
                    <div className="rounded-xl border border-line bg-surface/95 px-3 py-2 text-xs shadow-pop">
                      <p className="mb-0.5 font-semibold text-ink-950">{String(label)}</p>
                      <p className="tabular text-ink-700">
                        {formatNumber(value, Math.abs(value) < 10 ? 2 : 0)}
                        {suffix}
                      </p>
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={2.5}
                dot={{ r: 3, fill: color, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  },
});

const bandClasses: Record<string, string> = {
  high: "border-rose-200 bg-risk-high-soft text-risk-high",
  medium: "border-amber-200 bg-risk-medium-soft text-risk-medium",
  low: "border-emerald-200 bg-risk-low-soft text-risk-low",
};

const RiskAccounts = defineComponent({
  name: "RiskAccounts",
  description:
    "List of 1-8 risk-scored accounts with a deep link to Account 360. Each account needs account_id, probability (formatted e.g. '34.9%'), band (high|medium|low); optional mrr ('$199'), delta ('+32.0 pts'), driver (short label), renewal ('Jan 12, 2025').",
  props: z.object({
    accounts: z
      .array(
        z.object({
          account_id: z.number().int(),
          probability: z.string(),
          band: z.enum(["high", "medium", "low"]),
          mrr: z.string().optional(),
          delta: z.string().optional(),
          driver: z.string().optional(),
          renewal: z.string().optional(),
        }),
      )
      .min(1)
      .max(8),
    title: z.string().optional(),
  }),
  component: ({ props }) => (
    <div className="rounded-xl border border-line bg-surface p-3.5">
      {props.title ? (
        <p className="mb-2 text-xs font-semibold text-ink-900">{props.title}</p>
      ) : null}
      <div className="divide-y divide-line">
        {props.accounts.map((account) => (
          <div
            key={account.account_id}
            className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0.5 last:pb-0.5"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/accounts/${account.account_id}`}
                  className="text-xs font-semibold text-ink-950 underline-offset-2 hover:text-brand-600 hover:underline"
                >
                  Account #{account.account_id}
                </Link>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize",
                    bandClasses[account.band],
                  )}
                >
                  {account.band} risk
                </span>
              </div>
              <p className="mt-1 text-[11px] text-ink-500">
                {[
                  account.driver ? `Driver: ${account.driver}` : null,
                  account.mrr ? `MRR ${account.mrr}` : null,
                  account.renewal ? `Renews ${account.renewal}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Synthetic account"}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {account.delta ? (
                <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold tabular text-rose-700">
                  {account.delta}
                </span>
              ) : null}
              <span className="text-sm font-semibold tabular text-ink-950">{account.probability}</span>
              <Link
                to={`/accounts/${account.account_id}`}
                aria-label={`Open Account 360 for account ${account.account_id}`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-surface text-ink-500 transition hover:border-brand-100 hover:text-brand-700"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  ),
});

const FollowUps = defineComponent({
  name: "FollowUps",
  description:
    "1-4 suggested follow-up questions rendered as buttons. Clicking one sends that question as the next user message.",
  props: z.object({
    questions: z.array(z.string()).min(1).max(4),
  }),
  component: ({ props }) => {
    const triggerAction = useTriggerAction();
    return (
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-500">
          Suggested follow-ups
        </p>
        <div className="flex flex-wrap gap-2">
          {props.questions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => triggerAction(question)}
              className="rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-medium text-ink-700 shadow-sm transition hover:border-brand-100 hover:bg-brand-50/50 hover:text-brand-700"
            >
              {question}
            </button>
          ))}
        </div>
      </div>
    );
  },
});

const Stack = defineComponent({
  name: "Stack",
  description:
    "Root container. Holds the ordered list of blocks in the answer: Heading, TextBlock, KpiRow, DataTable, BarChart, TrendChart, RiskAccounts, Callout, FollowUps.",
  props: z.object({
    children: z.array(
      z.union([
        Heading.ref,
        TextBlock.ref,
        Callout.ref,
        KpiRow.ref,
        DataTable.ref,
        BarChart.ref,
        TrendChart.ref,
        RiskAccounts.ref,
        FollowUps.ref,
      ]),
    ),
  }),
  component: ({ props, renderNode }) => (
    <div className="space-y-4">{renderNode(props.children)}</div>
  ),
});

export const avertaLibrary = createLibrary({
  root: "Stack",
  components: [
    Stack,
    Heading,
    TextBlock,
    Callout,
    KpiRow,
    DataTable,
    BarChart,
    TrendChart,
    RiskAccounts,
    FollowUps,
  ],
  componentGroups: [
    {
      name: "Structure & text",
      components: ["Stack", "Heading", "TextBlock", "Callout", "FollowUps"],
      notes: [
        "- Stack is the root: every program starts with `root = Stack([...])` referencing block statements.",
        "- Typical order: Heading, TextBlock (short answer), KpiRow/BarChart/TrendChart/DataTable/RiskAccounts, Callout (caveat when relevant), FollowUps.",
        "- Use 2-5 blocks total; keep it focused. Never output more than 12 statements.",
      ],
    },
    {
      name: "Metrics & charts",
      components: ["KpiRow", "BarChart", "TrendChart"],
      notes: [
        "- Use KpiRow for headline numbers, BarChart for comparing categories, TrendChart for change over time.",
        "- Use Chart colors: rose for high risk/bad, emerald for good, amber for medium/caution, teal for neutral emphasis.",
      ],
    },
    {
      name: "Tables & accounts",
      components: ["DataTable", "RiskAccounts"],
      notes: [
        "- Use RiskAccounts when the answer is about specific accounts (it links to Account 360); use DataTable for segment/model/cohort breakdowns.",
        "- The use of readable, valid labels is helpful: lowercase enum values only where the schema asks for them.",
      ],
    },
  ],
});

// ---------------------------------------------------------------------------
// Generator hints (used by `npx openui generate` to build the system prompt)
// ---------------------------------------------------------------------------

export const avertaPromptOptions = {
  preamble:
    "You are Averta's analytics assistant. You turn deterministic analytics about the fictional B2B SaaS company InsightFlow into a compact interactive answer using OpenUI Lang. All data is synthetic and all numbers must come from the Averta analytics context supplied in the user message.",
  additionalRules: [
    "Respond ONLY with OpenUI Lang statements, one per line. No markdown fences, no commentary outside the program.",
    "Every program starts with `root = Stack([...])` referencing block statements. Keep it to at most 12 statements and at most 5 top-level blocks.",
    "Use ONLY numbers, names, dates, and IDs that appear in the supplied analytics context. Never invent accounts, metrics, or trends. If the context does not contain what is asked, say so in a TextBlock and ask a clarifying FollowUp.",
    "Format money with a dollar sign and thousands separators (e.g. '$562,437'), percentages with one decimal and '%' (e.g. '3.7%'), rates as percentages.",
    "Never describe associations as causal effects. For retention scenarios, say they are hypothetical arithmetic, not causal impact. Never claim the model predicts perfectly.",
    "When an answer uses model metrics or probabilities, mention the synthetic-data caveat in a Callout with tone 'caveat' when relevant.",
    "When listing accounts, use RiskAccounts with the real account_id values from the context (numbers, not strings) and set band to high, medium, or low.",
    "Prefer one KpiRow plus one chart/table. End with FollowUps containing 2-3 short, specific next questions.",
    "The examples below show syntax and shape ONLY. Their plan names and numbers are placeholders — never reuse them; always use values from the analytics context.",
  ],
  examples: [
    `root = Stack([heading, summary, kpis, plans, caveat, followups])
heading = Heading("Example answer title", "Snapshot <date> · synthetic InsightFlow portfolio")
summary = TextBlock("One or two sentences that answer the question using figures from the supplied analytics context.")
kpis = KpiRow([{label: "Total MRR", value: "$0,000,000", sub: "N active accounts"}, {label: "High-risk MRR", value: "$0,000", sub: "X% of MRR · N accounts", tone: "rose"}, {label: "Observed 60-day churn", value: "0.0%", sub: "latest 2 fully observed months", tone: "amber"}])
plans = DataTable(["Plan", "Accounts", "MRR", "High-risk MRR", "Observed churn"], [["Plan A", "0", "$0", "$0", "0.0%"], ["Plan B", "0", "$0", "$0", "0.0%"]], "Exposure by plan at the latest snapshot")
caveat = Callout("caveat", "Synthetic data, not causal", "Scores and revenue figures are model outputs on synthetic data. Outreach scenarios are hypothetical arithmetic.")
followups = FollowUps(["Which accounts have the biggest 30-day risk increase?", "Show observed churn by plan"])`,
    `root = Stack([heading, intro, accounts, followups])
heading = Heading("Example accounts answer", "Change in predicted 60-day churn probability vs prior snapshot")
intro = TextBlock("One short plain-text sentence interpreting the list.")
accounts = RiskAccounts([{account_id: 1, probability: "0.0%", band: "high", mrr: "$0", delta: "+0.0 pts", driver: "Short driver label", renewal: "Jan 1, 2025"}], "Example account list")
followups = FollowUps(["Explain account 1", "Which segments have the most high-risk MRR?"])`,
  ],
};

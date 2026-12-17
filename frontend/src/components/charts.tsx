import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import type {
  DriftFeatureRow,
  DriftMonthRow,
  HistoryMonth,
  MonthlyRow,
  RenewalBucket,
  RiskValueMatrixResponse,
  RollingOriginFold,
  SegmentRow,
  ThresholdGridPoint,
} from "../lib/api";
import {
  BRAND,
  RISK_META,
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatShortDate,
  titleCase,
} from "../lib/format";

const AXIS_STYLE = { fontSize: 11, fill: "var(--color-chart-axis)" } as const;
const GRID_STROKE = "var(--color-chart-grid)";

function ChartTooltip({
  active,
  payload,
  label,
  rows,
}: {
  active?: boolean;
  payload?: Array<{ payload: any; name?: string; value?: number; color?: string }>;
  label?: string | number;
  rows: Array<{ label: string; value: (point: any) => string; color?: string }>;
}) {
  if (!active || !payload || !payload.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-xl border border-line bg-surface/95 px-3 py-2.5 text-xs shadow-pop backdrop-blur">
      <p className="mb-1.5 font-semibold text-ink-950">{label ?? point?.label ?? "Details"}</p>
      <div className="space-y-1">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-ink-500">
              {row.color && (
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: row.color }} />
              )}
              {row.label}
            </span>
            <span className="font-medium tabular text-ink-950">{row.value(point)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MrrAtRiskChart({ months }: { months: HistoryMonth[] }) {
  return (
    <ResponsiveContainer width="100%" height={310}>
      <AreaChart data={months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="lowGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-emerald)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--color-chart-emerald)" stopOpacity={0.04} />
          </linearGradient>
          <linearGradient id="mediumGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-amber)" stopOpacity={0.55} />
            <stop offset="100%" stopColor="var(--color-chart-amber)" stopOpacity={0.15} />
          </linearGradient>
          <linearGradient id="highGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-rose)" stopOpacity={0.8} />
            <stop offset="100%" stopColor="var(--color-chart-rose)" stopOpacity={0.28} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
        <XAxis
          dataKey="snapshot_date"
          tickFormatter={formatShortDate}
          tickLine={false}
          axisLine={false}
          minTickGap={28}
          tick={AXIS_STYLE}
        />
        <YAxis
          tickFormatter={formatCompactCurrency}
          tickLine={false}
          axisLine={false}
          width={62}
          tick={AXIS_STYLE}
        />
        <Tooltip
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={formatShortDate(String(label))}
              rows={[
                { label: "Total MRR", value: (p) => formatCurrency(p.mrr) },
                {
                  label: "High-risk MRR",
                  value: (p) => formatCurrency(p.high_mrr),
                  color: RISK_META.high.chart,
                },
                {
                  label: "Medium-risk MRR",
                  value: (p) => formatCurrency(p.medium_mrr),
                  color: RISK_META.medium.chart,
                },
                {
                  label: "Low-risk MRR",
                  value: (p) => formatCurrency(p.low_mrr),
                  color: RISK_META.low.chart,
                },
                {
                  label: "Observed churn (60d)",
                  value: (p) =>
                    p.observed_churn_rate === null ? "n/a (censored)" : formatPercent(p.observed_churn_rate),
                },
              ]}
            />
          )}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
          formatter={(value) => <span className="text-ink-500">{value}</span>}
        />
        <Area
          type="monotone"
          dataKey="low_mrr"
          name="Low risk"
          stackId="1"
          stroke={RISK_META.low.chart}
          strokeWidth={1.5}
          fill="url(#lowGrad)"
        />
        <Area
          type="monotone"
          dataKey="medium_mrr"
          name="Medium risk"
          stackId="1"
          stroke={RISK_META.medium.chart}
          strokeWidth={1.5}
          fill="url(#mediumGrad)"
        />
        <Area
          type="monotone"
          dataKey="high_mrr"
          name="High risk"
          stackId="1"
          stroke={RISK_META.high.chart}
          strokeWidth={1.5}
          fill="url(#highGrad)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function RenewalCalendarChart({ months }: { months: RenewalBucket[] }) {
  const data = months.map((month) => ({
    ...month,
    other_mrr: Math.max(month.mrr - month.high_risk_mrr, 0),
  }));
  return (
    <ResponsiveContainer width="100%" height={290}>
      <BarChart data={data} margin={{ top: 8, right: 6, left: 0, bottom: 0 }} barCategoryGap="24%">
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
        <XAxis
          dataKey="month_label"
          tickFormatter={(value) => String(value).slice(0, 3)}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <YAxis
          tickFormatter={formatCompactCurrency}
          tickLine={false}
          axisLine={false}
          width={58}
          tick={AXIS_STYLE}
        />
        <Tooltip
          cursor={{ fill: "var(--color-chart-cursor)" }}
          content={({ active, payload }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={payload?.[0]?.payload?.month_label as string}
              rows={[
                { label: "Renewing MRR", value: (p) => formatCurrency(p.mrr) },
                { label: "Accounts", value: (p) => formatNumber(p.accounts) },
                {
                  label: "High-risk MRR",
                  value: (p) => formatCurrency(p.high_risk_mrr),
                  color: RISK_META.high.chart,
                },
                {
                  label: "High-risk accounts",
                  value: (p) => formatNumber(p.high_risk_accounts),
                },
                {
                  label: "High-risk MRR share",
                  value: (p) => formatPercent(p.high_risk_mrr_share),
                },
              ]}
            />
          )}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
          formatter={(value) => <span className="text-ink-500">{value}</span>}
        />
        <Bar dataKey="other_mrr" name="Other risk MRR" stackId="1" fill="var(--color-chart-teal-soft)" radius={[0, 0, 4, 4]} />
        <Bar dataKey="high_risk_mrr" name="High-risk MRR" stackId="1" fill={RISK_META.high.chart} radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function bubbleColor(probability: number | null): string {
  if (probability === null) return "var(--color-bubble-null)";
  if (probability >= 0.0475) return "var(--color-bubble-high)";
  if (probability >= 0.02) return "var(--color-bubble-medium)";
  return "var(--color-bubble-low)";
}

function MatrixBubble(props: any) {
  const { cx, cy, r, payload } = props;
  const accounts = Number(payload?.accounts ?? 0);
  if (!accounts) return null;
  const radius = Math.max(10, Math.sqrt(accounts) * 1.15);
  const fill = bubbleColor(payload.average_probability ?? null);
  const showLabel = radius > 16;
  return (
    <g>
      <circle cx={cx} cy={cy} r={radius} fill={fill} fillOpacity={0.82} stroke="var(--color-surface)" strokeWidth={2} />
      {showLabel && (
        <text
          x={cx}
          y={cy + 4}
          textAnchor="middle"
          fontSize={Math.min(12, Math.max(9, radius / 2.2))}
          fontWeight={700}
          fill="var(--color-bubble-text)"
        >
          {accounts}
        </text>
      )}
    </g>
  );
}

export function RiskValueMatrixChart({ data }: { data: RiskValueMatrixResponse }) {
  const points = data.cells.map((cell) => ({
    x: cell.mrr_tier_index,
    y: cell.prob_bin_index,
    accounts: cell.accounts,
    mrr: cell.mrr,
    average_probability: cell.average_probability,
    high_risk_accounts: cell.high_risk_accounts,
    prob_bin: cell.prob_bin,
    mrr_tier: cell.mrr_tier,
  }));
  const maxAccounts = Math.max(...data.cells.map((cell) => cell.accounts), 1);
  return (
    <div>
      <ResponsiveContainer width="100%" height={310}>
        <ScatterChart margin={{ top: 14, right: 16, left: 4, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
          <XAxis
            type="number"
            dataKey="x"
            name="MRR tier"
            domain={[-0.5, 2.5]}
            ticks={[0, 1, 2]}
            tickFormatter={(value) => data.mrr_tiers[Number(value)] ?? ""}
            tickLine={false}
            axisLine={false}
            tick={AXIS_STYLE}
            label={{ value: "Current MRR tier", position: "insideBottom", offset: -6, fontSize: 11, fill: "var(--color-ink-400)" }}
          />
          <YAxis
            type="number"
            dataKey="y"
            name="Probability bin"
            domain={[-0.45, 4.45]}
            ticks={[0, 1, 2, 3, 4]}
            tickFormatter={(value) => data.probability_bins[Number(value)] ?? ""}
            tickLine={false}
            axisLine={false}
            width={86}
            tick={AXIS_STYLE}
          />
          <ZAxis type="number" dataKey="accounts" range={[60, 620]} />
          <Tooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              if (!active || !payload || !payload.length) return null;
              const point = payload[0].payload as any;
              return (
                <div className="rounded-xl border border-line bg-surface/95 px-3 py-2.5 text-xs shadow-pop">
                  <p className="mb-1.5 font-semibold text-ink-950">
                    {point.mrr_tier} MRR · {point.prob_bin} probability
                  </p>
                  <div className="space-y-1">
                    {[
                      ["Accounts", formatNumber(point.accounts)],
                      ["MRR in cell", formatCurrency(point.mrr)],
                      ["Average probability", formatPercent(point.average_probability)],
                      ["High-risk accounts", formatNumber(point.high_risk_accounts)],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-5">
                        <span className="text-ink-500">{label}</span>
                        <span className="font-medium tabular text-ink-950">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }}
          />
          <Scatter data={points} shape={(props: any) => <MatrixBubble {...props} />} />
        </ScatterChart>
      </ResponsiveContainer>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-ink-500">
        <span>Bubble size = accounts · color = average risk in cell</span>
        <span className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-brand-500" /> lower
          <span className="h-2 w-2 rounded-full bg-risk-medium" /> medium
          <span className="h-2 w-2 rounded-full bg-risk-high" /> high
        </span>
      </div>
      <p className="sr-only">Largest bubble has {maxAccounts} accounts.</p>
    </div>
  );
}

export function SegmentChurnChart({ rows }: { rows: SegmentRow[] }) {
  const data = rows.map((row) => ({
    ...row,
    label: titleCase(row.segment),
    churn_rate_pct: row.observed_churn_rate === null ? 0 : row.observed_churn_rate * 100,
  }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(190, data.length * 52 + 30)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 28, left: 6, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID_STROKE} />
        <XAxis
          type="number"
          tickFormatter={(value) => `${value}%`}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={112}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <Tooltip
          cursor={{ fill: "var(--color-chart-cursor)" }}
          content={({ active, payload }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={payload?.[0]?.payload?.label as string}
              rows={[
                {
                  label: "Observed 60-day churn",
                  value: (p) =>
                    p.observed_churn_rate === null ? "n/a" : formatPercent(p.observed_churn_rate),
                },
                { label: "Latest-snapshot MRR", value: (p) => formatCurrency(p.mrr) },
                { label: "Accounts", value: (p) => formatNumber(p.accounts) },
                { label: "High-risk MRR", value: (p) => formatCurrency(p.high_risk_mrr) },
              ]}
            />
          )}
        />
        <Bar dataKey="churn_rate_pct" name="Observed churn rate" fill={BRAND.teal} radius={[0, 6, 6, 0]} barSize={18}>
          {data.map((entry) => (
            <Cell key={entry.segment} fill={entry.segment === "monthly" ? "var(--color-chart-amber)" : BRAND.teal} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CalibrationChart({ points }: { points: Array<{ mean_predicted: number; observed_rate: number }> }) {
  const data = points.map((point) => ({
    predicted: Number((point.mean_predicted * 100).toFixed(2)),
    observed: Number((point.observed_rate * 100).toFixed(2)),
    perfect: Number((point.mean_predicted * 100).toFixed(2)),
  }));
  const maxValue = Math.max(
    5,
    ...data.map((point) => Math.max(point.predicted, point.observed)),
  );
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 10, right: 14, left: 0, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
        <XAxis
          type="number"
          dataKey="predicted"
          domain={[0, Math.ceil(maxValue)]}
          tickFormatter={(value) => `${value}%`}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
          label={{ value: "Mean predicted risk", position: "insideBottom", offset: -2, fontSize: 11, fill: "var(--color-ink-400)" }}
        />
        <YAxis
          type="number"
          domain={[0, Math.ceil(maxValue)]}
          tickFormatter={(value) => `${value}%`}
          width={42}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <Tooltip
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={`Predicted ${label}%`}
              rows={[
                { label: "Observed churn", value: (p) => `${p.observed}%`, color: BRAND.teal },
                { label: "Perfect calibration", value: (p) => `${p.perfect}%`, color: "var(--color-chart-muted)" },
              ]}
            />
          )}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} formatter={(value) => <span className="text-ink-500">{value}</span>} />
        <Line
          type="linear"
          dataKey="perfect"
          name="Perfect calibration"
          stroke="var(--color-chart-muted)"
          strokeDasharray="5 4"
          strokeWidth={1.5}
          dot={false}
        />
        <Line
          type="monotone"
          dataKey="observed"
          name="Observed churn rate"
          stroke={BRAND.teal}
          strokeWidth={2.5}
          dot={{ r: 4, fill: BRAND.teal, strokeWidth: 2, stroke: "var(--color-surface)" }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function MonthlyStabilityChart({ rows }: { rows: MonthlyRow[] }) {
  const data = rows.map((row) => ({
    ...row,
    label: formatShortDate(row.snapshot_date),
    roc_pct: row.roc_auc === null ? null : Number((row.roc_auc * 100).toFixed(2)),
    pr_pct: row.pr_auc === null ? null : Number((row.pr_auc * 100).toFixed(2)),
  }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_STYLE} />
        <YAxis
          yAxisId="roc"
          domain={["dataMin - 3", "dataMax + 3"]}
          tickFormatter={(value) => `${value}%`}
          width={46}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <YAxis
          yAxisId="pr"
          orientation="right"
          domain={[0, "dataMax + 6"]}
          tickFormatter={(value) => `${value}%`}
          width={42}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <Tooltip
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={String(label)}
              rows={[
                { label: "ROC-AUC", value: (p) => formatPercent(p.roc_auc), color: BRAND.teal },
                { label: "PR-AUC", value: (p) => formatPercent(p.pr_auc), color: "var(--color-chart-amber)" },
                { label: "Rows", value: (p) => formatNumber(p.rows) },
                { label: "Positives", value: (p) => formatNumber(p.positives) },
                { label: "Precision", value: (p) => formatPercent(p.precision) },
                { label: "Recall", value: (p) => formatPercent(p.recall) },
              ]}
            />
          )}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} formatter={(value) => <span className="text-ink-500">{value}</span>} />
        <Line
          yAxisId="roc"
          type="monotone"
          dataKey="roc_pct"
          name="ROC-AUC (left)"
          stroke={BRAND.teal}
          strokeWidth={2.5}
          dot={{ r: 3.5, fill: BRAND.teal }}
        />
        <Line
          yAxisId="pr"
          type="monotone"
          dataKey="pr_pct"
          name="PR-AUC (right)"
          stroke="var(--color-chart-amber)"
          strokeWidth={2.5}
          dot={{ r: 3.5, fill: "var(--color-chart-amber)" }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ThresholdCurveCharts({
  grid,
  optimalThreshold,
  capacityThreshold,
}: {
  grid: ThresholdGridPoint[];
  optimalThreshold: number;
  capacityThreshold: number;
}) {
  const data = grid.map((point) => ({
    ...point,
    val_precision_pct: Number((point.val_precision * 100).toFixed(2)),
    val_recall_pct: Number((point.val_recall * 100).toFixed(2)),
    val_contact_rate_pct: Number((point.val_contact_rate * 100).toFixed(2)),
    val_cost_k: Number((point.val_expected_cost / 1000).toFixed(1)),
  }));
  const maxThreshold = Math.max(...data.map((point) => point.threshold), optimalThreshold) * 1.05;
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <div>
        <p className="mb-2 text-xs font-semibold text-ink-700">
          Validation precision, recall &amp; contact rate by threshold
        </p>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 6 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
            <XAxis
              type="number"
              dataKey="threshold"
              domain={[0, maxThreshold]}
              tickFormatter={(value) => formatPercent(Number(value))}
              tickLine={false}
              axisLine={false}
              tick={AXIS_STYLE}
            />
            <YAxis
              domain={[0, 100]}
              tickFormatter={(value) => `${value}%`}
              width={42}
              tickLine={false}
              axisLine={false}
              tick={AXIS_STYLE}
            />
            <Tooltip
              labelFormatter={(value) => `Threshold ${formatPercent(Number(value))}`}
              content={({ active, payload, label }) => (
                <ChartTooltip
                  active={active}
                  payload={payload as any}
                  label={`Threshold ${formatPercent(Number(label))}`}
                  rows={[
                    { label: "Validation precision", value: (p) => formatPercent(p.val_precision), color: BRAND.teal },
                    { label: "Validation recall", value: (p) => formatPercent(p.val_recall), color: "var(--color-chart-indigo)" },
                    { label: "Validation contact rate", value: (p) => formatPercent(p.val_contact_rate), color: "var(--color-chart-amber)" },
                    { label: "Validation F1", value: (p) => formatPercent(p.val_f1) },
                    { label: "Test precision", value: (p) => formatPercent(p.test_precision) },
                    { label: "Test recall", value: (p) => formatPercent(p.test_recall) },
                  ]}
                />
              )}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} formatter={(value) => <span className="text-ink-500">{value}</span>} />
            <ReferenceLine x={optimalThreshold} stroke={RISK_META.high.chart} strokeDasharray="4 4" />
            <ReferenceLine x={capacityThreshold} stroke="var(--color-chart-indigo)" strokeDasharray="2 4" />
            <Line type="monotone" dataKey="val_precision_pct" name="Precision" stroke={BRAND.teal} strokeWidth={2.5} dot={false} />
            <Line type="monotone" dataKey="val_recall_pct" name="Recall" stroke="var(--color-chart-indigo)" strokeWidth={2.5} dot={false} />
            <Line
              type="monotone"
              dataKey="val_contact_rate_pct"
              name="Contact rate"
              stroke="var(--color-chart-amber)"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
        <p className="mt-1 text-[11px] text-ink-500">
          Dashed rose = cost-optimal threshold · dotted indigo = capacity threshold.
        </p>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-ink-700">Validation expected cost by threshold ($k)</p>
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 6 }}>
            <defs>
              <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-chart-rose)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--color-chart-rose)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
            <XAxis
              type="number"
              dataKey="threshold"
              domain={[0, maxThreshold]}
              tickFormatter={(value) => formatPercent(Number(value))}
              tickLine={false}
              axisLine={false}
              tick={AXIS_STYLE}
            />
            <YAxis
              tickFormatter={(value) => `$${value}k`}
              width={52}
              tickLine={false}
              axisLine={false}
              tick={AXIS_STYLE}
            />
            <Tooltip
              content={({ active, payload, label }) => (
                <ChartTooltip
                  active={active}
                  payload={payload as any}
                  label={`Threshold ${formatPercent(Number(label))}`}
                  rows={[
                    { label: "Validation expected cost", value: (p) => `$${formatNumber(p.val_expected_cost)}` },
                    { label: "Test precision", value: (p) => formatPercent(p.test_precision) },
                    { label: "Test recall", value: (p) => formatPercent(p.test_recall) },
                    { label: "Validation contact rate", value: (p) => formatPercent(p.val_contact_rate) },
                  ]}
                />
              )}
            />
            <ReferenceLine x={optimalThreshold} stroke={RISK_META.high.chart} strokeDasharray="4 4" />
            <ReferenceLine x={capacityThreshold} stroke="var(--color-chart-indigo)" strokeDasharray="2 4" />
            <Area
              type="monotone"
              dataKey="val_cost_k"
              name="Expected cost ($k)"
              stroke={RISK_META.high.chart}
              strokeWidth={2.5}
              fill="url(#costGrad)"
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function GlobalImportanceChart({
  rows,
  dataKey,
  color = BRAND.teal,
}: {
  rows: Array<Record<string, any>>;
  dataKey: string;
  color?: string;
}) {
  const data = rows.slice(0, 12).map((row) => ({
    ...row,
    label: titleCase(String(row.feature)),
  }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(230, data.length * 28 + 30)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 22, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID_STROKE} />
        <XAxis type="number" tickLine={false} axisLine={false} tick={AXIS_STYLE} />
        <YAxis
          type="category"
          dataKey="label"
          width={175}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <Tooltip
          cursor={{ fill: "var(--color-chart-cursor)" }}
          content={({ active, payload }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={payload?.[0]?.payload?.label as string}
              rows={[{ label: "Value", value: (p) => Number(p[dataKey]).toFixed(5), color }]}
            />
          )}
        />
        <Bar dataKey={dataKey} fill={color} radius={[0, 5, 5, 0]} barSize={14} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DriverBarsChart({
  reasons,
  mode,
}: {
  reasons: Array<Record<string, any>>;
  mode: "contribution" | "shap";
}) {
  const data = [...reasons]
    .sort((a, b) => {
      const aValue = mode === "shap" ? Number(a.shap_value_log_odds ?? 0) : Number(a.contribution ?? 0);
      const bValue = mode === "shap" ? Number(b.shap_value_log_odds ?? 0) : Number(b.contribution ?? 0);
      return Math.abs(bValue) - Math.abs(aValue);
    })
    .slice(0, 8)
    .map((reason) => ({
      ...reason,
      label: titleCase(String(reason.feature)),
      value: mode === "shap" ? Number(reason.shap_value_log_odds ?? 0) : Number(reason.contribution ?? 0),
    }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(210, data.length * 32 + 24)}>
      <BarChart data={data} layout="vertical" margin={{ top: 2, right: 24, left: 6, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID_STROKE} />
        <XAxis type="number" tickLine={false} axisLine={false} tick={AXIS_STYLE} />
        <YAxis
          type="category"
          dataKey="label"
          width={180}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <ReferenceLine x={0} stroke="var(--color-line-strong)" />
        <Tooltip
          cursor={{ fill: "var(--color-chart-cursor)" }}
          content={({ active, payload }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={payload?.[0]?.payload?.label as string}
              rows={[
                {
                  label: mode === "shap" ? "SHAP (log-odds)" : "Contribution (probability points)",
                  value: (p) => Number(p.value).toFixed(4),
                },
              ]}
            />
          )}
        />
        <Bar dataKey="value" barSize={16} radius={[3, 3, 3, 3]}>
          {data.map((entry) => (
            <Cell key={entry.label} fill={entry.value >= 0 ? RISK_META.high.chart : BRAND.teal} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DriftScoreChart({ months }: { months: DriftMonthRow[] }) {
  const data = months.map((month) => ({
    ...month,
    label: formatShortDate(month.snapshot_date),
    mean_prop_pct: Number((month.mean_probability * 100).toFixed(2)),
    high_share_pct: Number((month.high_risk_share * 100).toFixed(2)),
    observed_pct:
      month.observed_churn_rate === null
        ? null
        : Number((month.observed_churn_rate * 100).toFixed(2)),
  }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          minTickGap={22}
          tick={AXIS_STYLE}
        />
        <YAxis
          tickFormatter={(value) => `${value}%`}
          width={46}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <Tooltip
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={String(label)}
              rows={[
                {
                  label: "Mean predicted risk",
                  value: (p) => formatPercent(p.mean_probability),
                  color: BRAND.teal,
                },
                {
                  label: "High-risk band share",
                  value: (p) => formatPercent(p.high_risk_share),
                  color: RISK_META.high.chart,
                },
                {
                  label: "Observed 60-day churn",
                  value: (p) =>
                    p.observed_churn_rate === null
                      ? "n/a (censored)"
                      : formatPercent(p.observed_churn_rate),
                  color: "var(--color-chart-amber)",
                },
                { label: "Accounts", value: (p) => formatNumber(p.accounts) },
                { label: "Labeled share", value: (p) => formatPercent(p.labeled_share) },
              ]}
            />
          )}
        />
        <Legend
          wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
          formatter={(value) => <span className="text-ink-500">{value}</span>}
        />
        <Line
          type="monotone"
          dataKey="mean_prop_pct"
          name="Mean predicted risk"
          stroke={BRAND.teal}
          strokeWidth={2.5}
          dot={{ r: 3, fill: BRAND.teal }}
        />
        <Line
          type="monotone"
          dataKey="observed_pct"
          name="Observed churn (60d)"
          stroke="var(--color-chart-amber)"
          strokeWidth={2.25}
          dot={{ r: 3.5, fill: "var(--color-chart-amber)" }}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="high_share_pct"
          name="High-risk band share"
          stroke={RISK_META.high.chart}
          strokeWidth={1.75}
          strokeDasharray="5 4"
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PsiFeatureChart({
  features,
  lowThreshold = 0.1,
  moderateThreshold = 0.25,
}: {
  features: DriftFeatureRow[];
  lowThreshold?: number;
  moderateThreshold?: number;
}) {
  const data = features.slice(0, 12).map((feature) => ({
    ...feature,
    label: titleCase(feature.feature),
    psi_value: feature.psi,
  }));
  return (
    <ResponsiveContainer width="100%" height={Math.max(250, data.length * 27 + 36)}>
      <BarChart data={data} layout="vertical" margin={{ top: 10, right: 26, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID_STROKE} />
        <XAxis
          type="number"
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
          domain={[0, (dataMax: number) => Math.max(dataMax * 1.06, moderateThreshold * 1.2)]}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={188}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <ReferenceLine x={lowThreshold} stroke="var(--color-chart-amber)" strokeDasharray="4 4" />
        <ReferenceLine x={moderateThreshold} stroke={RISK_META.high.chart} strokeDasharray="4 4" />
        <Tooltip
          cursor={{ fill: "var(--color-chart-cursor)" }}
          content={({ active, payload }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={payload?.[0]?.payload?.label as string}
              rows={[
                { label: "PSI", value: (p) => Number(p.psi).toFixed(4) },
                { label: "Drift level", value: (p) => titleCase(p.drift_level) },
                { label: "Reference period", value: (p) => p.reference_summary },
                { label: "Current period", value: (p) => p.current_summary },
              ]}
            />
          )}
        />
        <Bar dataKey="psi_value" barSize={13} radius={[0, 4, 4, 0]}>
          {data.map((entry) => (
            <Cell
              key={entry.feature}
              fill={
                entry.drift_level === "high"
                  ? RISK_META.high.chart
                  : entry.drift_level === "moderate"
                    ? RISK_META.medium.chart
                    : RISK_META.low.chart
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RollingOriginChart({ folds }: { folds: RollingOriginFold[] }) {
  const data = folds.map((fold) => ({
    ...fold,
    label: formatShortDate(fold.snapshot_date),
    roc_pct: fold.roc_auc === null ? null : Number((fold.roc_auc * 100).toFixed(2)),
    pr_pct: fold.pr_auc === null ? null : Number((fold.pr_auc * 100).toFixed(2)),
  }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_STYLE} />
        <YAxis
          yAxisId="roc"
          domain={["dataMin - 3", "dataMax + 3"]}
          tickFormatter={(value) => `${value}%`}
          width={46}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <YAxis
          yAxisId="pr"
          orientation="right"
          domain={[0, "dataMax + 6"]}
          tickFormatter={(value) => `${value}%`}
          width={42}
          tickLine={false}
          axisLine={false}
          tick={AXIS_STYLE}
        />
        <Tooltip
          content={({ active, payload, label }) => (
            <ChartTooltip
              active={active}
              payload={payload as any}
              label={`Fold ${label}`}
              rows={[
                { label: "ROC-AUC", value: (p) => formatPercent(p.roc_auc), color: BRAND.teal },
                { label: "PR-AUC", value: (p) => formatPercent(p.pr_auc), color: "var(--color-chart-amber)" },
                { label: "Brier", value: (p) => Number(p.brier_score ?? 0).toFixed(4) },
                { label: "Train rows", value: (p) => formatNumber(p.train_rows) },
                { label: "Test rows", value: (p) => formatNumber(p.test_rows) },
                { label: "Precision", value: (p) => formatPercent(p.precision) },
                { label: "Recall", value: (p) => formatPercent(p.recall) },
              ]}
            />
          )}
        />
        <Legend
          wrapperStyle={{ fontSize: 11 }}
          formatter={(value) => <span className="text-ink-500">{value}</span>}
        />
        <Line
          yAxisId="roc"
          type="monotone"
          dataKey="roc_pct"
          name="ROC-AUC (left)"
          stroke={BRAND.teal}
          strokeWidth={2.5}
          dot={{ r: 3.5, fill: BRAND.teal }}
        />
        <Line
          yAxisId="pr"
          type="monotone"
          dataKey="pr_pct"
          name="PR-AUC (right)"
          stroke="var(--color-chart-amber)"
          strokeWidth={2.5}
          dot={{ r: 3.5, fill: "var(--color-chart-amber)" }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export const CHART_COLORS = {
  teal: BRAND.teal,
  amber: "var(--color-chart-amber)",
  rose: RISK_META.high.chart,
  slate: "var(--color-chart-muted)",
  ink: BRAND.ink,
};

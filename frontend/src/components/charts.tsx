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
  AccountHistoryRow,
  DriftFeatureRow,
  DriftMonthRow,
  ExplanationReason,
  HistoryMonth,
  MonthlyRow,
  RenewalBucket,
  RiskValueMatrixResponse,
  RollingOriginFold,
  SegmentRow,
  ThresholdGridPoint,
} from "../lib/api";
import {
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatShortDate,
  humanizeFeature,
} from "../lib/format";

export const CHART_COLORS = {
  primary: "var(--av-chart-1)",
  secondary: "var(--av-chart-2)",
  amber: "var(--av-chart-3)",
  rose: "var(--av-chart-4)",
  emerald: "var(--av-chart-5)",
  neutral: "var(--av-chart-neutral)",
  grid: "var(--av-chart-grid)",
  axis: "var(--av-chart-axis)",
  high: "var(--av-chart-4)",
  medium: "var(--av-chart-3)",
  low: "var(--av-chart-5)",
};

const AXIS_TICK = { fill: "var(--av-chart-axis)", fontSize: 12 };
const TOOLTIP_STYLE = {
  backgroundColor: "var(--av-chart-tooltip-bg)",
  border: "1px solid var(--av-chart-tooltip-border)",
  borderRadius: "10px",
  fontSize: "12px",
  color: "var(--av-text-primary)",
  boxShadow: "var(--av-shadow-pop)",
};
const TOOLTIP_LABEL_STYLE = { color: "var(--av-text-primary)", fontWeight: 600, marginBottom: 4 };
const LEGEND_STYLE = { fontSize: 12, color: "var(--av-text-secondary)" };

function bounds(height: number) {
  return { width: "100%" as const, height };
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

export function MrrAtRiskChart({ months, height = 300 }: { months: HistoryMonth[]; height?: number }) {
  const data = months.map((month) => ({
    label: formatShortDate(month.snapshot_date),
    fullDate: month.snapshot_date,
    low_mrr: month.low_mrr,
    medium_mrr: month.medium_mrr,
    high_mrr: month.high_mrr,
    total_mrr: month.mrr,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(value: number) => `$${Math.round(value / 1000)}K`}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          itemStyle={{ color: "var(--av-text-primary)" }}
          formatter={(value: any, name: any) => [formatCurrency(Number(value)), name]}
        />
        <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
        <Area
          type="monotone"
          dataKey="low_mrr"
          stackId="1"
          name="Low risk MRR"
          stroke={CHART_COLORS.low}
          fill={CHART_COLORS.low}
          fillOpacity={0.14}
          strokeWidth={1.75}
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="medium_mrr"
          stackId="1"
          name="Medium risk MRR"
          stroke={CHART_COLORS.medium}
          fill={CHART_COLORS.medium}
          fillOpacity={0.2}
          strokeWidth={1.75}
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="high_mrr"
          stackId="1"
          name="High risk MRR"
          stroke={CHART_COLORS.high}
          fill={CHART_COLORS.high}
          fillOpacity={0.22}
          strokeWidth={1.75}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function RenewalCalendarChart({
  months,
  height = 280,
}: {
  months: RenewalBucket[];
  height?: number;
}) {
  const data = months.map((month) => ({
    label: month.month_label.replace(" 20", " '"),
    low: month.low_risk_mrr,
    medium: month.medium_risk_mrr,
    high: month.high_risk_mrr,
    accounts: month.accounts,
    mrr: month.mrr,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={0} angle={-25} height={44} textAnchor="end" />
        <YAxis
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(value: number) => `$${Math.round(value / 1000)}K`}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value: any, name: any) => [formatCurrency(Number(value)), name]}
        />
        <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
        <Bar dataKey="low" stackId="mrr" name="Low risk" fill={CHART_COLORS.low} fillOpacity={0.35} isAnimationActive={false} />
        <Bar dataKey="medium" stackId="mrr" name="Medium risk" fill={CHART_COLORS.medium} fillOpacity={0.65} isAnimationActive={false} />
        <Bar dataKey="high" stackId="mrr" name="High risk" fill={CHART_COLORS.high} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RiskValueMatrixChart({
  data,
  height = 320,
}: {
  data: RiskValueMatrixResponse;
  height?: number;
}) {
  const points = data.cells.map((cell) => ({
    x: cell.prob_bin_index,
    y: cell.mrr_tier_index,
    z: Math.max(cell.accounts, 1),
    accounts: cell.accounts,
    mrr: cell.mrr,
    avgProb: cell.average_probability ?? 0,
    highRisk: cell.high_risk_accounts,
    probBin: cell.prob_bin,
    mrrTier: cell.mrr_tier,
  }));
  const maxAccounts = Math.max(...points.map((point) => point.accounts), 1);
  return (
    <ResponsiveContainer {...bounds(height)}>
      <ScatterChart margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} />
        <XAxis
          type="number"
          dataKey="x"
          domain={[-0.5, data.probability_bins.length - 0.5]}
          ticks={data.probability_bins.map((_, index) => index)}
          tickFormatter={(value: number) => data.probability_bins[value] ?? ""}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          name="Probability bin"
        />
        <YAxis
          type="number"
          dataKey="y"
          domain={[-0.5, data.mrr_tiers.length - 0.5]}
          ticks={data.mrr_tiers.map((_, index) => index)}
          tickFormatter={(value: number) => data.mrr_tiers[value] ?? ""}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={72}
          name="MRR tier"
        />
        <ZAxis type="number" dataKey="z" range={[60, 620]} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          cursor={{ strokeDasharray: "3 3", stroke: "var(--av-border-strong)" }}
          formatter={(_value: any, _name: any, item: any) => {
            const p = item?.payload ?? {};
            return [
              `${formatNumber(p.accounts)} accounts · ${formatCompactCurrency(p.mrr)} MRR · avg ${formatPercent(p.avgProb)}`,
              `${p.probBin} × ${p.mrrTier}`,
            ];
          }}
        />
        <Scatter data={points} isAnimationActive={false}>
          {points.map((point) => (
            <Cell
              key={`${point.x}-${point.y}`}
              fill={CHART_COLORS.primary}
              fillOpacity={0.16 + 0.55 * (point.accounts / maxAccounts)}
              stroke={CHART_COLORS.primary}
            />
          ))}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
  );
}

export function SegmentChurnChart({ rows, height = 260 }: { rows: SegmentRow[]; height?: number }) {
  const data = rows.map((row) => ({
    label: row.segment.replace(/_/g, " "),
    observed_churn_rate: row.observed_churn_rate,
    mean_probability: row.mean_probability,
    accounts: row.accounts,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
        <XAxis
          type="number"
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          tickFormatter={(value: number) => `${(value * 100).toFixed(0)}%`}
        />
        <YAxis
          type="category"
          dataKey="label"
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={96}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value: any, name: any) => [formatPercent(Number(value)), name]}
        />
        <Bar
          dataKey="observed_churn_rate"
          name="Observed churn"
          fill={CHART_COLORS.primary}
          radius={[0, 4, 4, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* -------------------------------------------------------------------------- */
/* Account 360                                                                */
/* -------------------------------------------------------------------------- */

export function RiskTrendChart({
  snapshots,
  threshold,
  height = 280,
}: {
  snapshots: AccountHistoryRow[];
  threshold: number;
  height?: number;
}) {
  const data = snapshots.map((snapshot) => ({
    label: formatShortDate(snapshot.snapshot_date),
    probability: Number((snapshot.churn_probability * 100).toFixed(2)),
    band: snapshot.risk_band,
    date: snapshot.snapshot_date,
  }));
  const maxProb = Math.max(20, Math.ceil(Math.max(...data.map((d) => d.probability), 0) / 10) * 10 + 6);
  return (
    <ResponsiveContainer {...bounds(height)}>
      <LineChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis
          domain={[0, maxProb]}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(value: number) => `${value}%`}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value: any) => [`${Number(value).toFixed(1)}%`, "Churn probability"]}
        />
        <ReferenceLine
          y={Number((threshold * 100).toFixed(2))}
          stroke={CHART_COLORS.rose}
          strokeDasharray="5 4"
          label={{
            value: `Threshold ${(threshold * 100).toFixed(1)}%`,
            position: "insideTopRight",
            fill: "var(--av-text-tertiary)",
            fontSize: 11,
          }}
        />
        <Line
          type="monotone"
          dataKey="probability"
          stroke={CHART_COLORS.primary}
          strokeWidth={2}
          isAnimationActive={false}
          dot={(props: any) => {
            const band = props.payload?.band as string | undefined;
            const color =
              band === "high"
                ? CHART_COLORS.high
                : band === "medium"
                  ? CHART_COLORS.medium
                  : CHART_COLORS.low;
            return (
              <circle
                key={`${props.index}-${props.cx}-${props.cy}`}
                cx={props.cx}
                cy={props.cy}
                r={4}
                fill={color}
                stroke="var(--av-bg-surface)"
                strokeWidth={1.5}
              />
            );
          }}
          activeDot={{ r: 6 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function AccountSignalsChart({
  snapshots,
  height = 240,
}: {
  snapshots: AccountHistoryRow[];
  height?: number;
}) {
  const data = snapshots.map((snapshot) => ({
    label: formatShortDate(snapshot.snapshot_date),
    active_days: snapshot.active_days_30d ?? 0,
    logins: snapshot.logins_30d ?? 0,
  }));
  const loginsMax = Math.max(20, Math.ceil(Math.max(...data.map((d) => d.logins), 0) / 20) * 20 + 10);
  return (
    <ResponsiveContainer {...bounds(height)}>
      <ComposedChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis yAxisId="left" domain={[0, 30]} tick={AXIS_TICK} tickLine={false} axisLine={false} width={34} />
        <YAxis
          yAxisId="right"
          orientation="right"
          domain={[0, loginsMax]}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={34}
        />
        <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
        <Area
          yAxisId="left"
          type="monotone"
          dataKey="active_days"
          name="Active days (left)"
          stroke={CHART_COLORS.primary}
          fill={CHART_COLORS.primary}
          fillOpacity={0.12}
          strokeWidth={1.75}
          isAnimationActive={false}
        />
        <Line
          yAxisId="right"
          type="monotone"
          dataKey="logins"
          name="Logins (right)"
          stroke={CHART_COLORS.secondary}
          strokeWidth={1.75}
          dot={{ r: 3 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function DriverBarsChart({
  reasons,
  height = 280,
}: {
  reasons: ExplanationReason[];
  height?: number;
}) {
  const data = reasons.map((reason) => ({
    label: humanizeFeature(reason.feature),
    points: Number((reason.contribution * 100).toFixed(2)),
    feature: reason.feature,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
        <XAxis
          type="number"
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          tickFormatter={(value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)} pp`}
        />
        <YAxis
          type="category"
          dataKey="label"
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={190}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value: any) => [`${Number(value) > 0 ? "+" : ""}${Number(value).toFixed(1)} pts`, "Contribution"]}
        />
        <ReferenceLine x={0} stroke="var(--av-border-strong)" />
        <Bar dataKey="points" name="Contribution" radius={[0, 4, 4, 0]} isAnimationActive={false}>
          {data.map((entry) => (
            <Cell
              key={entry.feature}
              fill={entry.points >= 0 ? CHART_COLORS.rose : CHART_COLORS.emerald}
              fillOpacity={0.85}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/* -------------------------------------------------------------------------- */
/* Model Lab                                                                  */
/* -------------------------------------------------------------------------- */

export function CalibrationChart({
  points,
  height = 260,
}: {
  points: Array<{ mean_predicted: number; observed_rate: number }>;
  height?: number;
}) {
  const maxValue = Math.max(0.2, ...points.map((p) => Math.max(p.mean_predicted, p.observed_rate)));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <ComposedChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} />
        <XAxis
          type="number"
          dataKey="mean_predicted"
          domain={[0, maxValue]}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          tickFormatter={(value: number) => `${(value * 100).toFixed(0)}%`}
          name="Mean predicted"
        />
        <YAxis
          type="number"
          domain={[0, maxValue]}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(value: number) => `${(value * 100).toFixed(0)}%`}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value: any, name: any) => [formatPercent(Number(value)), name]}
        />
        <Line
          type="monotone"
          dataKey="observed_rate"
          name="Observed churn rate"
          stroke={CHART_COLORS.primary}
          strokeWidth={2}
          dot={{ r: 3 }}
          isAnimationActive={false}
        />
        <Line
          type="linear"
          dataKey="mean_predicted"
          name="Perfect calibration"
          stroke={CHART_COLORS.neutral}
          strokeDasharray="4 4"
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function MonthlyStabilityChart({ rows, height = 240 }: { rows: MonthlyRow[]; height?: number }) {
  const data = rows.map((row) => ({
    label: formatShortDate(row.snapshot_date),
    roc_auc: row.roc_auc,
    pr_auc: row.pr_auc,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis yAxisId="roc" domain={[0.5, 1]} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
        <YAxis yAxisId="pr" orientation="right" domain={[0, 0.5]} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
        <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} formatter={(value: any) => Number(value).toFixed(3)} />
        <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
        <Line yAxisId="roc" type="monotone" dataKey="roc_auc" name="ROC-AUC (left)" stroke={CHART_COLORS.primary} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
        <Line yAxisId="pr" type="monotone" dataKey="pr_auc" name="PR-AUC (right)" stroke={CHART_COLORS.secondary} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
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
  const rows = grid.map((point) => ({
    threshold: Number((point.threshold * 100).toFixed(2)),
    val_precision: point.val_precision,
    val_recall: point.val_recall,
    val_contact_rate: point.val_contact_rate,
    val_expected_cost: point.val_expected_cost,
  }));
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div>
        <p className="mb-2 text-xs font-medium text-ink-2">Validation precision, recall &amp; contact rate</p>
        <ResponsiveContainer {...bounds(250)}>
          <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis
              dataKey="threshold"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `${value}%`}
              type="number"
              domain={["dataMin", "dataMax"]}
            />
            <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} tickFormatter={(value: number) => `${(value * 100).toFixed(0)}%`} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelStyle={TOOLTIP_LABEL_STYLE}
              labelFormatter={(label: any) => `Threshold ${label}%`}
              formatter={(value: any, name: any) => [formatPercent(Number(value)), name]}
            />
            <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
            <ReferenceLine x={Number((optimalThreshold * 100).toFixed(2))} stroke={CHART_COLORS.rose} strokeDasharray="4 4" />
            <ReferenceLine x={Number((capacityThreshold * 100).toFixed(2))} stroke={CHART_COLORS.amber} strokeDasharray="4 4" />
            <Line type="monotone" dataKey="val_precision" name="Precision" stroke={CHART_COLORS.primary} strokeWidth={1.75} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="val_recall" name="Recall" stroke={CHART_COLORS.secondary} strokeWidth={1.75} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="val_contact_rate" name="Contact rate" stroke={CHART_COLORS.neutral} strokeWidth={1.75} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-ink-2">Validation expected cost</p>
        <ResponsiveContainer {...bounds(250)}>
          <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis
              dataKey="threshold"
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `${value}%`}
              type="number"
              domain={["dataMin", "dataMax"]}
            />
            <YAxis
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              width={54}
              tickFormatter={(value: number) => `$${Math.round(value / 1000)}K`}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelStyle={TOOLTIP_LABEL_STYLE}
              labelFormatter={(label: any) => `Threshold ${label}%`}
              formatter={(value: any) => [formatCurrency(Number(value)), "Expected cost"]}
            />
            <ReferenceLine x={Number((optimalThreshold * 100).toFixed(2))} stroke={CHART_COLORS.rose} strokeDasharray="4 4" />
            <Area
              type="monotone"
              dataKey="val_expected_cost"
              name="Expected cost"
              stroke={CHART_COLORS.amber}
              fill={CHART_COLORS.amber}
              fillOpacity={0.14}
              strokeWidth={1.75}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function HorizontalBarChart({
  rows,
  color = CHART_COLORS.primary,
  height = 300,
  valueFormatter = (value: number) => Number(value).toFixed(3),
  labelWidth = 180,
}: {
  rows: Array<{ label: string; value: number }>;
  color?: string;
  height?: number;
  valueFormatter?: (value: number) => string;
  labelWidth?: number;
}) {
  return (
    <ResponsiveContainer {...bounds(height)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
        <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(value: number) => valueFormatter(value)} />
        <YAxis type="category" dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} width={labelWidth} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          cursor={{ fill: "var(--av-bg-subtle)" }}
          formatter={(value: any) => [valueFormatter(Number(value)), "Value"]}
        />
        <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DriftScoreChart({ months, height = 250 }: { months: DriftMonthRow[]; height?: number }) {
  const data = months.map((month) => ({
    label: formatShortDate(month.snapshot_date),
    mean_probability: month.mean_probability,
    observed_churn_rate: month.observed_churn_rate,
    high_risk_share: month.high_risk_share,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={20} />
        <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} tickFormatter={(value: number) => `${(value * 100).toFixed(0)}%`} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value: any, name: any) => [value === null ? "n/a" : formatPercent(Number(value)), name]}
        />
        <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
        <Line type="monotone" dataKey="mean_probability" name="Mean predicted risk" stroke={CHART_COLORS.primary} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line type="monotone" dataKey="observed_churn_rate" name="Observed 60d churn" stroke={CHART_COLORS.rose} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PsiFeatureChart({
  features,
  thresholds,
  height = 320,
}: {
  features: DriftFeatureRow[];
  thresholds: { low_lt: number; moderate_lt: number };
  height?: number;
}) {
  const top = [...features].sort((a, b) => b.psi - a.psi).slice(0, 10);
  const rows = top.map((feature) => ({
    label: humanizeFeature(feature.feature),
    value: feature.psi,
    level: feature.drift_level,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} horizontal={false} />
        <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} width={180} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value: any) => [Number(value).toFixed(3), "PSI"]}
        />
        <ReferenceLine x={thresholds.low_lt} stroke={CHART_COLORS.amber} strokeDasharray="4 4" />
        <ReferenceLine x={thresholds.moderate_lt} stroke={CHART_COLORS.rose} strokeDasharray="4 4" />
        <Bar dataKey="value" name="PSI" radius={[0, 4, 4, 0]} isAnimationActive={false}>
          {rows.map((row) => (
            <Cell
              key={row.label}
              fill={
                row.level === "high"
                  ? CHART_COLORS.rose
                  : row.level === "moderate"
                    ? CHART_COLORS.amber
                    : CHART_COLORS.primary
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RollingOriginChart({ folds, height = 240 }: { folds: RollingOriginFold[]; height?: number }) {
  const data = folds.map((fold) => ({
    label: formatShortDate(fold.snapshot_date),
    roc_auc: fold.roc_auc,
    pr_auc: fold.pr_auc,
  }));
  return (
    <ResponsiveContainer {...bounds(height)}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis yAxisId="roc" domain={[0.5, 1]} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
        <YAxis yAxisId="pr" orientation="right" domain={[0, 0.5]} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
        <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} formatter={(value: any) => Number(value).toFixed(3)} />
        <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
        <Line yAxisId="roc" type="monotone" dataKey="roc_auc" name="ROC-AUC (left)" stroke={CHART_COLORS.primary} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
        <Line yAxisId="pr" type="monotone" dataKey="pr_auc" name="PR-AUC (right)" stroke={CHART_COLORS.secondary} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

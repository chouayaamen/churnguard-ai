import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  BookOpen,
  Database,
  FlaskConical,
  Gauge,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  CalibrationChart,
  DriverBarsChart,
  DriftScoreChart,
  GlobalImportanceChart,
  MonthlyStabilityChart,
  PsiFeatureChart,
  RollingOriginChart,
  ThresholdCurveCharts,
} from "../components/charts";
import {
  Badge,
  Card,
  ErrorState,
  InfoNote,
  RangeField,
  RiskPill,
  SectionHeading,
  SelectField,
  Skeleton,
  StatTile,
  Tabs,
} from "../components/ui";
import {
  API_DOCS_URL,
  apiGet,
  type DatasetOverview,
  type ExplainReport,
  type ModelDriftResponse,
  type ModelInfo,
  type ModelingReport,
  type RiskBand,
  type RollingOriginBacktest,
  type ThresholdAnalysis,
} from "../lib/api";
import {
  BRAND,
  RISK_META,
  cn,
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatShortDate,
  titleCase,
} from "../lib/format";

const MODEL_LABELS: Record<string, string> = {
  dummy_prior: "Dummy (prior)",
  logistic_regression: "Logistic Regression",
  hist_gradient_boosting: "HistGradientBoosting",
};

const TAB_ITEMS = [
  { id: "performance", label: "Performance", icon: <BarChart3 className="h-3.5 w-3.5" /> },
  { id: "threshold", label: "Threshold Lab", icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
  { id: "explainability", label: "Explainability", icon: <Sparkles className="h-3.5 w-3.5" /> },
  { id: "monitoring", label: "Monitoring & Drift", icon: <Activity className="h-3.5 w-3.5" /> },
  { id: "data", label: "Data & Pipeline", icon: <Database className="h-3.5 w-3.5" /> },
  { id: "limitations", label: "Limitations", icon: <TriangleAlert className="h-3.5 w-3.5" /> },
];

function modelLabel(name: string): string {
  return MODEL_LABELS[name] ?? titleCase(name);
}

function RollingOriginCard({ backtest }: { backtest?: RollingOriginBacktest }) {
  const summary = backtest?.summary ?? null;
  const folds = backtest?.folds ?? [];
  return (
    <Card>
      <SectionHeading
        title="Rolling-Origin Walk-Forward Backtest"
        subtitle={
          summary
            ? summary.method
            : backtest?.note ?? "No rolling-origin folds were reported in the modeling artifact."
        }
        action={
          <Badge tone={summary ? "teal" : "neutral"}>
            {summary ? `${summary.n_folds} monthly folds` : "Not available"}
          </Badge>
        }
      />
      {!summary ? (
        <InfoNote>
          {backtest?.note ??
            "Rolling-origin results are not available. Re-run churnguard-train to generate them."}
        </InfoNote>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <StatTile
              label="Mean ROC-AUC"
              value={formatPercent(summary.mean_roc_auc)}
              sub="across test-period folds"
              tone="teal"
            />
            <StatTile label="Mean PR-AUC" value={formatPercent(summary.mean_pr_auc)} tone="amber" />
            <StatTile
              label="Mean Brier"
              value={summary.mean_brier_score?.toFixed(4) ?? "—"}
            />
            <StatTile label="Mean precision" value={formatPercent(summary.mean_precision)} />
            <StatTile label="Mean recall" value={formatPercent(summary.mean_recall)} />
            <StatTile label="Mean F1" value={formatPercent(summary.mean_f1)} />
          </div>
          <div className="mt-4">
            <RollingOriginChart folds={folds} />
          </div>
          <div className="scroll-thin mt-3 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Test month</th>
                  <th className="px-3 py-2 text-right font-semibold">Train rows</th>
                  <th className="px-3 py-2 text-right font-semibold">Test rows</th>
                  <th className="px-3 py-2 text-right font-semibold">ROC-AUC</th>
                  <th className="px-3 py-2 text-right font-semibold">PR-AUC</th>
                  <th className="px-3 py-2 text-right font-semibold">Brier</th>
                  <th className="px-3 py-2 text-right font-semibold">Precision</th>
                  <th className="px-3 py-2 text-right font-semibold">Recall</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {folds.map((fold) => (
                  <tr key={fold.snapshot_date} className="bg-surface">
                    <td className="px-3 py-2 font-medium text-ink-900">
                      {formatShortDate(fold.snapshot_date)}
                    </td>
                    <td className="px-3 py-2 text-right tabular text-ink-700">
                      {formatNumber(fold.train_rows)}
                    </td>
                    <td className="px-3 py-2 text-right tabular text-ink-700">
                      {formatNumber(fold.test_rows)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular text-ink-950">
                      {formatPercent(fold.roc_auc)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular text-ink-950">
                      {formatPercent(fold.pr_auc)}
                    </td>
                    <td className="px-3 py-2 text-right tabular text-ink-700">
                      {fold.brier_score === null ? "—" : fold.brier_score.toFixed(4)}
                    </td>
                    <td className="px-3 py-2 text-right tabular text-ink-700">
                      {formatPercent(fold.precision)}
                    </td>
                    <td className="px-3 py-2 text-right tabular text-ink-700">
                      {formatPercent(fold.recall)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
            Each fold trains a fresh copy of the regularized pipeline on all observed history up to 61
            days before the test month, then scores that month with the fixed validation-derived
            threshold. Walk-forward folds use more recent training data than the single train split,
            so the fold average can differ from the static test-split result above.
          </p>
        </>
      )}
    </Card>
  );
}

function PerformanceTab({ report }: { report: ModelingReport }) {
  const comparisonRows = Object.entries(report.model_comparison).map(([name, metrics]) => ({
    name,
    display: modelLabel(name),
    trainRoc: metrics.train.roc_auc ?? 0,
    trainPr: metrics.train.pr_auc ?? 0,
    valRoc: metrics.validation.roc_auc ?? 0,
    valPr: metrics.validation.pr_auc ?? 0,
    valBrier: metrics.validation.brier_score ?? 0,
    selected: name === report.selected_model.name,
  }));
  const chartData = comparisonRows.map((row) => ({
    name: row.display.split(" ")[0],
    fullName: row.display,
    train_pr: Number((row.trainPr * 100).toFixed(2)),
    val_pr: Number((row.valPr * 100).toFixed(2)),
    val_roc: Number((row.valRoc * 100).toFixed(2)),
    selected: row.selected,
  }));
  const selectedTest = report.test_metrics;
  const threshold = Number(report.threshold_metrics.decision_threshold ?? 0);
  const optimal = report.threshold_metrics.cost_optimal ?? {};
  const capacity = report.threshold_metrics.capacity_threshold ?? 0;
  const training = report.model_comparison[report.selected_model.name]?.train;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile label="Selected model" value={modelLabel(report.selected_model.name)} sub={`Selected on validation PR-AUC (${report.selected_model.selection_metric})`} tone="teal" />
        <StatTile label="Decision threshold" value={formatPercent(threshold)} sub="Validation-derived cost-optimal cutoff" />
        <StatTile label="Test ROC-AUC" value={formatPercent(selectedTest.roc_auc)} sub={`Validation ${formatPercent(report.validation_metrics.roc_auc)}`} tone="teal" />
        <StatTile label="Test PR-AUC" value={formatPercent(selectedTest.pr_auc)} sub={`Base churn rate ${formatPercent(selectedTest.churn_rate)} · ${((selectedTest.pr_auc ?? 0) / Math.max(selectedTest.churn_rate ?? 0.01, 0.0001)).toFixed(1)}× lift`} tone="amber" />
        <StatTile label="Top-5% ranking lift" value={`${report.test_top_k_summary.lift_vs_base_rate.toFixed(2)}×`} sub={`Precision ${formatPercent(report.test_top_k_summary.precision_at_k)} · Recall ${formatPercent(report.test_top_k_summary.recall_at_k)}`} tone="emerald" />
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <SectionHeading
            title="Candidate Model Comparison"
            subtitle="All candidates fitted on the chronological train split and compared on validation. The test split was evaluated once for the selected model."
            action={<Badge tone="teal">Selection metric: validation PR-AUC</Badge>}
          />
          <div className="scroll-thin mb-4 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Model</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Train ROC</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Train PR</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Val ROC</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Val PR</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Val Brier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {comparisonRows.map((row) => (
                  <tr key={row.name} className={row.selected ? "bg-brand-50/50" : "bg-surface"}>
                    <td className="px-3 py-2.5 font-medium text-ink-900">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {row.display}
                        {row.selected && <Badge tone="teal">Selected</Badge>}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{formatPercent(row.trainRoc)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{formatPercent(row.trainPr)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{formatPercent(row.valRoc)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular text-ink-950">{formatPercent(row.valPr)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{row.valBrier.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-chart-grid)" />
              <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }} />
              <YAxis tickFormatter={(value) => `${value}%`} width={42} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }} />
              <Tooltip
                cursor={{ fill: "var(--color-chart-cursor)" }}
                content={({ active, payload }: any) => {
                  if (!active || !payload || !payload.length) return null;
                  const point = payload[0].payload;
                  return (
                    <div className="rounded-xl border border-line bg-surface/95 px-3 py-2.5 text-xs shadow-pop">
                      <p className="mb-1.5 font-semibold text-ink-950">{point.fullName}</p>
                      {[
                        ["Train PR-AUC", point.train_pr],
                        ["Validation PR-AUC", point.val_pr],
                        ["Validation ROC-AUC", point.val_roc],
                      ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-5">
                          <span className="text-ink-500">{label}</span>
                          <span className="font-medium tabular text-ink-950">{Number(value).toFixed(2)}%</span>
                        </div>
                      ))}
                    </div>
                  );
                }}
              />
              <Bar dataKey="train_pr" name="Train PR-AUC" fill="var(--color-chart-muted)" radius={[4, 4, 0, 0]} barSize={22}>
                {chartData.map((entry) => (
                  <Cell key={entry.fullName} fill={entry.selected ? "var(--color-chart-teal-strong)" : "var(--color-chart-muted)"} />
                ))}
              </Bar>
              <Bar dataKey="val_pr" name="Validation PR-AUC" fill="var(--color-chart-teal)" radius={[4, 4, 0, 0]} barSize={22}>
                {chartData.map((entry) => (
                  <Cell key={entry.fullName} fill={entry.selected ? BRAND.teal : "var(--color-chart-teal-soft)"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500">
            Note: HistGradientBoosting is deliberately regularized (small trees, minimum 200 rows per
            leaf, strong L2) to narrow the original train/validation PR-AUC gap (0.649 vs 0.119) to
            train {formatPercent(training?.pr_auc)} vs validation{" "}
            {formatPercent(report.validation_metrics.pr_auc)}. It is selected by validation PR-AUC
            ({formatPercent(report.validation_metrics.pr_auc)} vs{" "}
            {formatPercent(report.model_comparison.logistic_regression?.validation.pr_auc)} for
            Logistic Regression). Logistic Regression still has higher validation ROC-AUC (
            {formatPercent(report.model_comparison.logistic_regression?.validation.roc_auc)}) and a
            slightly better Brier score, so this trade-off is documented in the model card.
          </p>
        </Card>

        <div className="space-y-5 xl:col-span-5">
          <Card>
            <SectionHeading
              title="Test Performance at Validation Threshold"
              subtitle={`Selected model: ${modelLabel(report.selected_model.name)} · test rows ${formatNumber(selectedTest.rows)} · test positives ${formatNumber(selectedTest.positives)}`}
              action={<Badge tone="rose">Evaluated once</Badge>}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <StatTile label="ROC-AUC" value={formatPercent(selectedTest.roc_auc)} tone="teal" />
              <StatTile label="PR-AUC" value={formatPercent(selectedTest.pr_auc)} tone="amber" />
              <StatTile label="Brier score" value={selectedTest.brier_score?.toFixed(4) ?? "—"} />
              <StatTile label="Precision" value={formatPercent(selectedTest.precision)} />
              <StatTile label="Recall" value={formatPercent(selectedTest.recall)} />
              <StatTile label="F1" value={formatPercent(selectedTest.f1)} />
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
              At threshold {formatPercent(threshold)}: {formatNumber(selectedTest.predicted_positive_rate * selectedTest.rows)} accounts
              predicted positive ({formatPercent(selectedTest.predicted_positive_rate)} contact rate);{" "}
              {formatNumber(selectedTest.confusion_matrix.true_positive)} true positives and{" "}
              {formatNumber(selectedTest.confusion_matrix.false_positive)} false positives.
            </p>
          </Card>
          <Card>
            <SectionHeading title="Confusion Matrix (Test)" subtitle={`Threshold ${formatPercent(threshold)}`} />
            <div className="grid grid-cols-2 gap-3">
              <StatTile label="True negative" value={formatNumber(selectedTest.confusion_matrix.true_negative)} tone="emerald" />
              <StatTile label="False positive" value={formatNumber(selectedTest.confusion_matrix.false_positive)} tone="amber" />
              <StatTile label="False negative" value={formatNumber(selectedTest.confusion_matrix.false_negative)} tone="rose" />
              <StatTile label="True positive" value={formatNumber(selectedTest.confusion_matrix.true_positive)} tone="teal" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-ink-500">
              <span>Test positives: {formatNumber(selectedTest.positives)}</span>
              <span>Test churn rate: {formatPercent(selectedTest.churn_rate)}</span>
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <SectionHeading
            title="Calibration Curve"
            subtitle="Mean predicted risk vs observed churn rate on test (quantile bins). The dashed line is perfect calibration."
          />
          {selectedTest.calibration_curve.length > 0 ? (
            <CalibrationChart points={selectedTest.calibration_curve} />
          ) : (
            <p className="py-8 text-center text-xs text-ink-500">Calibration data not available.</p>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
            The lowest-risk bins contain very few or zero observed churners in the test split, so
            their observed rates are noisy; higher-risk bins track more closely. Treat probabilities
            as ranking signals and recalibrate before operational use.
          </p>
        </Card>
        <Card className="xl:col-span-7">
          <SectionHeading
            title="Temporal Stability on Test Months"
            subtitle="Monthly discrimination at the validation threshold. Test months were not used to select the model or threshold."
            action={<Badge tone="neutral">{report.temporal_stability.test_by_month.length} months</Badge>}
          />
          <MonthlyStabilityChart rows={report.temporal_stability.test_by_month} />
        </Card>
      </div>

      <RollingOriginCard backtest={report.rolling_origin_backtest} />

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <SectionHeading
            title="Cost-Optimal Threshold Policy (Validation)"
            subtitle="Illustrative business costs; thresholds are selected on validation data only."
            action={<Badge tone="violet">Illustrative costs</Badge>}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <StatTile label="Cost-optimal threshold" value={formatPercent(threshold)} sub={`E[cost] $${formatNumber(optimal.expected_cost ?? 0)} on validation`} tone="rose" />
            <StatTile label="Capacity reference threshold" value={formatPercent(capacity)} sub={`Top ${formatPercent((report.threshold_metrics.capacity_fraction ?? 0.05) * 100, 0)} of validation scores`} tone="teal" />
            <StatTile label="Validation precision" value={formatPercent(report.validation_metrics.precision)} />
            <StatTile label="Validation recall" value={formatPercent(report.validation_metrics.recall)} />
            <StatTile label="Validation contact rate" value={formatPercent(report.validation_metrics.predicted_positive_rate)} />
            <StatTile label="Validation F1" value={formatPercent(report.validation_metrics.f1)} />
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
            Cost assumptions: missed churner ${formatNumber(report.threshold_policy.cost_assumptions?.cost_false_negative ?? 0)} vs
            outreach contact ${formatNumber(report.threshold_policy.cost_assumptions?.cost_false_positive ?? 0)}. Test metrics at the
            capacity reference threshold: precision {formatPercent(report.test_capacity_threshold_metrics.precision)}, recall{" "}
            {formatPercent(report.test_capacity_threshold_metrics.recall)}, contact rate{" "}
            {formatPercent(report.test_capacity_threshold_metrics.predicted_positive_rate)}.
          </p>
        </Card>
        <Card className="lg:col-span-7">
          <SectionHeading
            title="Test Risk Bands & Top-5% Ranking"
            subtitle="Validation-derived risk bands and ranking metrics on the held-out test split."
          />
          <div className="grid gap-3 sm:grid-cols-3">
            {(["high", "medium", "low"] as RiskBand[]).map((band) => {
              const summary = report.test_risk_band_summary[band];
              return (
                <div key={band} className="rounded-xl border border-line bg-surface p-3.5">
                  <div className="flex items-center justify-between">
                    <RiskPill band={band} />
                    <span className="text-[11px] text-ink-500">{formatNumber(summary?.predicted_accounts ?? 0)} accts</span>
                  </div>
                  <p className="mt-2.5 text-2xl font-semibold tabular text-ink-950">
                    {formatPercent(summary?.actual_churn_rate ?? null)}
                  </p>
                  <p className="text-[11px] text-ink-500">actual churn rate on test</p>
                </div>
              );
            })}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <StatTile label="Top-k share" value={formatPercent(report.test_top_k_summary.k_fraction * 100, 0)} sub={`${formatNumber(report.test_top_k_summary.k)} accounts`} />
            <StatTile label="Positives captured" value={`${formatNumber(report.test_top_k_summary.positives_captured)} / ${formatNumber(report.test_top_k_summary.total_positives)}`} />
            <StatTile label="Precision @ k" value={formatPercent(report.test_top_k_summary.precision_at_k)} tone="teal" />
            <StatTile label="Lift vs base rate" value={`${report.test_top_k_summary.lift_vs_base_rate.toFixed(2)}×`} tone="emerald" />
          </div>
        </Card>
      </div>
    </div>
  );
}

function ThresholdTab({ defaultThreshold }: { defaultThreshold: number }) {
  const [costFn, setCostFn] = useState(2400);
  const [costFp, setCostFp] = useState(150);
  const [capacity, setCapacity] = useState(0.05);
  const query = useQuery({
    queryKey: ["threshold-analysis", costFn, costFp, capacity],
    queryFn: () =>
      apiGet<ThresholdAnalysis>("/model/threshold-analysis", {
        cost_false_negative: costFn,
        cost_false_positive: costFp,
        capacity_fraction: capacity,
      }),
    placeholderData: (previous) => previous,
  });

  return (
    <div className="space-y-5">
      <Card>
        <SectionHeading
          title="Threshold Economics Simulator"
          subtitle="Adjust the relative cost of a missed churner versus an unnecessary outreach contact and a capacity reference. The curve recalculates from validation and test split predictions on the API."
          action={<Badge tone="violet">Interactive analysis</Badge>}
        />
        <div className="grid gap-5 lg:grid-cols-3">
          <RangeField
            label="Cost of a missed churner (false negative)"
            value={costFn}
            min={500}
            max={5000}
            step={100}
            display={formatCurrency(costFn)}
            onChange={setCostFn}
          />
          <RangeField
            label="Cost of an outreach contact (false positive)"
            value={costFp}
            min={25}
            max={500}
            step={25}
            display={formatCurrency(costFp)}
            onChange={setCostFp}
          />
          <RangeField
            label="Customer Success capacity reference"
            value={capacity}
            min={0.01}
            max={0.2}
            step={0.01}
            display={`Top ${formatPercent(capacity, 0)}`}
            onChange={setCapacity}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-ink-500">
          <Badge tone="neutral">Deployment threshold: {formatPercent(defaultThreshold)}</Badge>
          <span>Thresholds are selected on validation only; test metrics are shown across cutoffs for analysis.</span>
        </div>
      </Card>

      {query.isError ? (
        <ErrorState
          title="Threshold analysis unavailable"
          message={query.error instanceof Error ? query.error.message : "Unknown error"}
          onRetry={() => query.refetch()}
        />
      ) : !query.data ? (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card className="h-[360px]"><Skeleton className="h-full w-full" /></Card>
          <Card className="h-[360px]"><Skeleton className="h-full w-full" /></Card>
        </div>
      ) : (
        (() => {
          const data = query.data;
          return (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatTile
                  label="Cost-optimal threshold"
                  value={formatPercent(data.optimal.threshold)}
                  sub={`Validation expected cost ${formatCurrency(data.optimal.expected_cost)} · contact rate ${formatPercent(data.optimal.validation.predicted_positive_rate)}`}
                  tone="rose"
                />
                <StatTile
                  label="Validation at optimal threshold"
                  value={`${formatPercent(data.optimal.validation.precision)} / ${formatPercent(data.optimal.validation.recall)}`}
                  sub="precision / recall"
                />
                <StatTile
                  label="Test at optimal threshold"
                  value={`${formatPercent(data.optimal.test.precision)} / ${formatPercent(data.optimal.test.recall)}`}
                  sub={`F1 ${formatPercent(data.optimal.test.f1)} · ROC-AUC ${formatPercent(data.optimal.test.roc_auc)} (single cutoff analysis)`}
                  tone="teal"
                />
                <StatTile
                  label="Capacity threshold"
                  value={formatPercent(data.capacity.threshold)}
                  sub={`Top ${formatPercent(data.capacity_fraction * 100, 0)} on validation · test precision ${formatPercent(data.capacity.test.precision)}, recall ${formatPercent(data.capacity.test.recall)}`}
                  tone="teal"
                />
              </div>

              <Card>
                <SectionHeading
                  title="Precision, Recall, Contact Rate & Cost Curves"
                  subtitle="How the trade-off changes as the probability cutoff moves. Validation rows are used to choose cutoffs; test cutoffs are shown for comparison."
                />
                <ThresholdCurveCharts
                  grid={data.grid}
                  optimalThreshold={data.optimal.threshold}
                  capacityThreshold={data.capacity.threshold}
                />
              </Card>

              <div className="grid gap-5 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                  <SectionHeading
                    title="Test Metrics at Selected Cutoffs"
                    subtitle="Reported on the held-out test split for the two validation-selected cutoffs."
                  />
                  <div className="scroll-thin overflow-x-auto rounded-xl border border-line">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Cutoff policy</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Threshold</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Precision</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Recall</th>
                          <th className="px-3 py-2.5 text-right font-semibold">F1</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Contact rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        <tr>
                          <td className="px-3 py-2.5 font-medium text-ink-900">Deployment threshold (fixed policy)</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(defaultThreshold)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.optimal.test.confusion_matrix ? (data.optimal.test.confusion_matrix.true_positive / Math.max(1, data.optimal.test.confusion_matrix.true_positive + data.optimal.test.confusion_matrix.false_positive)) : 0)}</td>
                          <td className="px-3 py-2.5 text-right tabular">—</td>
                          <td className="px-3 py-2.5 text-right tabular">—</td>
                          <td className="px-3 py-2.5 text-right tabular">—</td>
                        </tr>
                        <tr className="bg-rose-50/40">
                          <td className="px-3 py-2.5 font-medium text-ink-900">Cost-optimal for current costs</td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular text-rose-700">{formatPercent(data.optimal.threshold)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.optimal.test.precision)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.optimal.test.recall)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.optimal.test.f1)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.optimal.test.predicted_positive_rate)}</td>
                        </tr>
                        <tr className="bg-brand-50/40">
                          <td className="px-3 py-2.5 font-medium text-ink-900">Capacity reference (top {formatPercent(capacity * 100, 0)})</td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular text-brand-700">{formatPercent(data.capacity.threshold)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.capacity.test.precision)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.capacity.test.recall)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.capacity.test.f1)}</td>
                          <td className="px-3 py-2.5 text-right tabular">{formatPercent(data.capacity.test.predicted_positive_rate)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
                    At the current cost assumptions, the validation cost-optimal threshold is{" "}
                    {formatPercent(data.optimal.threshold)} (contacting ~{formatPercent(data.optimal.validation.predicted_positive_rate)} of
                    accounts). Shifting costs changes both the cutoff and the implied contact volume.
                  </p>
                </Card>
                <Card className="lg:col-span-5">
                  <SectionHeading title="How to Read This" subtitle="Plain-English interpretation for business and technical reviewers." />
                  <ul className="space-y-2.5 text-xs leading-relaxed text-ink-700">
                    <li><span className="font-semibold text-ink-950">Precision</span> — share of contacted accounts that actually churn within 60 days.</li>
                    <li><span className="font-semibold text-ink-950">Recall</span> — share of all actual churners captured by the cutoff.</li>
                    <li><span className="font-semibold text-ink-950">Contact rate</span> — share of all active accounts that would be flagged for outreach.</li>
                    <li><span className="font-semibold text-ink-950">Expected cost</span> — C_FN × false negatives + C_FP × false positives on validation.</li>
                    <li><span className="font-semibold text-ink-950">Capacity reference</span> — the cutoff that flags roughly the top N% of accounts by risk, useful when CS capacity is the binding constraint.</li>
                  </ul>
                  <div className="mt-4">
                    <InfoNote>{data.note}</InfoNote>
                  </div>
                </Card>
              </div>
            </>
          );
        })()
      )}
    </div>
  );
}

function ExplainabilityTab({ explain }: { explain: ExplainReport }) {
  const shapLocals = explain.shap.local_explanations ?? [];
  const [selectedAccountId, setSelectedAccountId] = useState<number>(
    shapLocals[0]?.account_id ?? explain.local_explanations[0]?.account_id ?? 0,
  );
  const selectedShap = shapLocals.find((item) => item.account_id === selectedAccountId) ?? shapLocals[0];
  const selectedOcclusion =
    explain.local_explanations.find((item) => item.account_id === selectedAccountId) ??
    explain.local_explanations[0];
  const segmentation = explain.segmentation;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <SectionHeading
            title="Global SHAP Importance"
            subtitle="Mean absolute SHAP value in log-odds across a test sample. Positive/negative one-hot and missing-indicator contributions are grouped back to original features."
            action={explain.shap.available ? <Badge tone="teal">SHAP available</Badge> : <Badge tone="amber">Unavailable</Badge>}
          />
          {explain.shap.available && explain.shap.global_mean_abs_shap?.length ? (
            <>
              <GlobalImportanceChart rows={explain.shap.global_mean_abs_shap} dataKey="mean_abs_shap_log_odds" color={BRAND.teal} />
              <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{explain.shap.method}</p>
            </>
          ) : (
            <InfoNote>SHAP was not available for this run: {explain.shap.reason ?? "unknown reason"}.</InfoNote>
          )}
        </Card>
        <Card className="xl:col-span-5">
          <SectionHeading
            title="Permutation Importance"
            subtitle="Drop in test-sample ROC-AUC when each feature is randomly shuffled (model-agnostic check)."
          />
          <GlobalImportanceChart
            rows={explain.global_permutation_importance.features}
            dataKey="importance_mean"
            color="var(--color-chart-amber)"
          />
          <p className="mt-2 text-[11px] text-ink-500">
            Sample rows: {formatNumber(explain.global_permutation_importance.sample_rows)} · repeats:{" "}
            {explain.global_permutation_importance.n_repeats}
          </p>
        </Card>
      </div>

      <Card>
        <SectionHeading
          title="Local Account Explanations — SHAP & Occlusion Cross-Check"
          subtitle="Choose one of the highest-risk latest test-snapshot accounts to inspect its top SHAP drivers and an independent probability-scale occlusion cross-check."
          action={
            <Badge tone="neutral">
              {formatShortDate(explain.model.version_label.slice(0, 0) || explain.generated_at_utc.slice(0, 10))}
            </Badge>
          }
        />
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <SelectField
            label="Account"
            value={String(selectedAccountId)}
            onChange={(value) => setSelectedAccountId(Number(value))}
            options={(shapLocals.length ? shapLocals : explain.local_explanations).map((item) => ({
              value: String(item.account_id),
              label: `Account #${item.account_id} · ${formatPercent(item.churn_probability)} risk`,
            }))}
          />
          {selectedShap && (
            <div className="flex items-end">
              <StatTile
                label="Churn probability / band"
                value={<span className="flex flex-wrap items-center gap-2">{formatPercent(selectedShap.churn_probability)} <RiskPill band={selectedShap.risk_band} /></span>}
                sub={`Snapshot ${selectedShap.snapshot_date}`}
                tone={selectedShap.risk_band === "high" ? "rose" : selectedShap.risk_band === "medium" ? "amber" : "emerald"}
              />
            </div>
          )}
          {selectedOcclusion && (
            <div className="flex items-end">
              <StatTile
                label="Occlusion baseline probability"
                value={formatPercent(selectedOcclusion.baseline_probability)}
                sub="Prediction with all features at training baseline"
              />
            </div>
          )}
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-line p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink-900">SHAP contributions (log-odds)</p>
              <Badge tone="rose">Positive = ↑ risk</Badge>
            </div>
            {selectedShap ? (
              <>
                <DriverBarsChart reasons={selectedShap.top_reasons} mode="shap" />
                <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{explain.shap.note}</p>
              </>
            ) : (
              <p className="py-8 text-center text-xs text-ink-500">No SHAP local explanations available.</p>
            )}
          </div>
          <div className="rounded-xl border border-line p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink-900">Baseline-replacement contributions (probability points)</p>
              <Badge tone="teal">Positive = ↑ risk</Badge>
            </div>
            {selectedOcclusion ? (
              <>
                <DriverBarsChart reasons={selectedOcclusion.top_reasons} mode="contribution" />
                <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
                  {selectedOcclusion.method}. Contributions describe model behavior, not causal effects.
                </p>
              </>
            ) : (
              <p className="py-8 text-center text-xs text-ink-500">No occlusion explanation for this account.</p>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <SectionHeading
          title="Optional Behavioral Segmentation"
          subtitle="KMeans on standardized behavioral features across observed labeled snapshots. Kept only if the usefulness rule passes; otherwise reported as not useful."
          action={
            <Badge tone={segmentation.useful ? "emerald" : "amber"}>
              {segmentation.useful ? `Useful · k=${segmentation.k}` : "Not useful"}
            </Badge>
          }
        />
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <StatTile label="Silhouette score" value={segmentation.silhouette_score?.toFixed(3) ?? "—"} sub="Higher = more separated segments" tone="teal" />
          <StatTile label="Clusters (k)" value={segmentation.k ?? "—"} sub={segmentation.decision_rule ?? "Rule not provided"} />
          <StatTile label="Smallest segment share" value={formatPercent(segmentation.smallest_segment_share)} />
          <StatTile
            label="Candidate silhouettes"
            value={
              segmentation.candidate_silhouette_scores
                ? Object.entries(segmentation.candidate_silhouette_scores)
                    .map(([key, value]) => `k=${key}: ${Number(value).toFixed(2)}`)
                    .join(" · ")
                : "—"
            }
          />
        </div>
        {segmentation.segments?.length ? (
          <div className="scroll-thin overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Segment</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Rows</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Share</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Churn rate</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Mean MRR</th>
                  <th className="px-3 py-2.5 font-semibold">Mean feature profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {segmentation.segments.map((segment) => (
                  <tr key={segment.segment}>
                    <td className="px-4 py-2.5 font-medium text-ink-900">{titleCase(segment.segment)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{formatNumber(segment.rows)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{formatPercent(segment.share_of_rows)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular text-ink-950">{formatPercent(segment.churn_rate)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{formatCurrency(segment.mean_mrr)}</td>
                    <td className="px-3 py-2.5 text-[11px] text-ink-500">
                      {Object.entries(segment.feature_means)
                        .map(([feature, value]) => `${titleCase(feature.replace(/_/g, " "))}: ${Number(value).toFixed(1)}`)
                        .join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <InfoNote>No segments reported: {String(segmentation.k ?? "not enough rows")}.</InfoNote>
        )}
        {segmentation.features_used && (
          <p className="mt-3 text-[11px] text-ink-500">
            Features used: {segmentation.features_used.map((feature) => titleCase(feature.replace(/_/g, " "))).join(", ")}.
            Segments are descriptive groupings, not causal customer types.
          </p>
        )}
      </Card>
    </div>
  );
}

function driftTone(level: string): "emerald" | "amber" | "rose" {
  if (level === "high") return "rose";
  if (level === "moderate") return "amber";
  return "emerald";
}

function MonitoringTab() {
  const driftQuery = useQuery({
    queryKey: ["model-drift"],
    queryFn: () => apiGet<ModelDriftResponse>("/model/drift"),
  });

  if (driftQuery.isError) {
    return (
      <ErrorState
        title="Drift monitoring unavailable"
        message={driftQuery.error instanceof Error ? driftQuery.error.message : "Unknown error"}
        onRetry={() => driftQuery.refetch()}
      />
    );
  }
  if (!driftQuery.data) {
    return (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-16 w-full" />
            </Card>
          ))}
        </div>
        <Card className="h-[360px]">
          <Skeleton className="h-full w-full" />
        </Card>
      </div>
    );
  }

  const drift = driftQuery.data;
  const score = drift.score_drift;
  const topFeature = drift.features[0];
  const thresholds = drift.psi_thresholds;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Score PSI drift"
          value={score.psi.toFixed(3)}
          sub={`${titleCase(score.drift_level)} drift · thresholds: low < ${thresholds.low_lt}, moderate < ${thresholds.moderate_lt}`}
          tone={driftTone(score.drift_level)}
        />
        <StatTile
          label="Mean predicted risk"
          value={`${formatPercent(score.reference_mean)} → ${formatPercent(score.current_mean)}`}
          sub={`${titleCase(drift.reference_period.name)} → ${titleCase(drift.current_period.name)} period`}
          tone="teal"
        />
        <StatTile
          label="High-risk band share"
          value={`${formatPercent(score.reference_risk_band_share.high)} → ${formatPercent(score.current_risk_band_share.high)}`}
          sub="reference → current period"
          tone="amber"
        />
        <StatTile
          label="Monitored snapshots"
          value={formatNumber(drift.months.length)}
          sub={`${drift.reference_period.start_date} → ${drift.current_period.end_date}`}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <SectionHeading
            title="Score Distribution & Observed Churn Over Time"
            subtitle="Monthly mean predicted risk, high-risk band share, and observed 60-day churn among labeled snapshots. Censored months show no observed churn point."
            action={<Badge tone="neutral">{formatNumber(drift.months.length)} snapshots</Badge>}
          />
          <DriftScoreChart months={drift.months} />
        </Card>
        <Card className="xl:col-span-5">
          <SectionHeading
            title="Reference vs Current Window"
            subtitle="PSI compares the training-period distribution against the test-period distribution on saved scored history."
          />
          <div className="space-y-3">
            {[
              { label: "Reference window", period: drift.reference_period, tone: "teal" as const },
              { label: "Current window", period: drift.current_period, tone: "amber" as const },
            ].map(({ label, period, tone }) => (
              <div key={label} className="rounded-xl border border-line bg-surface p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink-900">{label}</p>
                  <Badge tone={tone}>{titleCase(period.name)}</Badge>
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-ink-600">
                  {period.start_date} .. {period.end_date}
                </p>
                <p className="mt-1 text-[11px] text-ink-500">
                  {formatNumber(period.rows)} scored snapshot rows
                </p>
              </div>
            ))}
            <div className="grid gap-3 sm:grid-cols-3">
              {(["high", "medium", "low"] as RiskBand[]).map((band) => (
                <div key={band} className="rounded-xl border border-line bg-panel/70 p-3">
                  <RiskPill band={band} />
                  <p className="mt-2 text-[11px] tabular text-ink-600">
                    {formatPercent(score.reference_risk_band_share[band])} →{" "}
                    <span className="font-semibold text-ink-950">
                      {formatPercent(score.current_risk_band_share[band])}
                    </span>
                  </p>
                  <p className="text-[10px] text-ink-400">share of accounts</p>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <Card>
        <SectionHeading
          title="Feature Drift (Population Stability Index)"
          subtitle="PSI by model input, sorted from largest to smallest shift. Dashed lines mark the conventional 0.10 (moderate) and 0.25 (high) reference thresholds."
          action={
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone="emerald">Low &lt; {thresholds.low_lt}</Badge>
              <Badge tone="amber">Moderate &lt; {thresholds.moderate_lt}</Badge>
              <Badge tone="rose">High ≥ {thresholds.moderate_lt}</Badge>
            </span>
          }
        />
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <PsiFeatureChart
              features={drift.features}
              lowThreshold={thresholds.low_lt}
              moderateThreshold={thresholds.moderate_lt}
            />
          </div>
          <div className="scroll-thin max-h-[420px] overflow-auto rounded-xl border border-line lg:col-span-6">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="sticky top-0 bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Feature</th>
                  <th className="px-3 py-2 font-semibold">Type</th>
                  <th className="px-3 py-2 text-right font-semibold">PSI</th>
                  <th className="px-3 py-2 font-semibold">Level</th>
                  <th className="px-3 py-2 font-semibold">Reference</th>
                  <th className="px-3 py-2 font-semibold">Current</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {drift.features.map((feature) => (
                  <tr key={feature.feature} className="bg-surface">
                    <td className="px-3 py-2 font-medium text-ink-900">
                      {titleCase(feature.feature)}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-ink-500">
                      {titleCase(feature.feature_type)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular text-ink-950">
                      {feature.psi.toFixed(3)}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={driftTone(feature.drift_level)}>
                        {titleCase(feature.drift_level)}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-[11px] text-ink-600">
                      {feature.reference_summary}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-ink-600">
                      {feature.current_summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="mt-4 space-y-2">
          <InfoNote>{drift.note}</InfoNote>
          {topFeature && (
            <p className="px-1 text-[11px] leading-relaxed text-ink-500">
              Largest shift:{" "}
              <span className="font-semibold text-ink-800">{titleCase(topFeature.feature)}</span>{" "}
              (PSI {topFeature.psi.toFixed(2)}; {topFeature.reference_summary} →{" "}
              {topFeature.current_summary}).{" "}
              {topFeature.feature === "tenure_days"
                ? "This is expected in a maturing synthetic panel: accounts age over the 24-month observation window, so later snapshots contain older accounts than the training window. A production monitor should track this shift and retrain on recent snapshots."
                : "Inspect the reference and current summaries to understand whether the change is an expected business shift or a data pipeline issue."}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}

function monthKeysBetween(start: string, end: string): string[] {
  const startDate = new Date(`${start.slice(0, 7)}-01T00:00:00`);
  const endDate = new Date(`${end.slice(0, 7)}-01T00:00:00`);
  const keys: string[] = [];
  const cursor = new Date(startDate);
  while (cursor <= endDate) {
    keys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys;
}

function DataPipelineTab({ dataset }: { dataset: DatasetOverview }) {
  const manifest = dataset.manifest ?? {};
  const generation = manifest.generation_manifest ?? {};
  const eda = dataset.eda_summary ?? {};
  const rowCounts: Record<string, number> = generation.row_counts ?? manifest.files ?? {};
  const policies: Array<{ name: string; start_date: string; end_date: string }> = manifest.split_policy ?? [];
  const monthKeys =
    manifest.observation_start_date && manifest.observation_end_date
      ? monthKeysBetween(manifest.observation_start_date, manifest.observation_end_date)
      : [];
  const splitByMonth: Record<string, string> = {};
  policies.forEach((policy) => {
    monthKeysBetween(policy.start_date, policy.end_date).forEach((key) => {
      splitByMonth[key] = policy.name;
    });
  });
  const splitStyles: Record<string, string> = {
    train: "bg-brand-500",
    validation: "bg-amber-500",
    test: "bg-indigo-500",
    excluded: "bg-line-strong",
  };
  const years = Array.from(new Set(monthKeys.map((key) => key.slice(0, 4))));
  const numericFeatures: string[] = manifest.numeric_features ?? [];
  const categoricalFeatures: string[] = manifest.categorical_features ?? [];
  const featureSummary: Record<string, any> = eda.numeric_feature_summary ?? {};
  const topFeatureRows = Object.entries(featureSummary)
    .map(([feature, values]) => ({
      feature,
      positive: Number(values.positive_mean ?? 0),
      negative: Number(values.negative_mean ?? 0),
      gap: Math.abs(Number(values.positive_mean ?? 0) - Number(values.negative_mean ?? 0)),
    }))
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 8);
  const churnTables: Array<{ title: string; key: string }> = [
    { title: "By plan", key: "churn_rate_by_plan" },
    { title: "By company size", key: "churn_rate_by_company_size" },
    { title: "By billing cycle", key: "churn_rate_by_billing_cycle" },
  ];

  const firstGapDays =
    policies.length >= 2
      ? Math.round(
          (new Date(`${policies[1].start_date}T00:00:00`).getTime() -
            new Date(`${policies[0].end_date}T00:00:00`).getTime()) /
            86_400_000,
        )
      : null;

  return (
    <div className="space-y-5">
      <Card>
        <SectionHeading
          title="Dataset Version & Lineage"
          subtitle="Every exported modeling dataset carries its version label, seed, config hash, fingerprint, schema versions, and split policy."
          action={<Badge tone="teal">100% synthetic</Badge>}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Version label" value={<span className="font-mono text-[11px] break-all">{manifest.version_label ?? "—"}</span>} sub={`dataset_version_id=${manifest.dataset_version_id ?? "—"}`} tone="teal" />
          <StatTile label="Observation window" value={`${manifest.observation_start_date ?? "—"} → ${manifest.observation_end_date ?? "—"}`} sub={`24 monthly snapshots`} />
          <StatTile label="Seed / generator" value={`${manifest.seed ?? "—"}`} sub={`generator_version ${manifest.generator_version ?? "—"} · chunks ${generation.chunk_size ?? "—"}`} />
          <StatTile label="Feature / label schema" value={`${manifest.feature_schema_version ?? "—"} / ${manifest.label_definition_version ?? "—"}`} sub={`${manifest.model_features?.length ?? 0} model features`} tone="amber" />
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-line bg-panel/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">Dataset fingerprint</p>
            <p className="mt-1 break-all font-mono text-[11px] text-ink-800" title={String(manifest.dataset_fingerprint ?? "")}>
              {manifest.dataset_fingerprint ?? "—"}
            </p>
          </div>
          <div className="rounded-xl border border-line bg-panel/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">Config hash</p>
            <p className="mt-1 break-all font-mono text-[11px] text-ink-800" title={String(manifest.config_hash ?? "")}>
              {manifest.config_hash ?? "—"}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <SectionHeading
            title="Chronological Split Timeline"
            subtitle="Monthly snapshots across the 24-month window. Censored final months and warm-up / embargo gaps are excluded from modeling."
            action={<Badge tone="neutral">Embargo &gt; 60 days</Badge>}
          />
          <div className="space-y-3">
            {years.map((year) => (
              <div key={year} className="flex items-center gap-2">
                <span className="w-10 shrink-0 font-mono text-[11px] font-semibold text-ink-500">{year}</span>
                <div className="grid flex-1 grid-cols-12 gap-1.5">
                  {Array.from({ length: 12 }).map((_, monthIndex) => {
                    const key = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
                    const split = splitByMonth[key] ?? "excluded";
                    const label = new Date(`${key}-01T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
                    return (
                      <div
                        key={key}
                        title={`${label}: ${split === "excluded" ? "excluded (warm-up, embargo gap, or censored)" : split}`}
                        className={cn("flex h-10 items-center justify-center rounded-lg text-[10px] font-semibold", splitStyles[split] ?? "bg-line-strong", split === "excluded" ? "text-ink-500" : "text-white dark:text-slate-950")}
                      >
                        {new Date(`${key}-01T00:00:00`).toLocaleDateString("en-US", { month: "narrow" })}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-ink-500">
            {(["train", "validation", "test", "excluded"] as const).map((split) => (
              <span key={split} className="inline-flex items-center gap-1.5">
                <span className={cn("h-2.5 w-2.5 rounded-sm", splitStyles[split])} />
                {split === "excluded" ? "Excluded (warm-up / embargo / censored)" : titleCase(split)}
              </span>
            ))}
          </div>
          <div className="scroll-thin mt-4 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Split</th>
                  <th className="px-3 py-2 font-semibold">Snapshot dates</th>
                  <th className="px-3 py-2 text-right font-semibold">Rows</th>
                  <th className="px-3 py-2 text-right font-semibold">Positives</th>
                  <th className="px-3 py-2 text-right font-semibold">Churn rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {policies.map((policy) => {
                  const counts = manifest.split_counts?.[policy.name] ?? {};
                  return (
                    <tr key={policy.name}>
                      <td className="px-3 py-2 font-medium text-ink-900">{titleCase(policy.name)}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-ink-600">
                        {policy.start_date} .. {policy.end_date}
                      </td>
                      <td className="px-3 py-2 text-right tabular text-ink-700">{formatNumber(counts.rows)}</td>
                      <td className="px-3 py-2 text-right tabular text-ink-700">{formatNumber(counts.positives)}</td>
                      <td className="px-3 py-2 text-right font-medium tabular text-ink-950">{formatPercent(counts.churn_rate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
            Excluded: 2023-01-31 warm-up, 2023-09-30 and 2024-03-31 embargo gaps (61-day spacing), and all censored rows including
            Nov-Dec 2024. Train to validation grouping gap: {firstGapDays ?? "-"} days.
          </p>
        </Card>

        <div className="space-y-5 xl:col-span-5">
          <Card>
            <SectionHeading title="Synthetic Core Row Counts" subtitle="Generated core tables feeding the analytics layer." />
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(rowCounts)
                .filter(([, value]) => typeof value === "number")
                .sort((a, b) => Number(b[1]) - Number(a[1]))
                .map(([name, value]) => (
                  <StatTile
                    key={name}
                    label={titleCase(name.replace(/_/g, " "))}
                    value={formatNumber(Number(value))}
                    tone={name === "activity_events" ? "teal" : "neutral"}
                  />
                ))}
            </div>
          </Card>
          <Card>
            <SectionHeading title="Feature Set" subtitle="Model inputs exported per snapshot; identifiers and labels are excluded." />
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Numeric ({numericFeatures.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {numericFeatures.map((feature) => (
                    <span key={feature} className="rounded-md border border-line bg-panel px-1.5 py-0.5 font-mono text-[10px] text-ink-700">
                      {feature}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Categorical ({categoricalFeatures.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {categoricalFeatures.map((feature) => (
                    <span key={feature} className="rounded-md border border-brand-100 bg-brand-50 px-1.5 py-0.5 font-mono text-[10px] text-brand-700">
                      {feature}
                    </span>
                  ))}
                </div>
              </div>
              <InfoNote>
                Excluded from features: {Array.isArray(manifest.non_feature_columns) ? manifest.non_feature_columns.join(", ") : "IDs, snapshot date, labels, schema metadata"}.
              </InfoNote>
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <SectionHeading
            title="EDA Highlights"
            subtitle="Observed labeled snapshots across all splits; censored rows are excluded from churn-rate denominators."
            action={<Badge tone="teal">{formatPercent(eda.overall_observed_churn_rate)} overall churn</Badge>}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <StatTile label="Observed labeled rows" value={formatNumber(eda.observed_label_rows)} sub={`of ${formatNumber(eda.total_snapshot_rows)} total snapshots`} />
            <StatTile label="Censored rows" value={formatNumber(eda.censored_rows)} sub="Unknown future window — never negatives" tone="amber" />
            <StatTile label="Excluded rows" value={formatNumber(eda.excluded_rows)} sub="Warm-up, embargo gaps, censored months" />
            <StatTile label="Missing feature values" value={formatNumber(Object.keys(eda.missing_values_by_feature ?? {}).length)} sub="Features with any missing values" />
          </div>
          <div className="mt-4 space-y-3">
            {churnTables.map((table) => {
              const rows = eda[table.key] ?? {};
              return (
                <div key={table.key}>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">{table.title}</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(rows).map(([segment, values]: [string, any]) => (
                      <span key={segment} className="inline-flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-1 text-[11px]">
                        <span className="font-medium text-ink-800">{titleCase(segment)}</span>
                        <span className="tabular text-ink-500">{formatPercent(values.churn_rate)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card className="xl:col-span-7">
          <SectionHeading
            title="Churned vs Retained Feature Profile"
            subtitle="Top feature mean gaps between observed churners and retained snapshots (descriptive only)."
          />
          <div className="scroll-thin overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Feature</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Churned mean</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Retained mean</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Abs gap</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {topFeatureRows.map((row) => (
                  <tr key={row.feature}>
                    <td className="px-3 py-2.5 font-medium text-ink-900">{titleCase(row.feature.replace(/_/g, " "))}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{row.positive.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">{row.negative.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular text-ink-950">{row.gap.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(dataset.documentation ?? {})
              .filter(([key]) => key !== "github")
              .map(([key, value]) => (
                <a
                  key={key}
                  href={`https://github.com/chouayaamen/churnguard-ai/blob/main/${value}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-600 transition hover:border-brand-500/60 hover:text-brand-700"
                >
                  <BookOpen className="h-3 w-3" /> {titleCase(key)}
                </a>
              ))}
          </div>
        </Card>
      </div>

      {dataset.serving_meta?.priority_score && (
        <Card>
          <SectionHeading title="Serving & Scoring Notes" subtitle="Transparent definitions used for the Account Explorer and Account 360 views." />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-line bg-panel/60 p-3.5">
              <p className="text-xs font-semibold text-ink-900">Priority score (heuristic ordering)</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-600">{dataset.serving_meta.priority_score.description}</p>
              <p className="mt-2 break-all font-mono text-[11px] text-ink-700">{dataset.serving_meta.priority_score.formula}</p>
            </div>
            <div className="rounded-xl border border-line bg-panel/60 p-3.5">
              <p className="text-xs font-semibold text-ink-900">Serving snapshot & history</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-600">
                Latest snapshot: {dataset.serving_meta.snapshot_date} · scored accounts: {formatNumber(dataset.serving_meta.accounts_scored)} ·
                history rows: {formatNumber(dataset.serving_meta.history_rows)} across {dataset.serving_meta.history_snapshot_dates} monthly snapshots
                ({dataset.serving_meta.history_start_date} → {dataset.serving_meta.history_end_date}).
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function LimitationsTab({ explain }: { explain: ExplainReport | null }) {
  const items = [
    {
      title: "Synthetic data only",
      body: "All accounts, behavior, and outcomes are generated for the fictional InsightFlow. Metrics show that the pipeline can recover the simulator's structure; they are not evidence of real-world performance.",
    },
    {
      title: "Model choice trade-off / overfitting",
      body: "HistGradientBoosting is deliberately regularized (7 leaves, minimum 200 rows per leaf, L2=10), which narrowed the original train/validation PR-AUC gap (0.649 vs 0.119) to roughly 0.227 vs 0.135. It is selected because the pre-registered rule is validation PR-AUC, where it now leads Logistic Regression (0.135 vs 0.122); however, Logistic Regression still has higher validation ROC-AUC (0.784 vs 0.763) and a slightly better Brier score, so the advantage is modest. The test split was not used to override the validation selection rule.",
    },
    {
      title: "Renewal timing dominates",
      body: "The generator makes churn decisions only at renewal boundaries, so days_to_renewal is an unusually clean and dominant signal. Real customer data would be noisier and require careful feature availability checks.",
    },
    {
      title: "Calibration & thresholds",
      body: "Probabilities track observed churn moderately well in aggregate, but low-risk bins have very few observed churners and bin-level rates are noisy. Treat scores as ranking signals and recalibrate before operational use. Cost assumptions ($2,400 missed churner / $150 outreach contact; 5% capacity) are illustrative, not real finance inputs.",
    },
    {
      title: "Drift monitoring is offline",
      body: "PSI drift compares the train-period and test-period feature distributions on saved synthetic history; it is not a live production alarm. tenure_days shifts most because accounts age as the 24-month panel matures, so later snapshots contain older accounts than the training window.",
    },
    {
      title: "No causal retention effect",
      body: "Feature contributions, playbook suggestions, and the Scenario Lab describe model behavior or hypothetical arithmetic. There is no randomized intervention or credible causal data, so no revenue-preserved estimate is a causal treatment effect.",
    },
    {
      title: "Monthly stability sample size",
      body: "Monthly test metrics span seven snapshot dates with overlapping 60-day labels; they indicate direction rather than statistical certainty, and uncertainty intervals are not quantified.",
    },
    {
      title: "Segmentation is exploratory",
      body: "KMeans segments are descriptive groupings of synthetic behavioral features, not validated customer archetypes, and should not be forced into operational decisions without further evidence.",
    },
    {
      title: "Operational constraints",
      body: "The project does not use real PII, does not evaluate fairness across protected groups, uses a single currency (USD), and does not model trials, mid-cycle proration, refunds, partial payments, or multi-currency.",
    },
  ];
  return (
    <div className="space-y-5">
      <Card>
        <SectionHeading
          title="Limitations, Assumptions & Responsible Use"
          subtitle="What this model can and cannot tell you. Explanations describe associations, not causal effects."
          action={<Badge tone="amber">Read before interpreting scores</Badge>}
        />
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <div key={item.title} className="rounded-xl border border-line bg-surface p-4">
              <p className="flex items-start gap-2 text-xs font-semibold text-ink-950">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
                {item.title}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-600">{item.body}</p>
            </div>
          ))}
        </div>
        {explain?.wording_and_limitations?.length ? (
          <div className="mt-4 space-y-1.5 rounded-xl border border-line bg-panel/60 p-3.5 text-[11px] leading-relaxed text-ink-600">
            {explain.wording_and_limitations.map((line, index) => (
              <p key={index}>• {line}</p>
            ))}
          </div>
        ) : null}
      </Card>
      <Card>
        <SectionHeading title="Portfolio Context" subtitle="This app is a synthetic data science portfolio project — not a production credit, HR, or customer-contact system." />
        <div className="flex flex-wrap gap-2 text-[11px]">
          <Badge tone="teal">All data synthetic</Badge>
          <Badge tone="slate">Single currency USD</Badge>
          <Badge tone="neutral">No real PII</Badge>
          <Badge tone="amber">Illustrative costs</Badge>
          <Badge tone="rose">Not causal evidence</Badge>
        </div>
      </Card>
    </div>
  );
}

export default function ModelLab() {
  const [activeTab, setActiveTab] = useState("performance");
  const infoQuery = useQuery({
    queryKey: ["model-info"],
    queryFn: () => apiGet<ModelInfo>("/model/info"),
  });
  const reportQuery = useQuery({
    queryKey: ["model-report"],
    queryFn: () => apiGet<ModelingReport>("/model/report"),
  });
  const explainQuery = useQuery({
    queryKey: ["model-explain"],
    queryFn: () => apiGet<ExplainReport>("/model/explain"),
  });
  const datasetQuery = useQuery({
    queryKey: ["model-dataset"],
    queryFn: () => apiGet<DatasetOverview>("/model/dataset"),
  });

  const info = infoQuery.data;
  const report = reportQuery.data;
  const explain = explainQuery.data ?? null;
  const dataset = datasetQuery.data;

  return (
    <div className="space-y-5">
      <Card className="relative overflow-hidden p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <FlaskConical className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-500">
                  Selected deployment model
                </p>
                <h2 className="text-xl font-semibold tracking-tight text-ink-950">
                  {report ? modelLabel(report.selected_model.name) : info ? modelLabel(info.model_name) : "Loading model…"}
                </h2>
              </div>
            </div>
            <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-500">
              Account-level 60-day churn classifier trained on synthetic InsightFlow snapshots with chronological splits
              and a 61-day embargo. This lab is built for Revenue Managers who want to understand risk economics and for
              Data Scientists / recruiters inspecting model validity, calibration, explanations, and lineage.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">
              <ShieldCheck className="h-3 w-3" /> Synthetic data
            </Badge>
            {info && (
              <>
                <Badge tone="neutral">Snapshot {info.serving_snapshot_date}</Badge>
                <Badge tone="slate">{formatNumber(info.scored_accounts)} scored accounts</Badge>
              </>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Tabs tabs={TAB_ITEMS} active={activeTab} onChange={setActiveTab} />
          {info && (
            <a
              href={API_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-600 shadow-sm transition hover:text-brand-700"
            >
              <BookOpen className="h-3.5 w-3.5" /> API docs
            </a>
          )}
        </div>
      </Card>

      {activeTab === "performance" &&
        (reportQuery.isError ? (
          <ErrorState
            title="Modeling report unavailable"
            message={reportQuery.error instanceof Error ? reportQuery.error.message : "Unknown error"}
            onRetry={() => reportQuery.refetch()}
          />
        ) : !report ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, index) => (
              <Card key={index} className="p-5"><Skeleton className="h-16 w-full" /></Card>
            ))}
          </div>
        ) : (
          <PerformanceTab report={report} />
        ))}

      {activeTab === "threshold" && (
        <ThresholdTab defaultThreshold={report?.threshold_metrics?.decision_threshold ?? info?.decision_threshold ?? 0.05} />
      )}

      {activeTab === "explainability" &&
        (explainQuery.isError ? (
          <ErrorState
            title="Explainability report unavailable"
            message={explainQuery.error instanceof Error ? explainQuery.error.message : "Unknown error"}
            onRetry={() => explainQuery.refetch()}
          />
        ) : !explain ? (
          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="h-[320px]"><Skeleton className="h-full w-full" /></Card>
            <Card className="h-[320px]"><Skeleton className="h-full w-full" /></Card>
          </div>
        ) : (
          <ExplainabilityTab explain={explain} />
        ))}

      {activeTab === "monitoring" && <MonitoringTab />}

      {activeTab === "data" &&
        (datasetQuery.isError ? (
          <ErrorState
            title="Dataset overview unavailable"
            message={datasetQuery.error instanceof Error ? datasetQuery.error.message : "Unknown error"}
            onRetry={() => datasetQuery.refetch()}
          />
        ) : !dataset ? (
          <Card className="h-[380px]"><Skeleton className="h-full w-full" /></Card>
        ) : (
          <DataPipelineTab dataset={dataset} />
        ))}

      {activeTab === "limitations" && <LimitationsTab explain={explain} />}

      <p className="px-1 text-[11px] leading-relaxed text-ink-400">
        Model Lab is read-only transparency tooling over saved artifacts. Costs and thresholds are illustrative assumptions on
        synthetic data; explanations describe model associations, not causal effects.
      </p>
    </div>
  );
}

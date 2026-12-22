import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

import {
  CalibrationChart,
  DriftScoreChart,
  DriverBarsChart,
  HorizontalBarChart,
  MonthlyStabilityChart,
  PsiFeatureChart,
  RollingOriginChart,
  ThresholdCurveCharts,
} from "../components/charts";
import {
  Badge,
  Button,
  Card,
  DeltaChip,
  EmptyState,
  ErrorState,
  InfoNote,
  KpiCard,
  RangeField,
  SectionHeading,
  SelectField,
  Skeleton,
  StatTile,
  Tabs,
  useToast,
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
  type ThresholdAnalysis,
} from "../lib/api";
import {
  cn,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  formatShortDate,
  humanizeFeature,
  titleCase,
} from "../lib/format";
import { GITHUB_DOCS } from "../lib/navigation";
import { usePageMeta } from "../lib/usePageMeta";

const TAB_VALUES = [
  "performance",
  "threshold",
  "explainability",
  "drift",
  "data",
  "limitations",
] as const;
type ModelTab = (typeof TAB_VALUES)[number];
const TAB_OPTIONS: Array<{ value: ModelTab; label: string }> = [
  { value: "performance", label: "Performance" },
  { value: "threshold", label: "Threshold Lab" },
  { value: "explainability", label: "Explainability" },
  { value: "drift", label: "Monitoring & Drift" },
  { value: "data", label: "Data & Pipeline" },
  { value: "limitations", label: "Limitations" },
];
const MODEL_LABELS: Record<string, string> = {
  dummy_prior: "Dummy prior",
  logistic_regression: "Logistic Regression",
  hist_gradient_boosting: "HistGradientBoosting",
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
function snap(value: number, min: number, max: number, step: number): number {
  const bounded = clamp(value, min, max);
  return Number((Math.round((bounded - min) / step) * step + min).toFixed(4));
}
function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(handle);
  }, [value, delay]);
  return debounced;
}
const metric = (value: number | null | undefined, digits = 3) => formatNumber(value, digits);

export default function ModelLab() {
  usePageMeta(
    "Model Lab - Averta",
    "Model performance, threshold economics, explainability, drift monitoring, and dataset lineage.",
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const { push } = useToast();

  const tabParam = searchParams.get("tab");
  const tab: ModelTab = (TAB_VALUES as readonly string[]).includes(tabParam ?? "")
    ? (tabParam as ModelTab)
    : "performance";

  const costFnRaw = Number(searchParams.get("cost_fn"));
  const costFpRaw = Number(searchParams.get("cost_fp"));
  const capacityRaw = Number(searchParams.get("capacity"));
  const costFn = Number.isFinite(costFnRaw) && searchParams.has("cost_fn")
    ? snap(costFnRaw, 500, 5000, 100)
    : 2400;
  const costFp = Number.isFinite(costFpRaw) && searchParams.has("cost_fp")
    ? snap(costFpRaw, 25, 500, 25)
    : 150;
  const capacity = Number.isFinite(capacityRaw) && searchParams.has("capacity")
    ? snap(capacityRaw, 0.01, 0.2, 0.01)
    : 0.05;
  const debouncedCostFn = useDebouncedValue(costFn, 250);
  const debouncedCostFp = useDebouncedValue(costFp, 250);
  const debouncedCapacity = useDebouncedValue(capacity, 250);
  const accountParam = Number(searchParams.get("account"));
  const explainAccountId = Number.isFinite(accountParam) && accountParam > 0 ? accountParam : null;

  const write = (patch: Record<string, string | null>, options?: { replace?: boolean }) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    });
    setSearchParams(next, { replace: options?.replace ?? false });
  };

  const infoQuery = useQuery({
    queryKey: ["model-info"],
    queryFn: () => apiGet<ModelInfo>("/model/info"),
    staleTime: 300_000,
  });
  const reportQuery = useQuery({
    queryKey: ["model-report"],
    queryFn: () => apiGet<ModelingReport>("/model/report"),
    enabled: tab === "performance",
    staleTime: 300_000,
  });
  const thresholdQuery = useQuery({
    queryKey: ["threshold-analysis", debouncedCostFn, debouncedCostFp, debouncedCapacity],
    queryFn: () =>
      apiGet<ThresholdAnalysis>("/model/threshold-analysis", {
        cost_false_negative: debouncedCostFn,
        cost_false_positive: debouncedCostFp,
        capacity_fraction: debouncedCapacity,
      }),
    enabled: tab === "threshold",
    placeholderData: (previous) => previous,
    staleTime: 120_000,
  });
  const explainQuery = useQuery({
    queryKey: ["model-explain"],
    queryFn: () => apiGet<ExplainReport>("/model/explain"),
    enabled: tab === "explainability",
    staleTime: 300_000,
  });
  const driftQuery = useQuery({
    queryKey: ["model-drift"],
    queryFn: () => apiGet<ModelDriftResponse>("/model/drift"),
    enabled: tab === "drift",
    staleTime: 300_000,
  });
  const datasetQuery = useQuery({
    queryKey: ["model-dataset"],
    queryFn: () => apiGet<DatasetOverview>("/model/dataset"),
    enabled: tab === "data",
    staleTime: 300_000,
  });

  const info = infoQuery.data;
  const thresholdData = thresholdQuery.data;
  const thresholdUpdating =
    thresholdQuery.isFetching &&
    (debouncedCostFn !== costFn || debouncedCostFp !== costFp || debouncedCapacity !== capacity);

  const copyScenarioLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      push("Scenario link copied to clipboard", "success");
    } catch {
      push("Clipboard is unavailable in this browser", "error");
    }
  };

  return (
    <div className="min-w-0">
      <div className="mb-5">
        <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em] text-ink">
          Model Lab
        </h1>
        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">
          Model performance, threshold economics, explainability, drift monitoring, and data
          lineage for the synthetic InsightFlow churn model.
        </p>
      </div>

      {/* Model banner */}
      <Card className="mb-4 min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="av-eyebrow">Selected deployment model</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
              {info ? MODEL_LABELS[info.model_name] ?? titleCase(info.model_name) : "Loading model..."}
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-2">
              Account-level 60-day churn classifier trained on synthetic InsightFlow snapshots
              with chronological splits and a 61-day embargo. This lab is built for revenue leaders
              evaluating threshold economics and for data scientists inspecting model validity,
              calibration, explanations, and lineage.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone="brand">Synthetic data</Badge>
              {info ? (
                <>
                  <Badge tone="neutral">Snapshot {info.serving_snapshot_date}</Badge>
                  <Badge tone="neutral">{formatNumber(info.scored_accounts)} scored accounts</Badge>
                  <Badge tone="neutral">{info.features.model_features.length} features</Badge>
                </>
              ) : null}
            </div>
          </div>
          <a
            href={API_DOCS_URL}
            target="_blank"
            rel="noreferrer"
            className="av-btn av-btn-secondary av-btn-sm"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> API docs
          </a>
        </div>
        {infoQuery.isError ? (
          <ErrorState
            className="mt-4"
            title="Model metadata unavailable"
            message="Could not load /model/info."
            onRetry={() => infoQuery.refetch()}
          />
        ) : null}
      </Card>

      <Tabs
        ariaLabel="Model Lab sections"
        idBase="model-tabs"
        value={tab}
        onChange={(value) => write({ tab: value === "performance" ? null : value })}
        options={TAB_OPTIONS}
        panels
        className="mb-4"
      />

      {/* Performance */}
      <div
        role="tabpanel"
        id="model-tabs-panel-performance"
        aria-labelledby="model-tabs-tab-performance"
        hidden={tab !== "performance"}
        className="min-w-0"
      >
        {tab === "performance" ? (
          <PerformancePanel
            info={info}
            report={reportQuery.data}
            loading={reportQuery.isLoading}
            error={reportQuery.isError ? reportQuery.error : null}
            onRetry={() => reportQuery.refetch()}
          />
        ) : null}
      </div>

      {/* Threshold Lab */}
      <div
        role="tabpanel"
        id="model-tabs-panel-threshold"
        aria-labelledby="model-tabs-tab-threshold"
        hidden={tab !== "threshold"}
        className="min-w-0"
      >
        {tab === "threshold" ? (
          <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-4">
              {thresholdQuery.isError ? (
                <ErrorState
                  title="Threshold analysis unavailable"
                  message="Could not calculate threshold economics for the selected inputs."
                  onRetry={() => thresholdQuery.refetch()}
                />
              ) : !thresholdData ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, index) => (
                      <Skeleton key={index} className="h-24 w-full rounded-xl" />
                    ))}
                  </div>
                  <Skeleton className="h-[320px] w-full rounded-xl" />
                </>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <KpiCard
                      label="Cost-optimal threshold"
                      value={formatPercent(thresholdData.optimal.threshold)}
                      sub="Selected on validation only"
                    />
                    <KpiCard
                      label="Validation precision / recall"
                      value={
                        <span className="whitespace-nowrap text-[20px]">
                          {formatPercent(thresholdData.optimal.validation.precision)} /{" "}
                          {formatPercent(thresholdData.optimal.validation.recall)}
                        </span>
                      }
                      sub={`At ${formatPercent(thresholdData.optimal.threshold)}`}
                    />
                    <KpiCard
                      label="Test precision / recall"
                      value={
                        <span className="whitespace-nowrap text-[20px]">
                          {formatPercent(thresholdData.optimal.test.precision)} /{" "}
                          {formatPercent(thresholdData.optimal.test.recall)}
                        </span>
                      }
                      sub={`Contact rate ${formatPercent(thresholdData.optimal.test.predicted_positive_rate)}`}
                    />
                    <KpiCard
                      label="Capacity reference threshold"
                      value={formatPercent(thresholdData.capacity.threshold)}
                      sub={`Top ${formatPercent(thresholdData.capacity_fraction, 0)} capacity · test recall ${formatPercent(thresholdData.capacity.test.recall)}`}
                    />
                  </div>

                  <Card className="min-w-0 p-4 sm:p-5">
                    <SectionHeading
                      eyebrow="Trade-off curves"
                      title="Precision, recall, contact rate & cost curves"
                      subtitle="How the trade-off changes as the probability cutoff moves. Validation rows choose cutoffs; test rows evaluate them."
                      actions={
                        thresholdUpdating ? (
                          <Badge tone="neutral">Updating...</Badge>
                        ) : (
                          <Badge tone="neutral">{thresholdData.grid.length} grid points</Badge>
                        )
                      }
                    />
                    <ThresholdCurveCharts
                      grid={thresholdData.grid}
                      optimalThreshold={thresholdData.optimal.threshold}
                      capacityThreshold={thresholdData.capacity.threshold}
                    />
                    <p className="mt-2 text-[11px] leading-relaxed text-ink-3">{thresholdData.note}</p>
                  </Card>

                  <Card className="min-w-0 overflow-hidden">
                    <div className="border-b border-line-subtle px-4 py-3 sm:px-5">
                      <SectionHeading
                        title="Test metrics at selected cutoffs"
                        subtitle="Held-out test performance for the validation-selected cost-optimal threshold and the capacity reference."
                        className="mb-0"
                      />
                    </div>
                    <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto">
                      <table className="av-table min-w-[720px]">
                        <caption className="sr-only">Test metrics at selected cutoffs</caption>
                        <thead>
                          <tr>
                            <th scope="col">Cutoff policy</th>
                            <th scope="col" className="text-right">Threshold</th>
                            <th scope="col" className="text-right">Precision</th>
                            <th scope="col" className="text-right">Recall</th>
                            <th scope="col" className="text-right">F1</th>
                            <th scope="col" className="text-right">Contact rate</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            {
                              name: "Cost-optimal (validation)",
                              threshold: thresholdData.optimal.threshold,
                              test: thresholdData.optimal.test,
                            },
                            {
                              name: `Capacity reference (top ${formatPercent(thresholdData.capacity_fraction, 0)})`,
                              threshold: thresholdData.capacity.threshold,
                              test: thresholdData.capacity.test,
                            },
                          ].map((row) => (
                            <tr key={row.name}>
                              <th scope="row" className="text-left font-medium">{row.name}</th>
                              <td className="text-right tabular">{formatPercent(row.threshold, 2)}</td>
                              <td className="text-right tabular">{formatPercent(row.test.precision)}</td>
                              <td className="text-right tabular">{formatPercent(row.test.recall)}</td>
                              <td className="text-right tabular">{formatPercent(row.test.f1)}</td>
                              <td className="text-right tabular">{formatPercent(row.test.predicted_positive_rate)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>

                  <InfoNote tone="neutral">
                    <span className="font-semibold text-ink">How to read this: </span>
                    Validation rows are used to choose cutoffs; test rows evaluate them. Cost
                    assumptions are illustrative business inputs, not measured economics. Precision
                    is low in absolute terms because the synthetic base churn rate is about 3.84%;
                    probabilities are ranking signals rather than calibrated guarantees.
                  </InfoNote>
                </>
              )}
            </div>

            <Card className="min-w-0 p-4 sm:p-5 xl:sticky xl:top-[72px] xl:self-start">
              <SectionHeading
                title="Threshold economics simulator"
                subtitle="Adjust the relative cost of a missed churner versus an unnecessary outreach contact and a capacity reference. The curves recalculate on the API."
                className="mb-4"
              />
              <div className="space-y-4">
                <RangeField
                  label="Cost of a missed churner (false negative)"
                  value={costFn}
                  min={500}
                  max={5000}
                  step={100}
                  display={formatCurrency(costFn)}
                  onChange={(value) =>
                    write({ cost_fn: value === 2400 ? null : String(value) }, { replace: true })
                  }
                />
                <RangeField
                  label="Cost of an outreach contact (false positive)"
                  value={costFp}
                  min={25}
                  max={500}
                  step={25}
                  display={formatCurrency(costFp)}
                  onChange={(value) =>
                    write({ cost_fp: value === 150 ? null : String(value) }, { replace: true })
                  }
                />
                <RangeField
                  label="Customer Success capacity reference"
                  value={capacity}
                  min={0.01}
                  max={0.2}
                  step={0.01}
                  display={formatPercent(capacity, 0)}
                  onChange={(value) =>
                    write(
                      { capacity: value === 0.05 ? null : String(Number(value.toFixed(2))) },
                      { replace: true },
                    )
                  }
                />
                <div className="flex flex-wrap gap-2 border-t border-line-subtle pt-4">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => write({ cost_fn: null, cost_fp: null, capacity: null }, { replace: true })}
                    disabled={costFn === 2400 && costFp === 150 && capacity === 0.05}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset defaults
                  </Button>
                  <Button variant="ghost" size="sm" onClick={copyScenarioLink}>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy scenario link
                  </Button>
                </div>
                {thresholdData ? (
                  <p className="text-[11px] leading-relaxed text-ink-3">
                    API request: cost-free-negative {formatCurrency(thresholdData.cost_false_negative)}, cost-free-positive{" "}
                    {formatCurrency(thresholdData.cost_false_positive)}, capacity{" "}
                    {formatPercent(thresholdData.capacity_fraction, 0)}. Validation rows:{" "}
                    {formatNumber(thresholdData.validation_rows)} · test rows:{" "}
                    {formatNumber(thresholdData.test_rows)}.
                  </p>
                ) : null}
              </div>
            </Card>
          </div>
        ) : null}
      </div>

      {/* Explainability */}
      <div
        role="tabpanel"
        id="model-tabs-panel-explainability"
        aria-labelledby="model-tabs-tab-explainability"
        hidden={tab !== "explainability"}
        className="min-w-0"
      >
        {tab === "explainability" ? (
          <ExplainabilityPanel
            report={explainQuery.data}
            loading={explainQuery.isLoading}
            error={explainQuery.isError ? explainQuery.error : null}
            onRetry={() => explainQuery.refetch()}
            accountId={explainAccountId}
            onAccountChange={(value) =>
              write({ account: value === "" ? null : value }, { replace: false })
            }
          />
        ) : null}
      </div>

      {/* Monitoring & Drift */}
      <div
        role="tabpanel"
        id="model-tabs-panel-drift"
        aria-labelledby="model-tabs-tab-drift"
        hidden={tab !== "drift"}
        className="min-w-0"
      >
        {tab === "drift" ? (
          <DriftPanel
            data={driftQuery.data}
            loading={driftQuery.isLoading}
            error={driftQuery.isError ? driftQuery.error : null}
            onRetry={() => driftQuery.refetch()}
          />
        ) : null}
      </div>

      {/* Data & Pipeline */}
      <div
        role="tabpanel"
        id="model-tabs-panel-data"
        aria-labelledby="model-tabs-tab-data"
        hidden={tab !== "data"}
        className="min-w-0"
      >
        {tab === "data" ? (
          <DataPanel
            data={datasetQuery.data}
            loading={datasetQuery.isLoading}
            error={datasetQuery.isError ? datasetQuery.error : null}
            onRetry={() => datasetQuery.refetch()}
          />
        ) : null}
      </div>

      {/* Limitations */}
      <div
        role="tabpanel"
        id="model-tabs-panel-limitations"
        aria-labelledby="model-tabs-tab-limitations"
        hidden={tab !== "limitations"}
        className="min-w-0"
      >
        {tab === "limitations" ? <LimitationsPanel /> : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Performance                                                                */
/* -------------------------------------------------------------------------- */

function PerformancePanel({
  info,
  report,
  loading,
  error,
  onRetry,
}: {
  info?: ModelInfo;
  report?: ModelingReport;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <ErrorState
        title="Modeling report unavailable"
        message={error instanceof Error ? error.message : "Could not load /model/report."}
        onRetry={onRetry}
      />
    );
  }
  if (loading || !report) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[300px] w-full rounded-xl" />
        <Skeleton className="h-[300px] w-full rounded-xl" />
      </div>
    );
  }
  const test = report.test_metrics;
  const policy = report.threshold_policy as Record<string, any>;
  const costOptimal = policy.cost_optimal ?? {};
  const costAssumptions = policy.cost_assumptions ?? {};
  const backtest = report.rolling_origin_backtest;
  const topK = report.test_top_k_summary;

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Test ROC-AUC"
          value={metric(test.roc_auc)}
          sub={`Validation ${metric(report.validation_metrics.roc_auc)}`}
          info="Discrimination across all thresholds on the held-out test split."
        />
        <KpiCard
          label="Test PR-AUC"
          value={metric(test.pr_auc)}
          sub={`Base churn rate ${formatPercent(test.churn_rate)}`}
          info="Precision-recall AUC is the primary selection metric on validation PR-AUC."
        />
        <KpiCard
          label="Precision @ threshold"
          value={formatPercent(test.precision)}
          sub={`Threshold ${formatPercent(test.threshold, 2)}`}
        />
        <KpiCard
          label="Recall @ threshold"
          value={formatPercent(test.recall)}
          sub={`Contact rate ${formatPercent(test.predicted_positive_rate)}`}
        />
        <KpiCard
          label="Top-5% ranking lift"
          value={`${formatNumber(topK.lift_vs_base_rate, 2)}×`}
          sub={`${formatPercent(topK.recall_at_k)} of churners captured in top ${formatNumber(topK.k)}`}
        />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-7">
          <SectionHeading
            eyebrow="Model selection"
            title="Candidate model comparison"
            subtitle="All candidates were fitted on the chronological train split and compared on validation. The test split was evaluated once for the selected model."
          />
          <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
            <table className="av-table min-w-[640px]">
              <caption className="sr-only">Candidate model comparison</caption>
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col" className="text-right">Train ROC</th>
                  <th scope="col" className="text-right">Train PR</th>
                  <th scope="col" className="text-right">Val ROC</th>
                  <th scope="col" className="text-right">Val PR</th>
                  <th scope="col" className="text-right">Val Brier</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(report.model_comparison).map(([name, blocks]) => {
                  const selected = name === report.selected_model.name;
                  return (
                    <tr key={name} className={selected ? "bg-brand-soft/60" : undefined}>
                      <th scope="row" className="text-left font-medium">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {MODEL_LABELS[name] ?? titleCase(name)}
                          {selected ? (
                            <Badge tone="brand">
                              <Check className="h-3 w-3" aria-hidden="true" /> Selected
                            </Badge>
                          ) : null}
                        </span>
                      </th>
                      <td className="text-right tabular">{metric(blocks.train.roc_auc)}</td>
                      <td className="text-right tabular">{metric(blocks.train.pr_auc)}</td>
                      <td className="text-right tabular">{metric(blocks.validation.roc_auc)}</td>
                      <td className="text-right tabular">{metric(blocks.validation.pr_auc)}</td>
                      <td className="text-right tabular">{metric(blocks.validation.brier_score)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            Selected by validation PR-AUC (regularized HistGradientBoosting: 0.135 vs Logistic
            Regression 0.122), while Logistic Regression still has higher validation ROC-AUC
            (0.784 vs 0.763). That trade-off is kept visible rather than hidden.
          </p>
        </Card>

        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-5">
          <SectionHeading
            eyebrow="Calibration"
            title="Calibration curve (test)"
            subtitle="Mean predicted risk vs observed churn rate on test quantile bins. The dashed line is perfect calibration."
          />
          <CalibrationChart points={test.calibration_curve} />
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            Post-hoc isotonic/Platt calibration was evaluated on validation and intentionally not
            applied: validation-fitted isotonic degraded test PR-AUC. Probabilities remain ranking
            signals.
          </p>
        </Card>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-6">
          <SectionHeading
            eyebrow="Held-out test split"
            title="Test performance at validation threshold"
            subtitle="Metrics use the validation-derived cost-optimal threshold; test rows were not used to select the model or threshold."
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <StatTile label="Precision" value={formatPercent(test.precision)} />
            <StatTile label="Recall" value={formatPercent(test.recall)} />
            <StatTile label="F1" value={formatPercent(test.f1)} />
            <StatTile label="Brier score" value={metric(test.brier_score, 4)} />
            <StatTile label="Test rows" value={formatNumber(test.rows)} hint={`${formatNumber(test.positives)} churners`} />
            <StatTile label="Predicted-positive rate" value={formatPercent(test.predicted_positive_rate)} />
          </div>
          <h3 className="mt-4 text-xs font-semibold text-ink">Confusion matrix (test)</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile label="True negatives" value={formatNumber(test.confusion_matrix.true_negative)} />
            <StatTile label="False positives" value={formatNumber(test.confusion_matrix.false_positive)} />
            <StatTile label="False negatives" value={formatNumber(test.confusion_matrix.false_negative)} />
            <StatTile label="True positives" value={formatNumber(test.confusion_matrix.true_positive)} />
          </div>
        </Card>

        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-6">
          <SectionHeading
            eyebrow="Stability"
            title="Temporal stability on test months"
            subtitle="Monthly discrimination at the validation threshold. Test months were not used to select the model or threshold."
          />
          <MonthlyStabilityChart rows={report.temporal_stability.test_by_month} height={230} />
          <div tabIndex={0} className="scroll-thin mt-3 max-w-full overflow-x-auto rounded-lg border border-line-subtle">
            <table className="av-table min-w-[560px]">
              <caption className="sr-only">Temporal stability by test month</caption>
              <thead>
                <tr>
                  <th scope="col">Snapshot</th>
                  <th scope="col" className="text-right">Rows</th>
                  <th scope="col" className="text-right">Churn rate</th>
                  <th scope="col" className="text-right">ROC-AUC</th>
                  <th scope="col" className="text-right">PR-AUC</th>
                  <th scope="col" className="text-right">Precision</th>
                  <th scope="col" className="text-right">Recall</th>
                </tr>
              </thead>
              <tbody>
                {report.temporal_stability.test_by_month.map((row) => (
                  <tr key={row.snapshot_date}>
                    <th scope="row" className="text-left font-medium">{formatShortDate(row.snapshot_date)}</th>
                    <td className="text-right tabular">{formatNumber(row.rows)}</td>
                    <td className="text-right tabular">{formatPercent(row.churn_rate)}</td>
                    <td className="text-right tabular">{metric(row.roc_auc)}</td>
                    <td className="text-right tabular">{metric(row.pr_auc)}</td>
                    <td className="text-right tabular">{formatPercent(row.precision)}</td>
                    <td className="text-right tabular">{formatPercent(row.recall)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            Seven snapshot dates with overlapping 60-day labels indicate direction rather than
            statistical certainty.
          </p>
        </Card>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-7">
          <SectionHeading
            eyebrow="Backtest"
            title="Rolling-origin walk-forward backtest"
            subtitle={backtest?.summary?.method ?? "Expanding-window walk-forward evaluation over test-period months."}
          />
          {!backtest || !backtest.summary ? (
            <EmptyState title="No backtest available" message="This deployment does not include a rolling-origin backtest block." />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
                <StatTile label="Mean ROC-AUC" value={metric(backtest.summary.mean_roc_auc)} />
                <StatTile label="Mean PR-AUC" value={metric(backtest.summary.mean_pr_auc)} />
                <StatTile label="Mean Brier" value={metric(backtest.summary.mean_brier_score, 4)} />
                <StatTile label="Mean precision" value={formatPercent(backtest.summary.mean_precision)} />
                <StatTile label="Mean recall" value={formatPercent(backtest.summary.mean_recall)} />
                <StatTile label="Mean F1" value={formatPercent(backtest.summary.mean_f1)} />
              </div>
              <div className="mt-4">
                <RollingOriginChart folds={backtest.folds} height={220} />
              </div>
              <div tabIndex={0} className="scroll-thin mt-3 max-w-full overflow-x-auto rounded-lg border border-line-subtle">
                <table className="av-table min-w-[640px]">
                  <caption className="sr-only">Rolling-origin backtest folds</caption>
                  <thead>
                    <tr>
                      <th scope="col">Test month</th>
                      <th scope="col" className="text-right">Train rows</th>
                      <th scope="col" className="text-right">Test rows</th>
                      <th scope="col" className="text-right">ROC-AUC</th>
                      <th scope="col" className="text-right">PR-AUC</th>
                      <th scope="col" className="text-right">Brier</th>
                      <th scope="col" className="text-right">Precision</th>
                      <th scope="col" className="text-right">Recall</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backtest.folds.map((fold) => (
                      <tr key={fold.snapshot_date}>
                        <th scope="row" className="text-left font-medium">{formatShortDate(fold.snapshot_date)}</th>
                        <td className="text-right tabular">{formatNumber(fold.train_rows)}</td>
                        <td className="text-right tabular">{formatNumber(fold.test_rows)}</td>
                        <td className="text-right tabular">{metric(fold.roc_auc)}</td>
                        <td className="text-right tabular">{metric(fold.pr_auc)}</td>
                        <td className="text-right tabular">{metric(fold.brier_score, 4)}</td>
                        <td className="text-right tabular">{formatPercent(fold.precision)}</td>
                        <td className="text-right tabular">{formatPercent(fold.recall)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                {backtest.note ??
                  "Each fold retrains a fresh pipeline clone on observed history up to 61 days before the test month and scores with the fixed threshold."}
              </p>
            </>
          )}
        </Card>

        <div className="min-w-0 space-y-4 xl:col-span-5">
          <Card className="min-w-0 p-4 sm:p-5">
            <SectionHeading
              eyebrow="Policy"
              title="Cost-optimal threshold policy (validation)"
              subtitle="Illustrative business costs; thresholds are selected on validation data only."
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <StatTile label="Decision threshold" value={formatPercent(policy.decision_threshold ?? info?.decision_threshold, 2)} />
              <StatTile label="Capacity threshold" value={formatPercent(policy.capacity_threshold, 2)} />
              <StatTile
                label="Cost-optimal expected cost"
                value={formatCompactCurrency(costOptimal.expected_cost)}
                hint={`${formatCurrency(costAssumptions.cost_false_negative)} per missed churner · ${formatCurrency(costAssumptions.cost_false_positive)} per outreach`}
              />
              <StatTile
                label="Cost-optimal validation precision / recall"
                value={`${formatPercent(costOptimal.precision)} / ${formatPercent(costOptimal.recall)}`}
                hint={`Contact rate ${formatPercent(costOptimal.contact_rate)}`}
              />
            </div>
          </Card>

          <Card className="min-w-0 p-4 sm:p-5">
            <SectionHeading
              eyebrow="Serving bands"
              title="Test risk bands & top-5% ranking"
              subtitle="Validation-derived risk bands and ranking metrics on the held-out test split."
            />
            <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
              <table className="av-table min-w-[340px]">
                <caption className="sr-only">Test churn rate by predicted risk band</caption>
                <thead>
                  <tr>
                    <th scope="col">Risk band</th>
                    <th scope="col" className="text-right">Predicted accounts</th>
                    <th scope="col" className="text-right">Actual churn rate</th>
                  </tr>
                </thead>
                <tbody>
                  {(["high", "medium", "low"] as RiskBand[]).map((band) => (
                    <tr key={band}>
                      <th scope="row" className="text-left font-medium">{titleCase(band)} risk</th>
                      <td className="text-right tabular">
                        {formatNumber(report.test_risk_band_summary[band]?.predicted_accounts)}
                      </td>
                      <td className="text-right tabular">
                        {formatPercent(report.test_risk_band_summary[band]?.actual_churn_rate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <StatTile label="Top-k accounts" value={formatNumber(topK.k)} hint={`Top ${formatPercent(topK.k_fraction * 100, 0)} of test rows`} />
              <StatTile label="Churners captured" value={`${formatNumber(topK.positives_captured)} / ${formatNumber(topK.total_positives)}`} hint={`Recall ${formatPercent(topK.recall_at_k)}`} />
              <StatTile label="Lift vs base rate" value={`${formatNumber(topK.lift_vs_base_rate, 2)}×`} hint={`Precision ${formatPercent(topK.precision_at_k)}`} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Explainability                                                             */
/* -------------------------------------------------------------------------- */

function ExplainabilityPanel({
  report,
  loading,
  error,
  onRetry,
  accountId,
  onAccountChange,
}: {
  report?: ExplainReport;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  accountId: number | null;
  onAccountChange: (value: string) => void;
}) {
  const localExplanations = report?.shap.local_explanations ?? [];
  const occlusionExplanations = report?.local_explanations ?? [];
  const usingShap = localExplanations.length > 0;
  const options = usingShap ? localExplanations : occlusionExplanations;
  const selectedId = accountId && options.some((item) => item.account_id === accountId)
    ? accountId
    : options[0]?.account_id;
  const selectedShap = localExplanations.find((item) => item.account_id === selectedId);
  const selectedOcclusion = occlusionExplanations.find((item) => item.account_id === selectedId);

  if (error) {
    return (
      <ErrorState
        title="Explainability report unavailable"
        message={error instanceof Error ? error.message : "Could not load /model/explain."}
        onRetry={onRetry}
      />
    );
  }
  if (loading || !report) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[280px] w-full rounded-xl" />
        <Skeleton className="h-[320px] w-full rounded-xl" />
      </div>
    );
  }

  const shapGlobal = [...(report.shap.global_mean_abs_shap ?? [])]
    .sort((a, b) => b.mean_abs_shap_log_odds - a.mean_abs_shap_log_odds)
    .slice(0, 10)
    .map((row) => ({ label: humanizeFeature(row.feature), value: row.mean_abs_shap_log_odds }));
  const permutation = [...report.global_permutation_importance.features]
    .sort((a, b) => b.importance_mean - a.importance_mean)
    .slice(0, 10)
    .map((row) => ({ label: humanizeFeature(row.feature), value: row.importance_mean }));
  const shapLocalRows = (selectedShap?.top_reasons ?? []).map((reason) => ({
    label: humanizeFeature(reason.feature),
    value: reason.shap_value_log_odds,
  }));

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Card className="min-w-0 p-4 sm:p-5">
          <SectionHeading
            eyebrow="Global explanation"
            title="Global SHAP importance"
            subtitle="Mean absolute SHAP value in log-odds, grouped back to original features."
          />
          {report.shap.available && shapGlobal.length ? (
            <HorizontalBarChart rows={shapGlobal} height={320} labelWidth={190} />
          ) : (
            <InfoNote tone="warning">
              {report.shap.reason ?? "SHAP values are unavailable for this model; permutation importance is shown instead."}
            </InfoNote>
          )}
        </Card>
        <Card className="min-w-0 p-4 sm:p-5">
          <SectionHeading
            eyebrow="Global explanation"
            title="Permutation importance"
            subtitle={`${report.global_permutation_importance.method} · ${formatNumber(report.global_permutation_importance.sample_rows)} sample rows · ${report.global_permutation_importance.n_repeats} repeats.`}
          />
          <HorizontalBarChart rows={permutation} height={320} labelWidth={190} color="var(--av-chart-2)" />
        </Card>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <SectionHeading
          eyebrow="Local explanation"
          title="Why did the model flag this account?"
          subtitle="Select an account to compare feature contributions from SHAP (log-odds) and the model-agnostic baseline-replacement explanation."
          actions={
            options.length ? (
              <SelectField
                label="Account"
                hideLabel
                value={selectedId ? String(selectedId) : ""}
                onChange={onAccountChange}
                options={options.map((item) => ({
                  value: String(item.account_id),
                  label: `Account #${item.account_id} · ${formatPercent(item.churn_probability)} · ${titleCase(item.risk_band)} risk`,
                }))}
                className="w-full sm:w-[300px]"
              />
            ) : null
          }
        />
        {!selectedShap && !selectedOcclusion ? (
          <EmptyState
            title="No local explanations available"
            message="This explainability report does not include local account examples."
          />
        ) : (
          <div className="grid min-w-0 gap-5 xl:grid-cols-2">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  {selectedShap
                    ? `SHAP local explanation · Account #${selectedShap.account_id}`
                    : `Occlusion explanation · Account #${selectedOcclusion?.account_id}`}
                </h3>
                <Badge tone={selectedShap ? riskTone(selectedShap.risk_band) : "neutral"}>
                  {formatPercent(selectedShap?.churn_probability ?? selectedOcclusion?.churn_probability)}{" "}
                  {selectedShap ? "· " + titleCase(selectedShap.risk_band) + " risk" : ""}
                </Badge>
              </div>
              {selectedShap ? (
                <>
                  <HorizontalBarChart
                    rows={shapLocalRows}
                    height={280}
                    labelWidth={180}
                    valueFormatter={(value) => `${value > 0 ? "+" : ""}${value.toFixed(2)}`}
                    color="var(--av-chart-1)"
                  />
                  <div tabIndex={0} className="scroll-thin mt-3 max-w-full overflow-x-auto rounded-lg border border-line-subtle">
                    <table className="av-table min-w-[360px]">
                      <caption className="sr-only">SHAP local feature contributions in log-odds</caption>
                      <thead>
                        <tr>
                          <th scope="col">Feature</th>
                          <th scope="col" className="text-right">Account value</th>
                          <th scope="col" className="text-right">SHAP (log-odds)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedShap.top_reasons.map((reason) => (
                          <tr key={reason.feature}>
                            <th scope="row" className="text-left font-medium">{humanizeFeature(reason.feature)}</th>
                            <td className="text-right tabular">{reason.value ?? "-"}</td>
                            <td className="text-right font-medium tabular">
                              {reason.shap_value_log_odds > 0 ? "+" : ""}
                              {reason.shap_value_log_odds.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                    {report.shap.note ?? "Positive SHAP values push predicted churn risk up; negative values push it down."}
                  </p>
                </>
              ) : (
                <InfoNote>SHAP is not available for this selected model; occlusion contributions are shown on the right.</InfoNote>
              )}
            </div>

            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  Baseline-replacement explanation · Account #{selectedOcclusion?.account_id ?? selectedId}
                </h3>
              </div>
              {selectedOcclusion ? (
                <>
                  <DriverBarsChart reasons={selectedOcclusion.top_reasons} height={280} />
                  <div tabIndex={0} className="scroll-thin mt-3 max-w-full overflow-x-auto rounded-lg border border-line-subtle">
                    <table className="av-table min-w-[420px]">
                      <caption className="sr-only">Occlusion contributions for selected account</caption>
                      <thead>
                        <tr>
                          <th scope="col">Feature</th>
                          <th scope="col" className="text-right">Account value</th>
                          <th scope="col" className="text-right">If baseline</th>
                          <th scope="col" className="text-right">Contribution</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedOcclusion.top_reasons.map((reason) => (
                          <tr key={reason.feature}>
                            <th scope="row" className="text-left font-medium">{humanizeFeature(reason.feature)}</th>
                            <td className="text-right tabular">{reason.value ?? "-"}</td>
                            <td className="text-right tabular">{formatPercent(reason.probability_if_baseline)}</td>
                            <td className="text-right"><DeltaChip value={reason.contribution} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                    {selectedOcclusion.method}. Baseline {formatPercent(selectedOcclusion.baseline_probability)} ·
                    predicted {formatPercent(selectedOcclusion.churn_probability)} · {formatShortDate(selectedOcclusion.snapshot_date)}.
                  </p>
                </>
              ) : (
                <InfoNote>The occlusion explanation for this account is not included in the report.</InfoNote>
              )}
            </div>
          </div>
        )}
      </Card>

      <Card className="min-w-0 p-4 sm:p-5">
        <SectionHeading
          eyebrow="Exploratory segmentation"
          title="Behavioral segments"
          subtitle="KMeans segments are descriptive groupings of synthetic behavioral features, not validated customer archetypes."
          actions={
            report.segmentation.useful ? (
              <Badge tone="brand">k = {report.segmentation.k} · silhouette {formatNumber(report.segmentation.silhouette_score, 3)}</Badge>
            ) : (
              <Badge tone="neutral">Not surfaced</Badge>
            )
          }
        />
        {report.segmentation.useful && report.segmentation.segments ? (
          <>
            <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
              <table className="av-table min-w-[520px]">
                <caption className="sr-only">Exploratory behavioral segments</caption>
                <thead>
                  <tr>
                    <th scope="col">Segment</th>
                    <th scope="col" className="text-right">Rows</th>
                    <th scope="col" className="text-right">Share</th>
                    <th scope="col" className="text-right">Churn rate</th>
                    <th scope="col" className="text-right">Mean MRR</th>
                  </tr>
                </thead>
                <tbody>
                  {report.segmentation.segments.map((segment) => (
                    <tr key={segment.segment}>
                      <th scope="row" className="text-left font-medium">{titleCase(segment.segment)}</th>
                      <td className="text-right tabular">{formatNumber(segment.rows)}</td>
                      <td className="text-right tabular">{formatPercent(segment.share_of_rows)}</td>
                      <td className="text-right tabular">{formatPercent(segment.churn_rate)}</td>
                      <td className="text-right tabular">{formatCurrency(segment.mean_mrr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
              Decision rule: {report.segmentation.decision_rule}. Features used:{" "}
              {(report.segmentation.features_used ?? []).map(humanizeFeature).join(", ")}. Not forced
              into serving decisions.
            </p>
          </>
        ) : (
          <InfoNote>
            Segmentation usefulness rule not met in this report, so segments are not surfaced as a
            headline finding.
          </InfoNote>
        )}
      </Card>
    </div>
  );
}

function riskTone(band: string): "high" | "medium" | "low" | "neutral" {
  return band === "high" || band === "medium" || band === "low" ? band : "neutral";
}

/* -------------------------------------------------------------------------- */
/* Drift                                                                      */
/* -------------------------------------------------------------------------- */

function DriftPanel({
  data,
  loading,
  error,
  onRetry,
}: {
  data?: ModelDriftResponse;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <ErrorState
        title="Drift report unavailable"
        message={error instanceof Error ? error.message : "Could not load /model/drift."}
        onRetry={onRetry}
      />
    );
  }
  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-[300px] w-full rounded-xl" />
        <Skeleton className="h-[320px] w-full rounded-xl" />
      </div>
    );
  }
  const score = data.score_drift;
  const driftTone = score.drift_level === "high" ? "high" : score.drift_level === "moderate" ? "medium" : "low";
  return (
    <div className="min-w-0 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Score PSI drift"
          value={formatNumber(score.psi, 3)}
          sub={
            <span className="inline-flex items-center gap-1.5">
              <Badge tone={driftTone} className="capitalize">{titleCase(score.drift_level)} drift</Badge>
              <span>thresholds {data.psi_thresholds.low_lt} / {data.psi_thresholds.moderate_lt}</span>
            </span>
          }
        />
        <KpiCard
          label="Reference mean risk"
          value={formatPercent(score.reference_mean, 2)}
          sub={`${data.reference_period.name}: ${formatShortDate(data.reference_period.start_date)} – ${formatShortDate(data.reference_period.end_date)}`}
        />
        <KpiCard
          label="Current mean risk"
          value={formatPercent(score.current_mean, 2)}
          sub={`${data.current_period.name}: ${formatShortDate(data.current_period.start_date)} – ${formatShortDate(data.current_period.end_date)}`}
        />
        <KpiCard
          label="Monitored features"
          value={formatNumber(data.features.length)}
          sub={`${formatNumber(data.months.length)} monthly snapshots · reference ${formatNumber(data.reference_period.rows)} rows / current ${formatNumber(data.current_period.rows)} rows`}
        />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-7">
          <SectionHeading
            eyebrow="Monthly monitoring"
            title="Score drift and observed churn"
            subtitle="Mean predicted probability versus observed 60-day churn by monthly snapshot. Observed churn is shown only for fully observed months."
          />
          <DriftScoreChart months={data.months} height={280} />
          <InfoNote className="mt-3">{data.note}</InfoNote>
        </Card>
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-5">
          <SectionHeading
            eyebrow="Band share shift"
            title="Risk-band share: reference vs current"
            subtitle="Share of scored rows in each band in the reference (train) and current (test) windows."
          />
          <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
            <table className="av-table min-w-[300px]">
              <caption className="sr-only">Risk band share shift between reference and current windows</caption>
              <thead>
                <tr>
                  <th scope="col">Band</th>
                  <th scope="col" className="text-right">Reference</th>
                  <th scope="col" className="text-right">Current</th>
                </tr>
              </thead>
              <tbody>
                {(["high", "medium", "low"] as RiskBand[]).map((band) => (
                  <tr key={band}>
                    <th scope="row" className="text-left font-medium">{titleCase(band)} risk</th>
                    <td className="text-right tabular">{formatPercent(score.reference_risk_band_share?.[band])}</td>
                    <td className="text-right tabular">{formatPercent(score.current_risk_band_share?.[band])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <InfoNote className="mt-3">
            PSI compares train-window and test-window distributions on saved scored history with
            conventional 0.10 / 0.25 reference thresholds. This is an offline diagnostic, not a
            live production alarm.
          </InfoNote>
        </Card>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-6">
          <SectionHeading
            eyebrow="Feature drift"
            title="Feature PSI (top 10)"
            subtitle="Population Stability Index by feature. Dashed references mark the moderate (0.10) and high (0.25) thresholds."
          />
          <PsiFeatureChart features={data.features} thresholds={data.psi_thresholds} height={320} />
        </Card>
        <Card className="min-w-0 overflow-hidden xl:col-span-6">
          <div className="border-b border-line-subtle px-4 py-3 sm:px-5">
            <SectionHeading
              title="Feature drift detail"
              subtitle="Why tenure_days shifts most as the synthetic panel matures: newer accounts enter the test window with shorter tenure."
              className="mb-0"
            />
          </div>
          <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto">
            <table className="av-table min-w-[560px]">
              <caption className="sr-only">PSI drift by feature</caption>
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col">Type</th>
                  <th scope="col" className="text-right">PSI</th>
                  <th scope="col">Level</th>
                  <th scope="col">Reference / current summary</th>
                </tr>
              </thead>
              <tbody>
                {[...data.features].sort((a, b) => b.psi - a.psi).map((row) => (
                  <tr key={row.feature}>
                    <th scope="row" className="text-left font-medium">{humanizeFeature(row.feature)}</th>
                    <td className="text-xs capitalize text-ink-2">{row.feature_type}</td>
                    <td className="text-right tabular">{formatNumber(row.psi, 3)}</td>
                    <td><Badge tone={driftToneFor(row.drift_level)} className="capitalize">{row.drift_level}</Badge></td>
                    <td className="text-xs text-ink-2">
                      {row.reference_summary} → {row.current_summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

function driftToneFor(level: string): "high" | "medium" | "low" {
  return level === "high" ? "high" : level === "moderate" ? "medium" : "low";
}

/* -------------------------------------------------------------------------- */
/* Data & Pipeline                                                            */
/* -------------------------------------------------------------------------- */

function DataPanel({
  data,
  loading,
  error,
  onRetry,
}: {
  data?: DatasetOverview;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <ErrorState
        title="Dataset overview unavailable"
        message={error instanceof Error ? error.message : "Could not load /model/dataset."}
        onRetry={onRetry}
      />
    );
  }
  if (loading || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[260px] w-full rounded-xl" />
        <Skeleton className="h-[320px] w-full rounded-xl" />
      </div>
    );
  }
  const manifest = (data.manifest ?? {}) as Record<string, any>;
  const eda = (data.eda_summary ?? {}) as Record<string, any>;
  const serving = (data.serving_meta ?? {}) as Record<string, any>;
  const generation = (manifest.generation_manifest ?? {}) as Record<string, any>;
  const rowCounts = (generation.row_counts ?? {}) as Record<string, number>;
  const splitCounts = (manifest.split_counts ?? {}) as Record<string, any>;
  const numericFeatures: string[] = manifest.numeric_features ?? [];
  const categoricalFeatures: string[] = manifest.categorical_features ?? [];
  const servingBands = (serving.risk_band_counts ?? {}) as Record<string, number>;
  const documentation: Record<string, string> = data.documentation ?? {};

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-7">
          <SectionHeading
            eyebrow="Lineage"
            title="Dataset version & lineage"
            subtitle="Every exported modeling dataset is versioned with a manifest, fingerprint, split policy, and feature schema."
          />
          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              ["Version label", manifest.version_label, true],
              ["Dataset version ID", manifest.dataset_version_id !== undefined ? String(manifest.dataset_version_id) : "-", false],
              [
                "Observation window",
                manifest.observation_start_date && manifest.observation_end_date
                  ? `${formatDate(manifest.observation_start_date)} → ${formatDate(manifest.observation_end_date)}`
                  : "-",
                false,
              ],
              ["Random seed", manifest.seed !== undefined ? String(manifest.seed) : "-", false],
              ["Generator version", manifest.generator_version ?? "-", false],
              ["Feature schema", manifest.feature_schema_version ?? "-", false],
              ["Label definition", manifest.label_definition_version ?? "-", false],
              ["Prediction horizon", manifest.horizon_days ? `${manifest.horizon_days} days` : "-", false],
              ["Model features", `${manifest.model_features?.length ?? numericFeatures.length + categoricalFeatures.length} (${numericFeatures.length} numeric, ${categoricalFeatures.length} categorical)`, false],
              ["Total snapshot rows", manifest.total_rows !== undefined ? formatNumber(manifest.total_rows) : "-", false],
              ["Censored rows", manifest.censored_rows !== undefined ? formatNumber(manifest.censored_rows) : "-", false],
              ["Excluded rows", manifest.excluded_rows !== undefined ? formatNumber(manifest.excluded_rows) : "-", false],
            ].map(([label, value, mono]) => (
              <div key={String(label)} className="rounded-lg border border-line-subtle bg-subtle/60 px-3 py-2.5">
                <dt className="av-eyebrow">{label}</dt>
                <dd className={cn("mt-1 text-xs font-medium text-ink", mono && "break-all font-mono text-[11px]")}>{String(value ?? "-")}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 space-y-2">
            <div className="rounded-lg border border-line-subtle bg-subtle/60 px-3 py-2.5">
              <p className="av-eyebrow">Config hash</p>
              <p className="mt-1 break-all font-mono text-[11px] leading-relaxed text-ink-2">{manifest.config_hash ?? "-"}</p>
            </div>
            <div className="rounded-lg border border-line-subtle bg-subtle/60 px-3 py-2.5">
              <p className="av-eyebrow">Dataset fingerprint</p>
              <p className="mt-1 break-all font-mono text-[11px] leading-relaxed text-ink-2">{manifest.dataset_fingerprint ?? "-"}</p>
            </div>
          </div>
        </Card>

        <div className="min-w-0 space-y-4 xl:col-span-5">
          <Card className="min-w-0 p-4 sm:p-5">
            <SectionHeading
              eyebrow="Serving snapshot"
              title="Deployment metadata"
              subtitle="What the live application is serving right now."
            />
            <dl className="space-y-2 text-xs">
              {[
                ["Snapshot date", serving.snapshot_date ?? "-"],
                ["Accounts scored", serving.accounts_scored !== undefined ? formatNumber(serving.accounts_scored) : "-"],
                ["History rows", serving.history_rows !== undefined ? formatNumber(serving.history_rows) : "-"],
                ["History snapshots", serving.history_snapshot_dates !== undefined ? formatNumber(serving.history_snapshot_dates) : "-"],
                ["History range", serving.history_start_date && serving.history_end_date ? `${formatDate(serving.history_start_date)} → ${formatDate(serving.history_end_date)}` : "-"],
                ["Model name", serving.model_name ?? "-"],
                ["Decision threshold", formatPercent(serving.decision_threshold, 2)],
                ["Risk bands (high / medium / low)", `${formatNumber(servingBands.high)} / ${formatNumber(servingBands.medium)} / ${formatNumber(servingBands.low)}`],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex items-start justify-between gap-3">
                  <dt className="text-ink-3">{label}</dt>
                  <dd className="text-right font-medium text-ink tabular">{String(value)}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="min-w-0 p-4 sm:p-5">
            <SectionHeading eyebrow="Documentation" title="Source & model cards" level={3} />
            <ul className="space-y-2 text-xs">
              <li>
                <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className="av-link inline-flex items-center gap-1">
                  API reference (Swagger) <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </li>
              {Object.entries(documentation)
                .filter(([key]) => key !== "github")
                .map(([key, path]) => (
                  <li key={key}>
                    <a
                      href={`${GITHUB_DOCS.readme.replace("/blob/main/README.md", "")}/blob/main/${path}`}
                      target="_blank"
                      rel="noreferrer"
                      className="av-link inline-flex items-center gap-1"
                    >
                      {titleCase(key)} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
            </ul>
          </Card>
        </div>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <SectionHeading
          eyebrow="Chronological splits"
          title="Train / validation / test windows"
          subtitle="Splits preserve time order with 61-day embargo gaps; the test split is evaluated once for the selected model."
        />
        <div className="grid gap-3 md:grid-cols-3">
          {(["train", "validation", "test"] as const).map((split) => {
            const splitData = splitCounts[split] ?? {};
            return (
              <div key={split} className="av-card-subtle p-4">
                <p className="av-eyebrow">{split}</p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {formatDate(splitData.start_date)} → {formatDate(splitData.end_date)}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <StatTile label="Rows" value={formatNumber(splitData.rows)} />
                  <StatTile label="Positives" value={formatNumber(splitData.positives)} />
                  <StatTile label="Negatives" value={formatNumber(splitData.negatives)} />
                  <StatTile label="Churn rate" value={formatPercent(splitData.churn_rate)} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-6">
          <SectionHeading
            eyebrow="Synthetic core"
            title="Generated InsightFlow rows"
            subtitle="Core synthetic generation volumes recorded in the dataset manifest."
          />
          <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
            <table className="av-table min-w-[320px]">
              <caption className="sr-only">Synthetic core row counts</caption>
              <thead>
                <tr>
                  <th scope="col">Table / entity</th>
                  <th scope="col" className="text-right">Rows</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(rowCounts).map(([key, value]) => (
                  <tr key={key}>
                    <th scope="row" className="text-left font-medium">{titleCase(key)}</th>
                    <td className="text-right tabular">{formatNumber(value)}</td>
                  </tr>
                ))}
                {Object.keys(rowCounts).length === 0 ? (
                  <tr><td colSpan={2} className="text-ink-3">Row counts are not present in this artifact.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            {manifest.total_rows !== undefined
              ? `${formatNumber(manifest.total_rows)} total snapshots including modeled and excluded rows. `
              : ""}
            {eda.overall_observed_churn_rate !== undefined
              ? `Overall observed 60-day churn rate among labeled snapshots: ${formatPercent(eda.overall_observed_churn_rate)}.`
              : "All data is synthetic; no real customer records are used."}
          </p>
        </Card>

        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-6">
          <SectionHeading
            eyebrow="Feature schema"
            title="Model feature groups"
            subtitle="IDs, labels, and snapshot dates are excluded from the model feature set to prevent leakage."
          />
          <div className="space-y-3">
            <div>
              <p className="av-eyebrow mb-2">Numeric features ({numericFeatures.length})</p>
              <div className="flex flex-wrap gap-1.5">
                {numericFeatures.map((feature) => (
                  <span key={feature} className="av-pill" title={feature}>{humanizeFeature(feature)}</span>
                ))}
              </div>
            </div>
            <div>
              <p className="av-eyebrow mb-2">Categorical features ({categoricalFeatures.length})</p>
              <div className="flex flex-wrap gap-1.5">
                {categoricalFeatures.map((feature) => (
                  <span key={feature} className="av-pill av-pill-brand" title={feature}>{humanizeFeature(feature)}</span>
                ))}
              </div>
            </div>
          </div>
          <InfoNote className="mt-4">
            Feature schema {manifest.feature_schema_version ?? "v2"} · Label definition{" "}
            {manifest.label_definition_version ?? "d1-d5-v1"} · All data is synthetic. Excluded:
            IDs, labels, target churn date, snapshot date.
          </InfoNote>
        </Card>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Limitations                                                                */
/* -------------------------------------------------------------------------- */

const LIMITATIONS: Array<{ title: string; body: string }> = [
  {
    title: "Synthetic data only",
    body: "Every InsightFlow account, user, event, invoice, and outcome is generated with Python, Faker, and NumPy. No real customer data or PII is used. Metrics describe the synthetic data-generating process, not a real SaaS portfolio.",
  },
  {
    title: "Associations, not causal effects",
    body: "Feature contributions, suggested playbooks, and the Scenario Lab describe model behavior or hypothetical arithmetic. There is no randomized intervention or credible causal identification; contacted accounts would not necessarily churn or be saved as assumed.",
  },
  {
    title: "Ranking signal, not calibrated guarantee",
    body: "Probabilities are ranking signals with modest precision (9.4% on test at the cost-optimal threshold) against a low churn base rate (3.84%). Post-hoc isotonic/Platt calibration was evaluated on validation and intentionally not applied because validation-fitted isotonic degraded test PR-AUC.",
  },
  {
    title: "Thresholds and costs are illustrative",
    body: "The $2,400 missed-churner cost, $150 outreach cost, and 5% capacity reference are illustrative assumptions. The cost-optimal threshold and validation-derived risk bands should be replaced with real business costs before any operational use.",
  },
  {
    title: "Renewal-timing dominance",
    body: "days_to_renewal is a dominant global feature. Risk spikes near renewal dates are useful for prioritization but can reflect calendar timing as much as account health; pair model scores with the engagement and billing signals on Account 360.",
  },
  {
    title: "Monthly stability sample size",
    body: "Monthly test metrics span seven snapshot dates with overlapping 60-day labels; they indicate direction rather than statistical certainty, and uncertainty intervals are not estimated. The 7-fold rolling-origin backtest retrains each fold on expanding history and reports its own mean metrics.",
  },
  {
    title: "Offline drift diagnostic",
    body: "PSI compares train and test windows on saved scored history. This is an offline diagnostic, not a live production alarm. tenure_days drift is expected as the synthetic panel matures and newer accounts enter the test window.",
  },
  {
    title: "Segmentation is exploratory",
    body: "KMeans segments are descriptive groupings of synthetic behavioral features, not validated customer archetypes, and are not forced into operational decisions or serving surfaces.",
  },
  {
    title: "Operational constraints",
    body: "The project does not use real PII, does not evaluate fairness across protected groups, uses a single currency (USD), and does not model trials, mid-cycle proration, discounts, refunds, taxes, or multi-product expansion. Averta is read-only decision support, not an automated action system.",
  },
];

function LimitationsPanel() {
  return (
    <div className="min-w-0 space-y-4">
      <InfoNote tone="warning">
        <span className="font-semibold text-ink">What this model is and is not: </span>
        A transparent synthetic-data demonstration of account-level churn scoring, evaluation,
        explainability, and threshold economics. It is not validated for real-world lending,
        pricing, customer treatment, or automated retention decisions.
      </InfoNote>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {LIMITATIONS.map((item, index) => (
          <Card key={item.title} className="min-w-0 p-4 sm:p-5">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-subtle text-[11px] font-semibold text-ink-2">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h2 className="text-sm font-semibold text-ink">{item.title}</h2>
            </div>
            <p className="text-xs leading-relaxed text-ink-2">{item.body}</p>
          </Card>
        ))}
      </div>
      <Card className="min-w-0 p-4 sm:p-5">
        <SectionHeading
          eyebrow="Read next"
          title="Inspect the evidence yourself"
          subtitle="The model card, data card, architecture, and API reference go deeper than this summary."
        />
        <div className="flex flex-wrap gap-2">
          <a href={GITHUB_DOCS.modelCard} target="_blank" rel="noreferrer" className="av-btn av-btn-secondary av-btn-sm">
            Model card <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a href={GITHUB_DOCS.dataCard} target="_blank" rel="noreferrer" className="av-btn av-btn-secondary av-btn-sm">
            Data card <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a href={GITHUB_DOCS.architecture} target="_blank" rel="noreferrer" className="av-btn av-btn-secondary av-btn-sm">
            Architecture <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className="av-btn av-btn-secondary av-btn-sm">
            API docs <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </Card>
    </div>
  );
}

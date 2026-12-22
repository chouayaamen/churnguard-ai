import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  MrrAtRiskChart,
  RenewalCalendarChart,
  RiskValueMatrixChart,
  SegmentChurnChart,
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
  RiskPill,
  SectionHeading,
  SelectField,
  Skeleton,
  Tabs,
} from "../components/ui";
import {
  apiGet,
  type MrrHistoryResponse,
  type RenewalsResponse,
  type RiskBand,
  type RiskMoversResponse,
  type RiskValueMatrixResponse,
  type ScenarioResponse,
  type SegmentsResponse,
  type SummaryResponse,
} from "../lib/api";
import {
  cn,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  formatSignedPoints,
  humanizeFeature,
  titleCase,
} from "../lib/format";
import { usePageMeta } from "../lib/usePageMeta";

const PLAN_OPTIONS = [
  { value: "all", label: "All plans" },
  { value: "enterprise", label: "Enterprise" },
  { value: "professional", label: "Professional" },
  { value: "starter", label: "Starter" },
];
const SIZE_OPTIONS = [
  { value: "all", label: "All company sizes" },
  { value: "large_enterprise", label: "Large Enterprise" },
  { value: "medium_business", label: "Medium Business" },
  { value: "small_business", label: "Small Business" },
  { value: "startup", label: "Startup" },
];
const CYCLE_OPTIONS = [
  { value: "all", label: "All billing cycles" },
  { value: "annual", label: "Annual" },
  { value: "monthly", label: "Monthly" },
];
type SegmentDimension = "plan" | "company_size" | "billing_cycle";
const SEGMENT_PARAM: Record<SegmentDimension, string> = {
  plan: "plan",
  company_size: "company_size",
  billing_cycle: "billing_cycle",
};
const SEGMENT_TABS: Array<{ value: SegmentDimension; label: string }> = [
  { value: "plan", label: "Plan" },
  { value: "company_size", label: "Size" },
  { value: "billing_cycle", label: "Billing" },
];

function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(handle);
  }, [value, delay]);
  return debounced;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function parseBand(value: string | null): RiskBand {
  return value === "low" || value === "medium" || value === "high" ? value : "high";
}

function signedMoney(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatCompactCurrency(Math.abs(value))}`;
}

export default function RevenueCommandCenter() {
  usePageMeta(
    "Overview - Averta",
    "Portfolio MRR exposure, renewals, risk movers, segment risk, and hypothetical retention scenarios.",
  );
  const [searchParams, setSearchParams] = useSearchParams();

  const plan = searchParams.get("plan") ?? "all";
  const size = searchParams.get("size") ?? "all";
  const cycle = searchParams.get("cycle") ?? "all";
  const moversDirection = searchParams.get("movers") === "down" ? "down" : "up";
  const segmentParam = searchParams.get("segment");
  const segment: SegmentDimension =
    segmentParam === "size"
      ? "company_size"
      : segmentParam === "billing"
        ? "billing_cycle"
        : "plan";
  const scenarioBand = parseBand(searchParams.get("scenario_band"));
  const coverageRaw = Number(searchParams.get("coverage"));
  const successRaw = Number(searchParams.get("success"));
  const coverage = Number.isFinite(coverageRaw) && searchParams.has("coverage")
    ? clamp(coverageRaw, 0.1, 1)
    : 1;
  const successRate = Number.isFinite(successRaw) && searchParams.has("success")
    ? clamp(successRaw, 0, 0.5)
    : 0.2;
  const debouncedCoverage = useDebouncedValue(coverage, 250);
  const debouncedSuccess = useDebouncedValue(successRate, 250);

  const write = (patch: Record<string, string | null>, options?: { replace?: boolean }) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    });
    setSearchParams(next, { replace: options?.replace ?? false });
  };

  const segmentApiParam = SEGMENT_PARAM[segment];
  const filtered = {
    plan: plan === "all" ? undefined : plan,
    company_size: size === "all" ? undefined : size,
    billing_cycle: cycle === "all" ? undefined : cycle,
  };
  const hasFilters = plan !== "all" || size !== "all" || cycle !== "all";

  const summaryQuery = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: () => apiGet<SummaryResponse>("/analytics/summary"),
    staleTime: 60_000,
  });
  const allHistoryQuery = useQuery({
    queryKey: ["mrr-history", "all"],
    queryFn: () => apiGet<MrrHistoryResponse>("/analytics/mrr-at-risk-history"),
    staleTime: 60_000,
  });
  const historyQuery = useQuery({
    queryKey: ["mrr-history", filtered],
    queryFn: () => apiGet<MrrHistoryResponse>("/analytics/mrr-at-risk-history", filtered),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
  const renewalsQuery = useQuery({
    queryKey: ["renewals", filtered],
    queryFn: () => apiGet<RenewalsResponse>("/analytics/renewals", { ...filtered, months: 12 }),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
  const moversQuery = useQuery({
    queryKey: ["risk-movers", moversDirection, filtered],
    queryFn: () =>
      apiGet<RiskMoversResponse>("/analytics/risk-movers", {
        direction: moversDirection,
        limit: 8,
        ...filtered,
      }),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
  const matrixQuery = useQuery({
    queryKey: ["risk-value-matrix"],
    queryFn: () => apiGet<RiskValueMatrixResponse>("/analytics/risk-value-matrix"),
    staleTime: 60_000,
  });
  const segmentsQuery = useQuery({
    queryKey: ["segments"],
    queryFn: () => apiGet<SegmentsResponse>("/analytics/segments"),
    staleTime: 60_000,
  });
  const scenarioQuery = useQuery({
    queryKey: ["retention-scenario", scenarioBand, debouncedCoverage, debouncedSuccess],
    queryFn: () =>
      apiGet<ScenarioResponse>("/analytics/retention-scenario", {
        risk_band: scenarioBand,
        contact_coverage_fraction: debouncedCoverage,
        hypothetical_success_rate: debouncedSuccess,
      }),
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  });

  const summary = summaryQuery.data;
  const allMonths = allHistoryQuery.data?.months ?? [];
  const latestAll = allMonths.length ? allMonths[allMonths.length - 1] : null;
  const priorAll = allMonths.length > 1 ? allMonths[allMonths.length - 2] : null;
  const months = historyQuery.data?.months ?? [];
  const latestMonth = months.length ? months[months.length - 1] : null;
  const lastObserved = [...months].reverse().find((month) => month.observed_churn_rate !== null);

  const highMrr = summary?.risk_bands.high.mrr ?? 0;
  const atRiskMrr = highMrr + (summary?.risk_bands.medium.mrr ?? 0);
  const atRiskAccounts =
    (summary?.risk_bands.high.accounts ?? 0) + (summary?.risk_bands.medium.accounts ?? 0);
  const renewalBuckets = renewalsQuery.data?.months ?? [];
  const nextThree = renewalBuckets.slice(0, 3);
  const nextThreeMrr = nextThree.reduce((total, bucket) => total + bucket.mrr, 0);
  const nextThreeAccounts = nextThree.reduce((total, bucket) => total + bucket.accounts, 0);
  const nextThreeHigh = nextThree.reduce((total, bucket) => total + bucket.high_risk_mrr, 0);

  const accountDelta = latestAll && priorAll ? latestAll.accounts - priorAll.accounts : null;
  const mrrDelta = latestAll && priorAll ? latestAll.mrr - priorAll.mrr : null;
  const highDelta = latestAll && priorAll ? latestAll.high_mrr - priorAll.high_mrr : null;

  const segmentRows = segmentsQuery.data?.dimensions[segment] ?? [];
  const activeFilters = [
    plan !== "all" ? { key: "plan", label: `Plan: ${titleCase(plan)}` } : null,
    size !== "all" ? { key: "size", label: `Size: ${titleCase(size)}` } : null,
    cycle !== "all" ? { key: "cycle", label: `Billing: ${titleCase(cycle)}` } : null,
  ].filter((item): item is { key: string; label: string } => item !== null);

  const refreshAll = () => {
    void summaryQuery.refetch();
    void allHistoryQuery.refetch();
    void historyQuery.refetch();
    void renewalsQuery.refetch();
    void moversQuery.refetch();
    void matrixQuery.refetch();
    void segmentsQuery.refetch();
    void scenarioQuery.refetch();
  };

  const dataUpdatedAt = Math.max(
    summaryQuery.dataUpdatedAt,
    historyQuery.dataUpdatedAt,
    renewalsQuery.dataUpdatedAt,
    moversQuery.dataUpdatedAt,
    matrixQuery.dataUpdatedAt,
    segmentsQuery.dataUpdatedAt,
    scenarioQuery.dataUpdatedAt,
  );
  const updatedMinutes = dataUpdatedAt
    ? Math.max(0, Math.round((Date.now() - dataUpdatedAt) / 60_000))
    : null;

  const segmentLink = (rowSegment: string) =>
    `/app/accounts?${SEGMENT_PARAM[segment]}=${encodeURIComponent(rowSegment)}&sort=priority_desc`;

  return (
    <div className="min-w-0">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em] text-ink">
            Revenue Command Center
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">
            Portfolio MRR exposure, upcoming renewals, 30-day risk movers, and hypothetical
            retention scenarios for the synthetic InsightFlow portfolio.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {summary ? (
              <Badge tone="neutral">Snapshot {summary.snapshot_date}</Badge>
            ) : (
              <Skeleton className="h-6 w-36 rounded-full" />
            )}
            <Badge tone="brand">Synthetic data</Badge>
            {updatedMinutes !== null ? (
              <span className="text-[11px] text-ink-3">
                Refreshed {updatedMinutes === 0 ? "just now" : `${updatedMinutes}m ago`}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={refreshAll}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
          </Button>
          <Link to="/app/accounts?risk_band=high&sort=priority_desc" className="av-btn av-btn-primary av-btn-sm">
            Open high-risk accounts <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {summaryQuery.isError ? (
        <ErrorState
          title="Portfolio summary unavailable"
          message={
            summaryQuery.error instanceof Error
              ? summaryQuery.error.message
              : "Could not load the analytics summary."
          }
          onRetry={() => summaryQuery.refetch()}
          className="mb-4"
        />
      ) : null}

      {/* KPI strip */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Active accounts"
          loading={summaryQuery.isLoading}
          value={summary ? formatNumber(summary.total_accounts) : "-"}
          sub={
            accountDelta !== null ? (
              <>
                <span className={cn("font-medium tabular", accountDelta >= 0 ? "text-risk-low" : "text-risk-high")}>
                  {accountDelta >= 0 ? "+" : "−"}
                  {formatNumber(Math.abs(accountDelta))}
                </span>{" "}
                vs prior snapshot
              </>
            ) : (
              "Scored accounts at latest snapshot"
            )
          }
        />
        <KpiCard
          label="Total MRR"
          loading={summaryQuery.isLoading}
          value={summary ? formatCurrency(summary.total_mrr) : "-"}
          sub={
            mrrDelta !== null ? (
              <>
                <span className={cn("font-medium tabular", mrrDelta >= 0 ? "text-risk-low" : "text-risk-high")}>
                  {signedMoney(mrrDelta)}
                </span>{" "}
                monthly recurring revenue
              </>
            ) : (
              "Monthly recurring revenue"
            )
          }
        />
        <KpiCard
          label="High-risk MRR exposure"
          loading={summaryQuery.isLoading}
          value={summary ? formatCurrency(highMrr) : "-"}
          sub={
            summary ? (
              <>
                <span className={cn("font-medium tabular", (highDelta ?? 0) >= 0 ? "text-risk-high" : "text-risk-low")}>
                  {highDelta !== null ? signedMoney(highDelta) : "-"}
                </span>{" "}
                · {formatPercent(summary.risk_bands.high.share_of_mrr)} of total MRR ·{" "}
                {formatNumber(summary.risk_bands.high.accounts)} accounts
              </>
            ) : (
              "-"
            )
          }
        />
        <KpiCard
          label="MRR at risk (high + medium)"
          loading={summaryQuery.isLoading}
          value={summary ? formatCurrency(atRiskMrr) : "-"}
          sub={
            summary
              ? `${formatPercent(atRiskMrr / summary.total_mrr)} of MRR · ${formatNumber(atRiskAccounts)} accounts`
              : "-"
          }
        />
        <KpiCard
          label="Renewing next 3 months"
          loading={renewalsQuery.isLoading}
          value={formatCurrency(nextThreeMrr)}
          sub={`${formatNumber(nextThreeAccounts)} accounts · ${formatCompactCurrency(nextThreeHigh)} high-risk`}
        />
      </div>

      {/* MRR trend + Scenario Lab */}
      <div className="mb-4 grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-8">
          <SectionHeading
            eyebrow="Revenue exposure"
            title="MRR at risk over time"
            subtitle="Monthly recurring revenue by predicted risk band across the observed snapshots. Risk colors follow the current deployment model and validation-derived bands."
            actions={
              <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3 xl:w-auto">
                <SelectField
                  label="Plan filter"
                  hideLabel
                  value={plan}
                  onChange={(value) => write({ plan: value === "all" ? null : value })}
                  options={PLAN_OPTIONS}
                  className="w-full xl:w-[130px]"
                />
                <SelectField
                  label="Company size filter"
                  hideLabel
                  value={size}
                  onChange={(value) => write({ size: value === "all" ? null : value })}
                  options={SIZE_OPTIONS}
                  className="w-full xl:w-[154px]"
                />
                <SelectField
                  label="Billing cycle filter"
                  hideLabel
                  value={cycle}
                  onChange={(value) => write({ cycle: value === "all" ? null : value })}
                  options={CYCLE_OPTIONS}
                  className="w-full xl:w-[140px]"
                />
              </div>
            }
          />
          {activeFilters.length > 0 ? (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {activeFilters.map((filter) => (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => write({ [filter.key]: null })}
                  className="av-pill av-pill-brand"
                  aria-label={`Remove ${filter.label}`}
                >
                  {filter.label} ×
                </button>
              ))}
              <button
                type="button"
                onClick={() => write({ plan: null, size: null, cycle: null })}
                className="px-1.5 text-xs font-medium text-brand hover:underline"
              >
                Clear filters
              </button>
            </div>
          ) : null}
          {historyQuery.isError ? (
            <ErrorState
              title="MRR history unavailable"
              message="Could not load MRR at risk over time."
              onRetry={() => historyQuery.refetch()}
            />
          ) : historyQuery.isLoading ? (
            <Skeleton className="h-[300px] w-full" />
          ) : months.length === 0 ? (
            <EmptyState
              title="No history for these filters"
              message="Try clearing one or more of the plan, size, or billing cycle filters."
              action={
                <Button variant="secondary" size="sm" onClick={() => write({ plan: null, size: null, cycle: null })}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              <MrrAtRiskChart months={months} height={300} />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-3">
                <span>{historyQuery.data?.note}</span>
                {lastObserved && latestMonth ? (
                  <span className="whitespace-nowrap font-medium text-ink-2">
                    Latest observed 60-day churn: {formatPercent(lastObserved.observed_churn_rate)} (
                    {latestMonth.snapshot_date})
                  </span>
                ) : null}
              </div>
            </>
          )}
        </Card>

        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-4">
          <SectionHeading
            eyebrow="What-if"
            title="Scenario Lab - hypothetical retention impact"
            subtitle="Estimate simulated MRR preserved for a selected risk band, contact coverage, and assumed success rate."
            actions={<Badge tone="medium">Hypothetical</Badge>}
          />
          <div className="space-y-4">
            <SelectField
              label="Target risk band"
              value={scenarioBand}
              onChange={(value) => write({ scenario_band: value === "high" ? null : value }, { replace: true })}
              options={[
                {
                  value: "high",
                  label: summary
                    ? `High risk · ${formatNumber(summary.risk_bands.high.accounts)} accts · ${formatCompactCurrency(summary.risk_bands.high.mrr)}`
                    : "High risk",
                },
                {
                  value: "medium",
                  label: summary
                    ? `Medium risk · ${formatNumber(summary.risk_bands.medium.accounts)} accts · ${formatCompactCurrency(summary.risk_bands.medium.mrr)}`
                    : "Medium risk",
                },
                {
                  value: "low",
                  label: summary
                    ? `Low risk · ${formatNumber(summary.risk_bands.low.accounts)} accts · ${formatCompactCurrency(summary.risk_bands.low.mrr)}`
                    : "Low risk",
                },
              ]}
            />
            <RangeField
              label="Contact coverage within band"
              value={coverage}
              min={0.1}
              max={1}
              step={0.05}
              display={formatPercent(coverage, 0)}
              onChange={(value) =>
                write({ coverage: value === 1 ? null : String(value) }, { replace: true })
              }
            />
            <RangeField
              label="Assumed success rate"
              value={successRate}
              min={0}
              max={0.5}
              step={0.05}
              display={formatPercent(successRate, 0)}
              onChange={(value) =>
                write({ success: value === 0.2 ? null : String(value) }, { replace: true })
              }
            />
          </div>

          {scenarioQuery.isError ? (
            <ErrorState
              className="mt-4"
              title="Scenario unavailable"
              message="Could not calculate this scenario."
              onRetry={() => scenarioQuery.refetch()}
            />
          ) : scenarioQuery.isLoading || !scenarioQuery.data ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="av-card-subtle p-3">
                  <p className="av-eyebrow">Accounts contacted</p>
                  <p className="mt-1 text-lg font-semibold text-ink tabular">
                    {formatNumber(scenarioQuery.data.contacted_accounts)}
                  </p>
                </div>
                <div className="av-card-subtle p-3">
                  <p className="av-eyebrow">Contacted MRR</p>
                  <p className="mt-1 text-lg font-semibold text-ink tabular">
                    {formatCompactCurrency(scenarioQuery.data.contacted_mrr)}
                  </p>
                </div>
                <div className="av-card-subtle col-span-2 p-3">
                  <p className="av-eyebrow">Simulated MRR preserved</p>
                  <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-ink">
                    <span className="text-xl font-semibold tabular">
                      {formatCurrency(scenarioQuery.data.simulated_monthly_mrr_preserved)}
                    </span>
                    <span className="text-xs text-ink-2">per month</span>
                    <span className="text-xs text-ink-2 tabular">
                      · {formatCurrency(scenarioQuery.data.simulated_annualized_mrr_preserved)} annualized
                    </span>
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-ink-3">
                Scenario math: contacted MRR × assumed success rate. It assumes the selected
                coverage of the band is contacted and that contacted accounts would otherwise
                churn.
              </p>
            </>
          )}
          <InfoNote tone="warning" className="mt-3">
            {scenarioQuery.data?.disclaimer ??
              "Hypothetical scenario only. This is a what-if arithmetic estimate, not a causal estimate or guaranteed saved revenue."}
          </InfoNote>
        </Card>
      </div>

      {/* Renewals + Risk x Value */}
      <div className="mb-4 grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-7">
          <SectionHeading
            eyebrow="Upcoming renewals"
            title="Renewal calendar"
            subtitle="Current MRR renewing over the next 12 calendar months, split by predicted risk band."
          />
          {renewalsQuery.isError ? (
            <ErrorState
              title="Renewal calendar unavailable"
              message="Could not load the renewal calendar."
              onRetry={() => renewalsQuery.refetch()}
            />
          ) : renewalsQuery.isLoading ? (
            <Skeleton className="h-[280px] w-full" />
          ) : renewalBuckets.length === 0 ? (
            <EmptyState
              title="No renewals in this view"
              message="No renewal buckets match the current filters."
            />
          ) : (
            <>
              <RenewalCalendarChart months={renewalBuckets} height={280} />
              <p className="mt-2 text-[11px] leading-relaxed text-ink-3">{renewalsQuery.data?.note}</p>
            </>
          )}
        </Card>

        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-5">
          <SectionHeading
            eyebrow="Prioritization"
            title="Risk × value matrix"
            subtitle="Accounts by predicted probability bin and current MRR tier. Bubble size reflects the number of accounts in the cell."
          />
          {matrixQuery.isError ? (
            <ErrorState
              title="Matrix unavailable"
              message="Could not load the risk-value matrix."
              onRetry={() => matrixQuery.refetch()}
            />
          ) : matrixQuery.isLoading || !matrixQuery.data ? (
            <Skeleton className="h-[320px] w-full" />
          ) : (
            <>
              <RiskValueMatrixChart data={matrixQuery.data} height={320} />
              <p className="mt-2 text-[11px] leading-relaxed text-ink-3">{matrixQuery.data.note}</p>
            </>
          )}
        </Card>
      </div>

      {/* Movers + Segments */}
      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-7">
          <SectionHeading
            eyebrow="Movement"
            title="Biggest 30-day risk movers"
            subtitle="Accounts with the largest change in predicted 60-day churn probability versus the prior monthly snapshot."
          />
          <Tabs
            ariaLabel="Risk movers direction"
            idBase="movers-tabs"
            variant="pill"
            value={moversDirection}
            onChange={(value) => write({ movers: value === "up" ? null : value })}
            options={[
              { value: "up", label: "Rising risk" },
              { value: "down", label: "Falling risk" },
            ]}
            className="mb-3"
          />
          <div
            role="tabpanel"
            id={`movers-tabs-panel-${moversDirection}`}
            aria-labelledby={`movers-tabs-tab-${moversDirection}`}
          >
            {moversQuery.isError ? (
              <ErrorState
                title="Risk movers unavailable"
                message="Could not load 30-day risk movers."
                onRetry={() => moversQuery.refetch()}
              />
            ) : moversQuery.isLoading || !moversQuery.data ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-12 w-full" />
                ))}
              </div>
            ) : moversQuery.data.items.length === 0 ? (
              <EmptyState
                title="No movers match these filters"
                message="Try clearing filters or switching direction."
              />
            ) : (
              <>
                <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
                  <table className="av-table min-w-[680px]">
                    <caption className="sr-only">
                      Accounts with the largest 30-day change in predicted churn probability
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Account</th>
                        <th scope="col" className="text-right">Previous → current</th>
                        <th scope="col" className="text-right">30-day change</th>
                        <th scope="col" className="text-right">MRR</th>
                        <th scope="col">Renewal</th>
                        <th scope="col">Band</th>
                      </tr>
                    </thead>
                    <tbody>
                      {moversQuery.data.items.map((item) => (
                        <tr key={item.account_id}>
                          <th scope="row" className="min-w-[180px] text-left font-medium">
                            <Link
                              to={`/app/accounts/${item.account_id}`}
                              className="text-ink underline-offset-2 hover:text-brand hover:underline"
                            >
                              Account #{item.account_id}
                            </Link>
                            <p className="mt-0.5 truncate text-xs font-normal text-ink-3">
                              {titleCase(item.plan_code)} · {titleCase(item.billing_cycle)} ·{" "}
                              {titleCase(item.company_size)}
                            </p>
                          </th>
                          <td className="text-right text-xs text-ink-2 tabular">
                            {item.previous_probability !== undefined ? (
                              <>
                                {formatPercent(item.previous_probability)} →{" "}
                                <span className="font-semibold text-ink">
                                  {formatPercent(item.churn_probability)}
                                </span>
                              </>
                            ) : (
                              formatPercent(item.churn_probability)
                            )}
                          </td>
                          <td className="text-right">
                            <DeltaChip value={item.risk_delta_30d} />
                          </td>
                          <td className="text-right font-medium text-ink tabular">
                            {formatCurrency(item.mrr)}
                          </td>
                          <td className="whitespace-nowrap text-xs">
                            <span className="block text-ink">{formatDate(item.renewal_date)}</span>
                            <span className="text-ink-3">in {item.days_to_renewal} days</span>
                          </td>
                          <td>
                            <RiskPill band={item.risk_band} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                  {moversQuery.data.note} Descriptive change in predicted risk, not causal
                  deterioration.
                </p>
              </>
            )}
          </div>
        </Card>

        <Card className="min-w-0 p-4 sm:p-5 xl:col-span-5">
          <SectionHeading
            eyebrow="Segments"
            title="Segment risk breakdown"
            subtitle="Latest accounts, MRR, high-risk MRR, and observed churn rate by segment. Select a segment to open it in Accounts."
          />
          <Tabs
            ariaLabel="Segment dimension"
            idBase="segment-tabs"
            variant="pill"
            value={segment}
            onChange={(value) =>
              write({ segment: value === "plan" ? null : value === "company_size" ? "size" : "billing" })
            }
            options={SEGMENT_TABS}
            className="mb-3"
          />
          <div
            role="tabpanel"
            id={`segment-tabs-panel-${segment}`}
            aria-labelledby={`segment-tabs-tab-${segment}`}
          >
            {segmentsQuery.isError ? (
              <ErrorState
                title="Segments unavailable"
                message="Could not load the segment breakdown."
                onRetry={() => segmentsQuery.refetch()}
              />
            ) : segmentsQuery.isLoading || !segmentsQuery.data ? (
              <Skeleton className="h-[260px] w-full" />
            ) : (
              <>
                <SegmentChurnChart rows={segmentRows} height={230} />
                <div tabIndex={0} className="scroll-thin mt-3 max-w-full overflow-x-auto rounded-lg border border-line-subtle">
                  <table className="av-table min-w-[460px]">
                    <caption className="sr-only">Segment risk breakdown by {segment.replace("_", " ")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Segment</th>
                        <th scope="col" className="text-right">Accounts</th>
                        <th scope="col" className="text-right">High-risk MRR</th>
                        <th scope="col" className="text-right">Observed churn</th>
                        <th scope="col" className="text-right">Open</th>
                      </tr>
                    </thead>
                    <tbody>
                      {segmentRows.map((row) => (
                        <tr key={row.segment}>
                          <th scope="row" className="text-left font-medium">
                            <Link
                              to={segmentLink(row.segment)}
                              className="text-ink underline-offset-2 hover:text-brand hover:underline"
                            >
                              {titleCase(row.segment)}
                            </Link>
                          </th>
                          <td className="text-right tabular">{formatNumber(row.accounts)}</td>
                          <td className="text-right tabular">{formatCompactCurrency(row.high_risk_mrr)}</td>
                          <td className="text-right tabular">{formatPercent(row.observed_churn_rate)}</td>
                          <td className="text-right">
                            <Link
                              to={segmentLink(row.segment)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                              aria-label={`Open ${titleCase(row.segment)} accounts`}
                            >
                              Accounts <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                  {segmentsQuery.data.note} Observed churn excludes censored and partially observed
                  months.
                </p>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

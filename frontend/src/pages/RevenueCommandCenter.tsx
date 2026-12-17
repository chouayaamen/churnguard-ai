import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarClock,
  DollarSign,
  Gauge,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  MrrAtRiskChart,
  RenewalCalendarChart,
  RiskValueMatrixChart,
  SegmentChurnChart,
} from "../components/charts";
import {
  Badge,
  Card,
  DeltaChip,
  ErrorState,
  InfoNote,
  KpiCard,
  RangeField,
  RiskPill,
  SectionHeading,
  SelectField,
  Skeleton,
  StatTile,
  Tabs,
} from "../components/ui";
import {
  apiGet,
  type HistoryMonth,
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
  formatShortDate,
  titleCase,
} from "../lib/format";

type SegmentDimension = "plan" | "company_size" | "billing_cycle";

const SEGMENT_PARAM: Record<SegmentDimension, string> = {
  plan: "plan",
  company_size: "company_size",
  billing_cycle: "billing_cycle",
};

const FALLBACK_PLANS = ["starter", "professional", "enterprise"].map((value) => ({
  value,
  label: titleCase(value),
}));
const FALLBACK_SIZES = ["startup", "small_business", "medium_business", "large_enterprise"].map(
  (value) => ({ value, label: titleCase(value) }),
);
const FALLBACK_CYCLES = ["monthly", "annual"].map((value) => ({ value, label: titleCase(value) }));

function observedRate(months: HistoryMonth[]): number | null {
  const fullyObserved = months.filter((month) => month.observed_churn_rate !== null);
  const positive = fullyObserved.reduce((sum, month) => sum + month.positive, 0);
  const total = fullyObserved.reduce((sum, month) => sum + month.positive + month.negative, 0);
  return total > 0 ? positive / total : null;
}

export default function RevenueCommandCenter() {
  const navigate = useNavigate();
  const [segmentDimension, setSegmentDimension] = useState<SegmentDimension>("plan");
  const [moverDirection, setMoverDirection] = useState<"up" | "down">("up");
  const [band, setBand] = useState<RiskBand>("high");
  const [coverage, setCoverage] = useState(1);
  const [successRate, setSuccessRate] = useState(0.2);
  const [planFilter, setPlanFilter] = useState("all");
  const [sizeFilter, setSizeFilter] = useState("all");
  const [cycleFilter, setCycleFilter] = useState("all");

  const summaryQuery = useQuery({
    queryKey: ["summary"],
    queryFn: () => apiGet<SummaryResponse>("/analytics/summary"),
  });
  const historyQuery = useQuery({
    queryKey: ["mrr-history", planFilter, sizeFilter, cycleFilter],
    queryFn: () =>
      apiGet<MrrHistoryResponse>("/analytics/mrr-at-risk-history", {
        plan: planFilter === "all" ? undefined : planFilter,
        company_size: sizeFilter === "all" ? undefined : sizeFilter,
        billing_cycle: cycleFilter === "all" ? undefined : cycleFilter,
      }),
  });
  const renewalsQuery = useQuery({
    queryKey: ["renewals"],
    queryFn: () => apiGet<RenewalsResponse>("/analytics/renewals", { months: 12 }),
  });
  const segmentsQuery = useQuery({
    queryKey: ["segments"],
    queryFn: () => apiGet<SegmentsResponse>("/analytics/segments"),
  });
  const matrixQuery = useQuery({
    queryKey: ["risk-value-matrix"],
    queryFn: () => apiGet<RiskValueMatrixResponse>("/analytics/risk-value-matrix"),
  });
  const riskMoversQuery = useQuery({
    queryKey: ["risk-movers", moverDirection, 8],
    queryFn: () =>
      apiGet<RiskMoversResponse>("/analytics/risk-movers", {
        direction: moverDirection,
        limit: 8,
      }),
  });
  const scenarioQuery = useQuery({
    queryKey: ["scenario", band, coverage, successRate],
    queryFn: () =>
      apiGet<ScenarioResponse>("/analytics/retention-scenario", {
        risk_band: band,
        contact_coverage_fraction: coverage,
        hypothetical_success_rate: successRate,
      }),
  });

  const summary = summaryQuery.data;
  const months = historyQuery.data?.months ?? [];
  const latestMonth = months.length ? months[months.length - 1] : null;
  const previousMonth = months.length > 1 ? months[months.length - 2] : null;
  const renewals = renewalsQuery.data?.months ?? [];
  const nextThreeMonths = renewals.slice(0, 3).reduce(
    (total, bucket) => ({
      accounts: total.accounts + bucket.accounts,
      mrr: total.mrr + bucket.mrr,
      highMrr: total.highMrr + bucket.high_risk_mrr,
    }),
    { accounts: 0, mrr: 0, highMrr: 0 },
  );
  const fullyObservedMonths = months.filter((month) => month.observed_churn_rate !== null);
  const observedChurnTwoMonth = observedRate(fullyObservedMonths.slice(-2));
  const previousTwoMonthObserved = observedRate(fullyObservedMonths.slice(-4, -2));

  const planOptions = [
    { value: "all", label: "All plans" },
    ...(summary ? Object.keys(summary.by_plan).sort().map((value) => ({ value, label: titleCase(value) })) : FALLBACK_PLANS),
  ];
  const sizeOptions = [
    { value: "all", label: "All company sizes" },
    ...(summary ? Object.keys(summary.by_company_size).sort().map((value) => ({ value, label: titleCase(value) })) : FALLBACK_SIZES),
  ];
  const cycleOptions = [
    { value: "all", label: "All billing cycles" },
    ...(summary ? Object.keys(summary.by_billing_cycle).sort().map((value) => ({ value, label: titleCase(value) })) : FALLBACK_CYCLES),
  ];

  if (summaryQuery.isLoading && !summary) {
    return (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-4 h-8 w-28" />
              <Skeleton className="mt-3 h-3 w-36" />
            </Card>
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-12">
          <Card className="h-[390px] xl:col-span-7">
            <Skeleton className="h-full w-full" />
          </Card>
          <Card className="h-[390px] xl:col-span-5">
            <Skeleton className="h-full w-full" />
          </Card>
        </div>
      </div>
    );
  }
  if (summaryQuery.isError || !summary) {
    return (
      <ErrorState
        title="Portfolio summary unavailable"
        message={summaryQuery.error instanceof Error ? summaryQuery.error.message : "Unknown error"}
        onRetry={() => summaryQuery.refetch()}
      />
    );
  }

  const highBand = summary.risk_bands.high;
  const atRiskMrr = summary.risk_bands.high.mrr + summary.risk_bands.medium.mrr;
  const atRiskAccounts = summary.risk_bands.high.accounts + summary.risk_bands.medium.accounts;
  const highMrrDelta = latestMonth && previousMonth ? latestMonth.high_mrr - previousMonth.high_mrr : null;
  const totalMrrDelta = latestMonth && previousMonth ? latestMonth.mrr - previousMonth.mrr : null;
  const accountsDelta = latestMonth && previousMonth ? latestMonth.accounts - previousMonth.accounts : null;
  const atRiskShareDelta =
    latestMonth && previousMonth ? latestMonth.at_risk_share - previousMonth.at_risk_share : null;
  const activeSegmentRows = segmentsQuery.data?.dimensions[segmentDimension] ?? [];
  const scenarioSensitivity = [0.5, 0.75, 1].flatMap((cov) =>
    [0.1, 0.2, 0.3].map((rate) => ({
      coverage: cov,
      rate,
      value: summary.risk_bands[band].mrr * cov * rate,
    })),
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Active accounts"
          value={formatNumber(latestMonth?.accounts ?? summary.total_accounts)}
          icon={<Users className="h-4 w-4" />}
          accent="teal"
          delta={<DeltaChip value={accountsDelta} />}
          sub="vs prior snapshot"
          hint="Accounts with an active subscription on the latest month-end snapshot."
        />
        <KpiCard
          label="Total MRR"
          value={formatCurrency(latestMonth?.mrr ?? summary.total_mrr)}
          icon={<DollarSign className="h-4 w-4" />}
          accent="slate"
          delta={<DeltaChip value={totalMrrDelta === null ? null : Math.round(totalMrrDelta)} suffix="$" />}
          sub="monthly recurring revenue"
          hint="Monthly Recurring Revenue normalized from active plan prices."
        />
        <KpiCard
          label="High-risk MRR exposure"
          value={formatCurrency(highBand.mrr)}
          icon={<ShieldAlert className="h-4 w-4" />}
          accent="rose"
          delta={<DeltaChip value={highMrrDelta === null ? null : Math.round(highMrrDelta)} suffix="$" positiveIsGood={false} />}
          sub={`${formatPercent(highBand.share_of_mrr)} of total MRR · ${formatNumber(highBand.accounts)} accounts`}
          hint="Current snapshot MRR held by accounts in the high-risk band. Exposure summary, not guaranteed loss."
        />
        <KpiCard
          label="MRR at risk (high + medium)"
          value={formatCurrency(atRiskMrr)}
          icon={<Gauge className="h-4 w-4" />}
          accent="amber"
          delta={<DeltaChip value={atRiskShareDelta} suffix=" pp" positiveIsGood={false} className="text-[10px]" />}
          sub={`${formatPercent(atRiskMrr / summary.total_mrr)} of MRR · ${formatNumber(atRiskAccounts)} accounts`}
          hint="High and medium risk band MRR combined."
        />
        <KpiCard
          label="Renewing next 3 months"
          value={formatCurrency(nextThreeMonths.mrr)}
          icon={<CalendarClock className="h-5 w-5" />}
          accent="teal"
          sub={
            <span>
              {formatNumber(nextThreeMonths.accounts)} accounts ·{" "}
              <span className="font-medium text-rose-700">{formatCompactCurrency(nextThreeMonths.highMrr)} high-risk</span>
            </span>
          }
          hint="Current snapshot MRR whose active billing period renews in the next three calendar months (Jan-Mar 2025 on this snapshot)."
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface/70 px-4 py-3 text-xs text-ink-500">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink-700">Trend filters</span>
          <Badge tone="neutral">{latestMonth ? `${formatShortDate(latestMonth.snapshot_date)} snapshot` : summary.snapshot_date}</Badge>
          {observedChurnTwoMonth !== null && (
            <span className="ml-1">
              Observed 60-day churn (latest fully observed 2 months):{" "}
              <span className="font-semibold text-ink-900">{formatPercent(observedChurnTwoMonth)}</span>
              {previousTwoMonthObserved !== null && (
                <span className="ml-1 text-ink-400">
                  (prior 2-month window {formatPercent(previousTwoMonthObserved)})
                </span>
              )}
            </span>
          )}
        </div>
        <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:grid-cols-3">
          <SelectField value={planFilter} onChange={setPlanFilter} options={planOptions} className="min-w-[132px]" />
          <SelectField value={sizeFilter} onChange={setSizeFilter} options={sizeOptions} className="min-w-[156px]" />
          <SelectField value={cycleFilter} onChange={setCycleFilter} options={cycleOptions} className="min-w-[142px]" />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <SectionHeading
            title="MRR at Risk Over Time"
            subtitle="Monthly recurring revenue by predicted risk band across all 24 snapshots. Risk colors follow the current deployment model and validation-derived bands."
            action={
              <Badge tone="teal">
                {latestMonth ? `${formatCompactCurrency(latestMonth.mrr)} total MRR` : "Loading"}
              </Badge>
            }
          />
          {historyQuery.isError ? (
            <ErrorState
              title="MRR history unavailable"
              message={historyQuery.error instanceof Error ? historyQuery.error.message : "Unknown error"}
              onRetry={() => historyQuery.refetch()}
            />
          ) : months.length === 0 ? (
            <Skeleton className="h-[310px] w-full" />
          ) : (
            <>
              <MrrAtRiskChart months={months} />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
                <span>{historyQuery.data?.note}</span>
                {atRiskShareDelta !== null && (
                  <span className="inline-flex items-center gap-1.5">
                    At-risk share
                    <DeltaChip value={atRiskShareDelta} suffix=" pp" positiveIsGood={false} />
                    vs prior month
                  </span>
                )}
              </div>
            </>
          )}
        </Card>

        <Card className="xl:col-span-5">
          <SectionHeading
            title="Renewal Calendar"
            subtitle="Current MRR renewing by month over the next 12 months, split by high-risk exposure."
            action={<Badge tone="amber">{formatNumber(renewalsQuery.data?.total_accounts ?? 0)} renewals</Badge>}
          />
          {renewalsQuery.isError ? (
            <ErrorState
              title="Renewal calendar unavailable"
              message={renewalsQuery.error instanceof Error ? renewalsQuery.error.message : "Unknown error"}
              onRetry={() => renewalsQuery.refetch()}
            />
          ) : renewals.length === 0 ? (
            <Skeleton className="h-[290px] w-full" />
          ) : (
            <>
              <RenewalCalendarChart months={renewals} />
              <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
                Jan–Mar 2025 renewals carry {formatPercent(nextThreeMonths.highMrr / Math.max(nextThreeMonths.mrr, 1))} of
                their MRR in high-risk accounts. {renewalsQuery.data?.note}
              </p>
            </>
          )}
        </Card>
      </div>

      <Card>
        <SectionHeading
          title="Biggest 30-Day Risk Movers"
          subtitle="Largest increases or decreases in predicted 60-day churn probability versus the previous monthly snapshot. Useful for catching accounts whose risk is changing, not just accounts that are already high risk."
          action={
            <Tabs
              tabs={[
                { id: "up", label: "Rising risk" },
                { id: "down", label: "Falling risk" },
              ]}
              active={moverDirection}
              onChange={(value) => setMoverDirection(value as "up" | "down")}
            />
          }
        />
        {riskMoversQuery.isError ? (
          <ErrorState
            title="Risk movers unavailable"
            message={
              riskMoversQuery.error instanceof Error
                ? riskMoversQuery.error.message
                : "Unknown error"
            }
            onRetry={() => riskMoversQuery.refetch()}
          />
        ) : !riskMoversQuery.data ? (
          <Skeleton className="h-[260px] w-full" />
        ) : riskMoversQuery.data.items.length === 0 ? (
          <p className="py-8 text-center text-xs text-ink-500">
            No accounts have a prior-snapshot comparison on this dataset yet.
          </p>
        ) : (
          <>
            <div className="scroll-thin overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Account</th>
                    <th className="px-3 py-2.5 font-semibold">Previous → current risk</th>
                    <th className="px-3 py-2.5 font-semibold">30-day change</th>
                    <th className="px-3 py-2.5 text-right font-semibold">MRR</th>
                    <th className="px-3 py-2.5 font-semibold">Renewal</th>
                    <th className="px-3 py-2.5 font-semibold">Top risk driver</th>
                    <th className="px-3 py-2.5 font-semibold">Band</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {riskMoversQuery.data.items.map((item) => (
                    <tr key={item.account_id} className="bg-surface transition hover:bg-brand-50/40">
                      <td className="px-3 py-2.5">
                        <Link
                          to={`/accounts/${item.account_id}`}
                          className="font-semibold text-ink-950 underline-offset-2 hover:text-brand-600 hover:underline"
                        >
                          Account #{item.account_id}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-ink-500">
                          {titleCase(item.plan_code)} · {titleCase(item.billing_cycle)} ·{" "}
                          {titleCase(item.company_size)}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular text-ink-700">
                        <span className="text-ink-400">
                          {formatPercent(item.previous_probability)}
                        </span>{" "}
                        →{" "}
                        <span className="font-semibold text-ink-950">
                          {formatPercent(item.churn_probability)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <DeltaChip
                          value={
                            item.risk_delta_30d === null || item.risk_delta_30d === undefined
                              ? null
                              : item.risk_delta_30d * 100
                          }
                          suffix=" pts"
                          positiveIsGood={false}
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular text-ink-900">
                        {formatCurrency(item.mrr)}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink-900">{formatDate(item.renewal_date)}</p>
                        <p className="text-[11px] text-ink-500">in {item.days_to_renewal} days</p>
                      </td>
                      <td className="px-3 py-2.5">
                        {item.top_driver ? (
                          <Badge tone="neutral" className="normal-case">
                            {titleCase(item.top_driver.replace("_", " "))}
                          </Badge>
                        ) : (
                          <span className="text-ink-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <RiskPill band={item.risk_band} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
              <span>
                {riskMoversQuery.data.note} {formatNumber(riskMoversQuery.data.total_with_delta)}{" "}
                accounts have a prior-snapshot comparison.
              </span>
              <Link
                to="/accounts?sort=priority_desc"
                className="font-medium text-brand-700 hover:underline"
              >
                Open all accounts →
              </Link>
            </div>
          </>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-6">
          <SectionHeading
            title="Risk × Value Matrix"
            subtitle="Where revenue and churn risk concentrate. Bubble size = accounts; color = average risk in the cell."
            action={<Badge tone="neutral">{formatNumber(summary.total_accounts)} accounts</Badge>}
          />
          {matrixQuery.isError ? (
            <ErrorState
              title="Risk-value matrix unavailable"
              message={matrixQuery.error instanceof Error ? matrixQuery.error.message : "Unknown error"}
              onRetry={() => matrixQuery.refetch()}
            />
          ) : !matrixQuery.data ? (
            <Skeleton className="h-[310px] w-full" />
          ) : (
            <>
              <RiskValueMatrixChart data={matrixQuery.data} />
              <p className="mt-2 text-[11px] text-ink-500">{matrixQuery.data.note}</p>
            </>
          )}
        </Card>

        <Card className="xl:col-span-6">
          <SectionHeading
            title="Segment Risk Breakdown"
            subtitle="Observed 60-day churn rate across labeled snapshots, with latest-snapshot MRR exposure."
            action={
              <Tabs
                tabs={[
                  { id: "plan", label: "Plan" },
                  { id: "company_size", label: "Size" },
                  { id: "billing_cycle", label: "Billing" },
                ]}
                active={segmentDimension}
                onChange={(value) => setSegmentDimension(value as SegmentDimension)}
              />
            }
          />
          {segmentsQuery.isError ? (
            <ErrorState
              title="Segments unavailable"
              message={segmentsQuery.error instanceof Error ? segmentsQuery.error.message : "Unknown error"}
              onRetry={() => segmentsQuery.refetch()}
            />
          ) : activeSegmentRows.length === 0 ? (
            <Skeleton className="h-[280px] w-full" />
          ) : (
            <>
              <SegmentChurnChart rows={activeSegmentRows} />
              <div className="scroll-thin mt-3 overflow-x-auto rounded-xl border border-line">
                <table className="w-full min-w-[510px] text-left text-xs">
                  <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Segment</th>
                      <th className="px-3 py-2 text-right font-semibold">Accounts</th>
                      <th className="px-3 py-2 text-right font-semibold">MRR</th>
                      <th className="px-3 py-2 text-right font-semibold">High-risk MRR</th>
                      <th className="px-3 py-2 text-right font-semibold">Observed churn</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {activeSegmentRows.map((row) => (
                      <tr
                        key={row.segment}
                        onClick={() =>
                          navigate(
                            `/accounts?${SEGMENT_PARAM[segmentDimension]}=${encodeURIComponent(row.segment)}`,
                          )
                        }
                        className="group cursor-pointer bg-surface transition hover:bg-brand-50/50"
                        title={`Open ${titleCase(row.segment)} accounts in the Accounts explorer`}
                      >
                        <td className="px-3 py-2 font-medium text-ink-900">
                          <span className="underline-offset-2 group-hover:text-brand-700 group-hover:underline">
                            {titleCase(row.segment)}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular text-ink-700">{formatNumber(row.accounts)}</td>
                        <td className="px-3 py-2 text-right tabular text-ink-700">{formatCurrency(row.mrr)}</td>
                        <td className="px-3 py-2 text-right font-medium tabular text-rose-700">
                          {formatCurrency(row.high_risk_mrr)}
                        </td>
                        <td className="px-3 py-2 text-right tabular text-ink-700">
                          {formatPercent(row.observed_churn_rate)}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-ink-300 transition group-hover:text-brand-600" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-ink-500">
                Click a row to open those accounts in the Accounts explorer. {segmentsQuery.data?.note}
              </p>
            </>
          )}
        </Card>
      </div>

      <Card>
        <SectionHeading
          title="Scenario Lab — Hypothetical Retention Impact"
          subtitle="Estimate simulated MRR preserved for a selected risk band, contact coverage, and assumed success rate. This is a what-if scenario, not a causal estimate."
          action={<Badge tone="violet">Illustrative simulation</Badge>}
        />
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <SelectField
              label="Target risk band"
              value={band}
              onChange={(value) => setBand(value as RiskBand)}
              options={[
                { value: "high", label: `High risk · ${formatNumber(summary.risk_bands.high.accounts)} accts · ${formatCompactCurrency(summary.risk_bands.high.mrr)}` },
                { value: "medium", label: `Medium risk · ${formatNumber(summary.risk_bands.medium.accounts)} accts · ${formatCompactCurrency(summary.risk_bands.medium.mrr)}` },
                { value: "low", label: `Low risk · ${formatNumber(summary.risk_bands.low.accounts)} accts · ${formatCompactCurrency(summary.risk_bands.low.mrr)}` },
              ]}
            />
            <RangeField
              label="Contact coverage within band"
              value={coverage}
              min={0.1}
              max={1}
              step={0.05}
              display={formatPercent(coverage, 0)}
              onChange={setCoverage}
            />
            <RangeField
              label="Assumed success rate"
              value={successRate}
              min={0}
              max={0.5}
              step={0.05}
              display={formatPercent(successRate, 0)}
              onChange={setSuccessRate}
            />
            <InfoNote>
              Scenario math: contacted MRR × assumed success rate. It assumes the selected coverage of the
              band is contacted (highest-risk accounts first) and that contacted accounts would otherwise churn.
              No treatment effect is estimated.
            </InfoNote>
          </div>
          <div className="space-y-4 lg:col-span-8">
            {scenarioQuery.isError ? (
              <ErrorState
                title="Scenario unavailable"
                message={scenarioQuery.error instanceof Error ? scenarioQuery.error.message : "Unknown error"}
                onRetry={() => scenarioQuery.refetch()}
              />
            ) : !scenarioQuery.data ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <StatTile
                    label="Accounts contacted"
                    value={formatNumber(scenarioQuery.data.contacted_accounts)}
                    sub={`of ${formatNumber(scenarioQuery.data.accounts_in_band)} in ${band} band`}
                    tone="teal"
                  />
                  <StatTile
                    label="Contacted MRR"
                    value={formatCurrency(scenarioQuery.data.contacted_mrr)}
                    sub="exposure among contacted accounts"
                  />
                  <StatTile
                    label="Simulated monthly MRR preserved"
                    value={formatCurrency(scenarioQuery.data.simulated_monthly_mrr_preserved)}
                    sub={`${formatCurrency(scenarioQuery.data.simulated_annualized_mrr_preserved)} annualized (simulated)`}
                    tone="emerald"
                  />
                </div>
                <div className="rounded-xl border border-line p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink-700">
                      Sensitivity: simulated monthly MRR preserved (illustrative)
                    </p>
                    <span className="text-[11px] text-ink-400">
                      {titleCase(band)} band · {formatCompactCurrency(summary.risk_bands[band].mrr)} total MRR
                    </span>
                  </div>
                  <div className="scroll-thin overflow-x-auto">
                    <table className="w-full min-w-[440px] text-right text-xs">
                      <thead className="text-[10px] uppercase tracking-[0.06em] text-ink-500">
                        <tr>
                          <th className="px-2 py-1.5 text-left font-semibold">Coverage</th>
                          {[0.1, 0.2, 0.3].map((rate) => (
                            <th key={rate} className="px-2 py-1.5 font-semibold">
                              {formatPercent(rate, 0)} success
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {[0.5, 0.75, 1].map((cov) => (
                          <tr key={cov}>
                            <td className="px-2 py-1.5 text-left font-medium text-ink-700">
                              {formatPercent(cov, 0)}
                            </td>
                            {[0.1, 0.2, 0.3].map((rate) => {
                              const cell = scenarioSensitivity.find(
                                (item) => item.coverage === cov && item.rate === rate,
                              );
                              const selected = cov === coverage && rate === successRate;
                              return (
                                <td
                                  key={rate}
                                  className={cn(
                                    "px-2 py-1.5 tabular text-ink-700",
                                    selected && "rounded-md bg-brand-50 font-semibold text-brand-700",
                                  )}
                                >
                                  {formatCurrency(cell?.value ?? 0)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
            {scenarioQuery.data && (
              <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                {scenarioQuery.data.disclaimer}
              </p>
            )}
          </div>
        </div>
      </Card>

      <p className="px-1 text-[11px] leading-relaxed text-ink-400">{summary.exposure_note}</p>
    </div>
  );
}

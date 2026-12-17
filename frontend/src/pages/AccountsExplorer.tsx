import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Search,
} from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import {
  Badge,
  Card,
  DeltaChip,
  ErrorState,
  RiskPill,
  SectionHeading,
  SelectField,
  Skeleton,
  Tabs,
} from "../components/ui";
import {
  apiGet,
  type AccountSummary,
  type AccountsResponse,
  type RiskBand,
  type SummaryResponse,
} from "../lib/api";
import {
  downloadCsv,
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  titleCase,
} from "../lib/format";

const SORT_OPTIONS = [
  { value: "priority_desc", label: "Priority score (high → low)" },
  { value: "probability_desc", label: "Churn probability (high → low)" },
  { value: "probability_asc", label: "Churn probability (low → high)" },
  { value: "mrr_desc", label: "MRR (high → low)" },
  { value: "renewal_asc", label: "Renewal soonest" },
];

const PRIORITY_FORMULA =
  "priority_score = 100 × (0.60 × churn_probability + 0.25 × MRR / max_MRR + 0.15 × (1 − min(days_to_renewal, 365) / 365))";

function exportRows(items: AccountSummary[]) {
  return items.map((item) => ({
    risk_rank: item.risk_rank ?? "",
    account_id: item.account_id,
    plan_code: item.plan_code,
    billing_cycle: item.billing_cycle,
    company_size: item.company_size,
    industry: item.industry,
    mrr: item.mrr,
    churn_probability: item.churn_probability,
    risk_band: item.risk_band,
    priority_score: item.priority_score ?? "",
    renewal_date: item.renewal_date ?? "",
    days_to_renewal: item.days_to_renewal,
    risk_delta_30d: item.risk_delta_30d ?? "",
    top_driver: item.top_driver ?? "",
  }));
}

function parseRiskBandParam(value: string | null): "all" | RiskBand {
  return value === "high" || value === "medium" || value === "low" ? value : "all";
}

function parseSortParam(value: string | null): string {
  return SORT_OPTIONS.some((option) => option.value === value) ? String(value) : "priority_desc";
}

export default function AccountsExplorer() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("search") ?? "");
  const deferredSearch = useDeferredValue(search);
  const [riskBand, setRiskBand] = useState<"all" | RiskBand>(() =>
    parseRiskBandParam(searchParams.get("risk_band")),
  );
  const [plan, setPlan] = useState(() => searchParams.get("plan") ?? "all");
  const [companySize, setCompanySize] = useState(() => searchParams.get("company_size") ?? "all");
  const [billingCycle, setBillingCycle] = useState(
    () => searchParams.get("billing_cycle") ?? "all",
  );
  const [sort, setSort] = useState(() => parseSortParam(searchParams.get("sort")));
  const [limit, setLimit] = useState(25);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    setOffset(0);
  }, [deferredSearch, riskBand, plan, companySize, billingCycle, sort, limit]);

  const accountsQuery = useQuery({
    queryKey: [
      "accounts",
      deferredSearch,
      riskBand,
      plan,
      companySize,
      billingCycle,
      sort,
      limit,
      offset,
    ],
    queryFn: () =>
      apiGet<AccountsResponse>("/accounts", {
        search: deferredSearch.trim() || undefined,
        risk_band: riskBand === "all" ? undefined : riskBand,
        plan: plan === "all" ? undefined : plan,
        company_size: companySize === "all" ? undefined : companySize,
        billing_cycle: billingCycle === "all" ? undefined : billingCycle,
        sort,
        limit,
        offset,
      }),
  });
  const summaryQuery = useQuery({
    queryKey: ["summary"],
    queryFn: () => apiGet<SummaryResponse>("/analytics/summary"),
  });

  const summary = summaryQuery.data;
  const data = accountsQuery.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + limit, total);

  const planOptions = [
    { value: "all", label: "All plans" },
    ...(summary
      ? Object.keys(summary.by_plan)
          .sort()
          .map((value) => ({ value, label: titleCase(value) }))
      : ["starter", "professional", "enterprise"].map((value) => ({
          value,
          label: titleCase(value),
        }))),
  ];
  const sizeOptions = [
    { value: "all", label: "All company sizes" },
    ...(summary
      ? Object.keys(summary.by_company_size)
          .sort()
          .map((value) => ({ value, label: titleCase(value) }))
      : []),
  ];
  const cycleOptions = [
    { value: "all", label: "All billing cycles" },
    ...(summary
      ? Object.keys(summary.by_billing_cycle)
          .sort()
          .map((value) => ({ value, label: titleCase(value) }))
      : []),
  ];

  const resetFilters = () => {
    setSearch("");
    setRiskBand("all");
    setPlan("all");
    setCompanySize("all");
    setBillingCycle("all");
    setSort("priority_desc");
    setLimit(25);
    setOffset(0);
    if (searchParams.toString()) setSearchParams({}, { replace: true });
  };

  const hasActiveFilters =
    search.trim() !== "" ||
    riskBand !== "all" ||
    plan !== "all" ||
    companySize !== "all" ||
    billingCycle !== "all" ||
    sort !== "priority_desc";

  const bandCounts: Record<"all" | RiskBand, number> = {
    all: summary?.total_accounts ?? total,
    high: summary?.risk_bands.high.accounts ?? 0,
    medium: summary?.risk_bands.medium.accounts ?? 0,
    low: summary?.risk_bands.low.accounts ?? 0,
  };

  return (
    <div className="space-y-5">
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-12">
          <label className="relative block xl:col-span-3">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
              Search account
            </span>
            <Search className="pointer-events-none absolute bottom-2.5 left-3 h-3.5 w-3.5 text-ink-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Account ID, e.g. 12136"
              className="w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-3 text-xs font-medium text-ink-900 shadow-sm outline-none transition placeholder:text-ink-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
            />
          </label>
          <SelectField label="Plan" value={plan} onChange={setPlan} options={planOptions} className="xl:col-span-2" />
          <SelectField
            label="Company size"
            value={companySize}
            onChange={setCompanySize}
            options={sizeOptions}
            className="xl:col-span-2"
          />
          <SelectField
            label="Billing cycle"
            value={billingCycle}
            onChange={setBillingCycle}
            options={cycleOptions}
            className="xl:col-span-2"
          />
          <SelectField
            label="Sort by"
            value={sort}
            onChange={setSort}
            options={SORT_OPTIONS}
            className="xl:col-span-2"
          />
          <div className="flex items-end xl:col-span-1">
            <button
              type="button"
              onClick={resetFilters}
              disabled={!hasActiveFilters}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-700 shadow-sm transition hover:bg-panel disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>
      </Card>

      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 pb-4 pt-5">
          <div>
            <SectionHeading
              title="Ranked accounts"
              subtitle={`${formatNumber(total)} accounts match the current filters. Default order uses the transparent priority score (risk × value × renewal urgency).`}
              className="mb-0"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              tabs={[
                { id: "all", label: `All · ${formatNumber(bandCounts.all)}` },
                { id: "high", label: `High · ${formatNumber(bandCounts.high)}` },
                { id: "medium", label: `Medium · ${formatNumber(bandCounts.medium)}` },
                { id: "low", label: `Low · ${formatNumber(bandCounts.low)}` },
              ]}
              active={riskBand}
              onChange={(value) => setRiskBand(value as "all" | RiskBand)}
            />
            <button
              type="button"
              disabled={!items.length}
              onClick={() =>
                downloadCsv(`averta_accounts_${data?.snapshot_date ?? "latest"}.csv`, exportRows(items))
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink-950 px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-ink-900 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-brand-500 dark:text-slate-950 dark:hover:bg-brand-600"
              title="Download the accounts currently shown in this table as CSV"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
        </div>

        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="bg-panel/90 text-[10px] uppercase tracking-[0.06em] text-ink-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Account</th>
                <th className="px-3 py-3 font-semibold">Churn risk</th>
                <th className="px-3 py-3 font-semibold" title={PRIORITY_FORMULA}>
                  Priority
                </th>
                <th className="px-3 py-3 text-right font-semibold">MRR</th>
                <th className="px-3 py-3 font-semibold">Renewal</th>
                <th className="px-3 py-3 font-semibold">30-day trend</th>
                <th className="px-3 py-3 font-semibold">Top risk driver</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {accountsQuery.isError && (
                <tr>
                  <td colSpan={8} className="px-5 py-6">
                    <ErrorState
                      title="Accounts unavailable"
                      message={
                        accountsQuery.error instanceof Error ? accountsQuery.error.message : "Unknown error"
                      }
                      onRetry={() => accountsQuery.refetch()}
                    />
                  </td>
                </tr>
              )}
              {accountsQuery.isLoading &&
                !data &&
                Array.from({ length: 8 }).map((_, index) => (
                  <tr key={index}>
                    <td colSpan={8} className="px-5 py-3">
                      <Skeleton className="h-8 w-full" />
                    </td>
                  </tr>
                ))}
              {!accountsQuery.isLoading && !accountsQuery.isError && items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-14 text-center">
                    <p className="text-sm font-semibold text-ink-800">No accounts match these filters</p>
                    <p className="mt-1 text-xs text-ink-500">
                      Try clearing the search or resetting the filters.
                    </p>
                  </td>
                </tr>
              )}
              {items.map((account) => {
                const urgent = account.days_to_renewal <= 30;
                return (
                  <tr
                    key={account.account_id}
                    onClick={() => navigate(`/accounts/${account.account_id}`)}
                    className="group cursor-pointer bg-surface transition hover:bg-brand-50/40"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-panel-strong font-mono text-[11px] font-semibold text-ink-700">
                          {String(account.risk_rank ?? "•").padStart(2, "0")}
                        </span>
                        <div>
                          <Link
                            to={`/accounts/${account.account_id}`}
                            onClick={(event) => event.stopPropagation()}
                            className="font-semibold text-ink-950 underline-offset-2 hover:text-brand-600 hover:underline"
                          >
                            Account #{account.account_id}
                          </Link>
                          <p className="mt-0.5 text-[11px] text-ink-500">
                            {titleCase(account.plan_code)} · {titleCase(account.billing_cycle)} ·{" "}
                            {titleCase(account.company_size)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="w-12 text-sm font-semibold tabular text-ink-950">
                          {formatPercent(account.churn_probability)}
                        </span>
                        <RiskPill band={account.risk_band} />
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-center gap-2" title={PRIORITY_FORMULA}>
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-panel-strong">
                          <div
                            className="h-full rounded-full bg-brand-500"
                            style={{ width: `${Math.min(100, Math.max(4, account.priority_score ?? 0))}%` }}
                          />
                        </div>
                        <span className="w-10 text-xs font-semibold tabular text-ink-900">
                          {account.priority_score !== undefined ? account.priority_score.toFixed(1) : "—"}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-right font-medium tabular text-ink-900">
                      {formatCurrency(account.mrr)}
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="font-medium text-ink-900">{formatDate(account.renewal_date)}</p>
                      <p className={urgent ? "text-[11px] font-medium text-rose-700" : "text-[11px] text-ink-500"}>
                        in {account.days_to_renewal} days{urgent ? " · urgent" : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3.5">
                      <DeltaChip value={account.risk_delta_30d ?? null} suffix=" pts" positiveIsGood={false} />
                    </td>
                    <td className="px-3 py-3.5">
                      {account.top_driver ? (
                        <Badge tone="neutral" className="normal-case">
                          {titleCase(account.top_driver.replace("_", " "))}
                        </Badge>
                      ) : (
                        <span className="text-ink-400">—</span>
                      )}
                      {account.top_driver_contribution !== undefined && (
                        <p className="mt-1 text-[10px] tabular text-ink-400">
                          +{Math.round(account.top_driver_contribution * 100)} ppt contribution
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <ArrowUpRight className="ml-auto h-4 w-4 text-ink-300 transition group-hover:text-brand-600" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5 text-xs text-ink-500">
          <span>
            Showing <span className="font-semibold text-ink-900">{formatNumber(start)}</span>–
            <span className="font-semibold text-ink-900">{formatNumber(end)}</span> of{" "}
            <span className="font-semibold text-ink-900">{formatNumber(total)}</span> accounts
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5">
              Rows
              <select
                value={limit}
                onChange={(event) => setLimit(Number(event.target.value))}
                className="rounded-lg border border-line bg-surface px-2 py-1 text-xs font-medium text-ink-800 outline-none focus:border-brand-500"
              >
                {[10, 25, 50, 100].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - limit))}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-medium text-ink-700 transition hover:bg-panel disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <span className="rounded-lg bg-panel-strong px-2.5 py-1.5 font-medium tabular text-ink-700">
              Page {Math.floor(offset / limit) + 1} / {Math.max(1, Math.ceil(total / limit))}
            </span>
            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset(offset + limit)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-medium text-ink-700 transition hover:bg-panel disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}

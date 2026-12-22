import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  RotateCcw,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import {
  ApiError,
  apiGet,
  exportAccountsCsv,
  type AccountDetail as AccountDetailType,
  type AccountHistoryResponse,
  type AccountsResponse,
  type AccountSummary,
  type ExplanationResponse,
  type RiskBand,
  type SummaryResponse,
} from "../lib/api";
import {
  cn,
  downloadCsv,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  formatSignedPoints,
  humanizeFeature,
  RISK_META,
  titleCase,
} from "../lib/format";
import { PRESET_VIEWS } from "../lib/navigation";
import { usePageMeta } from "../lib/usePageMeta";
import {
  Badge,
  Button,
  Card,
  DeltaChip,
  Drawer,
  EmptyState,
  ErrorState,
  IconButton,
  RiskPill,
  SelectField,
  Skeleton,
  Tabs,
  useToast,
} from "../components/ui";

const SORT_VALUES = [
  "priority_desc",
  "probability_desc",
  "probability_asc",
  "mrr_desc",
  "renewal_asc",
  "risk_rank_asc",
] as const;
type SortValue = (typeof SORT_VALUES)[number];
const SORT_OPTIONS: Array<{ value: SortValue; label: string }> = [
  { value: "priority_desc", label: "Priority score (highest)" },
  { value: "probability_desc", label: "Churn probability (highest)" },
  { value: "probability_asc", label: "Churn probability (lowest)" },
  { value: "mrr_desc", label: "MRR (highest)" },
  { value: "renewal_asc", label: "Renewal (soonest)" },
  { value: "risk_rank_asc", label: "Risk rank" },
];
const LIMIT_OPTIONS = [10, 25, 50, 100] as const;
const PLANS = [
  { value: "all", label: "All plans" },
  { value: "enterprise", label: "Enterprise" },
  { value: "professional", label: "Professional" },
  { value: "starter", label: "Starter" },
];
const SIZES = [
  { value: "all", label: "All company sizes" },
  { value: "large_enterprise", label: "Large Enterprise" },
  { value: "medium_business", label: "Medium Business" },
  { value: "small_business", label: "Small Business" },
  { value: "startup", label: "Startup" },
];
const CYCLES = [
  { value: "all", label: "All billing cycles" },
  { value: "annual", label: "Annual" },
  { value: "monthly", label: "Monthly" },
];

interface AccountQueryState {
  search: string;
  riskBand: "all" | RiskBand;
  plan: string;
  companySize: string;
  billingCycle: string;
  sort: SortValue;
  limit: number;
  offset: number;
  preview: number | null;
}

function parseState(params: URLSearchParams): AccountQueryState {
  const risk = params.get("risk_band");
  const sortParam = params.get("sort");
  const limitParam = Number(params.get("limit"));
  const offsetParam = Number(params.get("offset"));
  const previewRaw = Number(params.get("preview"));
  return {
    search: params.get("search") ?? "",
    riskBand: risk === "high" || risk === "medium" || risk === "low" ? risk : "all",
    plan: params.get("plan") ?? "all",
    companySize: params.get("company_size") ?? "all",
    billingCycle: params.get("billing_cycle") ?? "all",
    sort: (SORT_VALUES as readonly string[]).includes(sortParam ?? "")
      ? (sortParam as SortValue)
      : "priority_desc",
    limit: ([10, 25, 50, 100] as number[]).includes(limitParam) ? limitParam : 25,
    offset: Number.isFinite(offsetParam) && offsetParam > 0 ? Math.floor(offsetParam) : 0,
    preview: Number.isFinite(previewRaw) && previewRaw > 0 ? Math.floor(previewRaw) : null,
  };
}

function buildParams(state: AccountQueryState, includePaging = true): URLSearchParams {
  const params = new URLSearchParams();
  if (state.search.trim()) params.set("search", state.search.trim());
  if (state.riskBand !== "all") params.set("risk_band", state.riskBand);
  if (state.plan !== "all") params.set("plan", state.plan);
  if (state.companySize !== "all") params.set("company_size", state.companySize);
  if (state.billingCycle !== "all") params.set("billing_cycle", state.billingCycle);
  if (state.sort !== "priority_desc") params.set("sort", state.sort);
  if (includePaging) {
    if (state.limit !== 25) params.set("limit", String(state.limit));
    if (state.offset > 0) params.set("offset", String(state.offset));
  }
  if (state.preview) params.set("preview", String(state.preview));
  return params;
}

function apiParams(state: AccountQueryState) {
  return {
    search: state.search.trim() || undefined,
    risk_band: state.riskBand === "all" ? undefined : state.riskBand,
    plan: state.plan === "all" ? undefined : state.plan,
    company_size: state.companySize === "all" ? undefined : state.companySize,
    billing_cycle: state.billingCycle === "all" ? undefined : state.billingCycle,
    sort: state.sort,
    limit: state.limit,
    offset: state.offset,
  };
}

function detectPreset(state: AccountQueryState): string {
  const base =
    !state.search.trim() &&
    state.companySize === "all" &&
    state.billingCycle === "all" &&
    state.limit === 25 &&
    state.offset === 0;
  if (!base) return "custom";
  if (state.riskBand === "high" && state.plan === "all" && state.sort === "renewal_asc") {
    return "High-risk renewals";
  }
  if (state.riskBand === "high" && state.plan === "enterprise" && state.sort === "mrr_desc") {
    return "Enterprise at risk";
  }
  if (state.riskBand === "high" && state.plan === "starter" && state.sort === "probability_desc") {
    return "Starter watchlist";
  }
  if (state.riskBand === "all" && state.plan === "all" && state.sort === "priority_desc") {
    return "Top priority";
  }
  return "custom";
}

function ExportRow(item: AccountSummary) {
  return {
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
  };
}

function urgencyLabel(days: number): { text: string; className: string } {
  if (days <= 14) return { text: `in ${days} days`, className: "text-risk-high" };
  if (days <= 30) return { text: `in ${days} days`, className: "text-risk-medium" };
  return { text: `in ${days} days`, className: "text-ink-3" };
}

export default function AccountsExplorer() {
  usePageMeta(
    "Accounts - Averta",
    "Search, filter, and prioritize InsightFlow accounts by churn risk, value, and renewal timing.",
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const { push } = useToast();
  const state = useMemo(() => parseState(searchParams), [searchParams]);
  const [searchInput, setSearchInput] = useState(state.search);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    setSearchInput(state.search);
  }, [state.search]);

  const write = (patch: Partial<AccountQueryState>, options?: { replace?: boolean }) => {
    const next: AccountQueryState = { ...state, ...patch };
    if (!("offset" in patch)) next.offset = 0;
    if ("limit" in patch && !("offset" in patch)) next.offset = 0;
    setSearchParams(buildParams(next), { replace: options?.replace ?? false });
  };

  useEffect(() => {
    if (searchInput === state.search) return;
    const handle = window.setTimeout(() => {
      write({ search: searchInput, offset: 0 }, { replace: true });
    }, 300);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput, state.search]);

  const params = apiParams(state);
  const queryKey = useMemo(
    () => [
      "accounts",
      state.search.trim(),
      state.riskBand,
      state.plan,
      state.companySize,
      state.billingCycle,
      state.sort,
      state.limit,
      state.offset,
    ],
    [
      state.search,
      state.riskBand,
      state.plan,
      state.companySize,
      state.billingCycle,
      state.sort,
      state.limit,
      state.offset,
    ],
  );
  const accountsQuery = useQuery({
    queryKey,
    queryFn: () => apiGet<AccountsResponse>("/accounts", params),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const summaryQuery = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: () => apiGet<SummaryResponse>("/analytics/summary"),
    staleTime: 60_000,
  });

  const data = accountsQuery.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const aggregates = data?.aggregates;
  const summary = summaryQuery.data;
  const rangeStart = total === 0 ? 0 : state.offset + 1;
  const rangeEnd = Math.min(state.offset + state.limit, total);
  const totalPages = Math.max(1, Math.ceil(total / state.limit));
  const currentPage = Math.floor(state.offset / state.limit) + 1;

  useEffect(() => {
    setSelected(new Set());
  }, [
    state.search,
    state.riskBand,
    state.plan,
    state.companySize,
    state.billingCycle,
    state.sort,
    state.limit,
    state.offset,
  ]);

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (state.search.trim()) {
    activeChips.push({
      key: "search",
      label: `Search: ${state.search.trim()}`,
      onRemove: () => {
        setSearchInput("");
        write({ search: "", offset: 0 });
      },
    });
  }
  if (state.riskBand !== "all") {
    activeChips.push({
      key: "risk",
      label: RISK_META[state.riskBand].label,
      onRemove: () => write({ riskBand: "all" }),
    });
  }
  if (state.plan !== "all") {
    activeChips.push({
      key: "plan",
      label: titleCase(state.plan),
      onRemove: () => write({ plan: "all" }),
    });
  }
  if (state.companySize !== "all") {
    activeChips.push({
      key: "size",
      label: titleCase(state.companySize),
      onRemove: () => write({ companySize: "all" }),
    });
  }
  if (state.billingCycle !== "all") {
    activeChips.push({
      key: "cycle",
      label: `${titleCase(state.billingCycle)} billing`,
      onRemove: () => write({ billingCycle: "all" }),
    });
  }

  const resetAll = () => {
    setSearchInput("");
    setSelected(new Set());
    setSearchParams(new URLSearchParams());
  };

  const riskTabOptions: Array<{ value: "all" | RiskBand; label: string; count?: string }> = [
    { value: "all", label: "All", count: summary ? formatNumber(summary.total_accounts) : undefined },
    {
      value: "high",
      label: "High",
      count: summary ? formatNumber(summary.risk_bands.high.accounts) : undefined,
    },
    {
      value: "medium",
      label: "Medium",
      count: summary ? formatNumber(summary.risk_bands.medium.accounts) : undefined,
    },
    {
      value: "low",
      label: "Low",
      count: summary ? formatNumber(summary.risk_bands.low.accounts) : undefined,
    },
  ];

  const presetName = detectPreset(state);
  const viewOptions = [
    ...PRESET_VIEWS.map((view) => ({ value: view.name, label: view.name })),
    ...(presetName === "custom" ? [{ value: "custom", label: "Custom view" }] : []),
  ];

  const toggleSelected = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allOnPageSelected = items.length > 0 && items.every((item) => selected.has(item.account_id));
  const toggleAllOnPage = () => {
    setSelected((current) => {
      const next = new Set(current);
      if (items.every((item) => next.has(item.account_id))) {
        items.forEach((item) => next.delete(item.account_id));
      } else {
        items.forEach((item) => next.add(item.account_id));
      }
      return next;
    });
  };

  const selectedItems = items.filter((item) => selected.has(item.account_id));

  const copySelectedIds = async () => {
    const text = selectedItems.map((item) => item.account_id).join(", ");
    try {
      await navigator.clipboard.writeText(text);
      push(`Copied ${selectedItems.length} account ID${selectedItems.length === 1 ? "" : "s"}`, "success");
    } catch {
      push("Clipboard is unavailable in this browser", "error");
    }
  };

  const exportSelected = () => {
    const rows = selectedItems.map(ExportRow);
    if (!rows.length) return;
    downloadCsv(`averta_accounts_selected_${data?.snapshot_date ?? "snapshot"}.csv`, rows);
    push(`Exported ${rows.length} selected account${rows.length === 1 ? "" : "s"}`, "success");
  };

  const exportAllFiltered = () => {
    exportAccountsCsv({
      search: params.search,
      risk_band: params.risk_band,
      plan: params.plan,
      company_size: params.company_size,
      billing_cycle: params.billing_cycle,
      sort: params.sort,
    });
    push("Preparing CSV export of the filtered accounts...");
  };

  const accountLinkState = { from: `${location.pathname}${location.search}` };

  return (
    <div className="min-w-0">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em] text-ink">
            Accounts
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">
            Search, filter, and prioritize accounts by churn risk, value, and renewal timing.
            Every filter, sort, and page lives in the URL.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={exportAllFiltered} disabled={total === 0}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
          </Button>
        </div>
      </div>

      <Card className="mb-4 p-3 sm:p-4">
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto] xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <label htmlFor="accounts-search" className="sr-only">
              Search accounts by ID
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                aria-hidden="true"
              />
              <input
                id="accounts-search"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search by account ID, e.g. 12136"
                className="av-input pl-9"
                autoComplete="off"
              />
            </div>
          </div>
          <SelectField
            label="View"
            hideLabel
            value={presetName === "custom" ? "custom" : presetName}
            onChange={(value) => {
              if (value === "custom") return;
              const preset = PRESET_VIEWS.find((view) => view.name === value);
              if (preset) setSearchParams(new URLSearchParams(preset.query));
            }}
            options={viewOptions}
            className="min-w-0 md:w-44"
          />
          <SelectField
            label="Sort by"
            hideLabel
            value={state.sort}
            onChange={(value) => write({ sort: value as SortValue })}
            options={SORT_OPTIONS}
            className="min-w-0 md:w-52"
          />
          <div className="flex items-center gap-2">
            {activeChips.length > 0 ? (
              <Button variant="ghost" size="sm" onClick={resetAll}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-3 flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 max-w-full">
            <Tabs
              ariaLabel="Filter by risk band"
              idBase="accounts-risk"
              variant="pill"
              value={state.riskBand}
              onChange={(value) => write({ riskBand: value })}
              options={riskTabOptions}
            />
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3 xl:w-[520px]">
            <SelectField
              label="Plan"
              hideLabel
              value={state.plan}
              onChange={(value) => write({ plan: value })}
              options={PLANS}
              className="min-w-0"
            />
            <SelectField
              label="Company size"
              hideLabel
              value={state.companySize}
              onChange={(value) => write({ companySize: value })}
              options={SIZES}
              className="min-w-0"
            />
            <SelectField
              label="Billing cycle"
              hideLabel
              value={state.billingCycle}
              onChange={(value) => write({ billingCycle: value })}
              options={CYCLES}
              className="min-w-0"
            />
          </div>
        </div>

        {activeChips.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Active filters">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
                aria-label={`Remove filter ${chip.label}`}
              >
                {chip.label}
                <X className="h-3 w-3 text-ink-3" aria-hidden="true" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetAll}
              className="px-1.5 text-xs font-medium text-brand hover:underline"
            >
              Clear all
            </button>
          </div>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3">
          <div className="min-w-0 text-xs text-ink-2">
            {accountsQuery.isError ? (
              "Unable to load accounts"
            ) : data ? (
              <>
                Showing{" "}
                <span className="font-semibold text-ink tabular">
                  {formatNumber(rangeStart)}–{formatNumber(rangeEnd)}
                </span>{" "}
                of <span className="font-semibold text-ink tabular">{formatNumber(total)}</span>{" "}
                accounts
                {accountsQuery.isFetching ? (
                  <span className="ml-2 text-ink-3" aria-live="polite">
                    Updating...
                  </span>
                ) : null}
              </>
            ) : (
              "Loading accounts..."
            )}
          </div>
          {aggregates && !accountsQuery.isError ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
              <span>
                Filtered MRR{" "}
                <span className="font-semibold text-ink tabular">
                  {formatCompactCurrency(aggregates.total_mrr)}
                </span>
              </span>
              <span className="hidden sm:inline">
                High risk{" "}
                <span className="font-semibold text-ink tabular">
                  {formatNumber(aggregates.high_risk_accounts)}
                </span>{" "}
                accounts ·{" "}
                <span className="font-semibold text-ink tabular">
                  {formatCompactCurrency(aggregates.high_risk_mrr)}
                </span>
              </span>
              <span className="hidden md:inline">
                Avg probability{" "}
                <span className="font-semibold text-ink tabular">
                  {formatPercent(aggregates.mean_churn_probability)}
                </span>
              </span>
            </div>
          ) : null}
        </div>

        {accountsQuery.isError ? (
          <div className="p-4">
            <ErrorState
              title="Accounts unavailable"
              message={
                accountsQuery.error instanceof ApiError
                  ? accountsQuery.error.message
                  : "Could not load accounts from the API."
              }
              onRetry={() => accountsQuery.refetch()}
            />
          </div>
        ) : (
          <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto">
            <table className="av-table min-w-[1060px]">
              <caption className="sr-only">
                Scored accounts with churn probability, risk band, priority, MRR, renewal date,
                30-day risk change, and top driver.
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="w-10 px-3">
                    <input
                      type="checkbox"
                      aria-label="Select all accounts on this page"
                      checked={allOnPageSelected}
                      onChange={toggleAllOnPage}
                      disabled={items.length === 0}
                      className="h-4 w-4 cursor-pointer accent-[var(--av-accent)]"
                    />
                  </th>
                  <th scope="col">#</th>
                  <th scope="col">Account</th>
                  <th scope="col" className="text-right">60d risk</th>
                  <th scope="col">Risk band</th>
                  <th scope="col" className="text-right">Priority</th>
                  <th scope="col" className="text-right">MRR</th>
                  <th scope="col">Renewal</th>
                  <th scope="col">30-day change</th>
                  <th scope="col">Top driver</th>
                </tr>
              </thead>
              <tbody>
                {accountsQuery.isLoading && !data
                  ? Array.from({ length: 8 }).map((_, index) => (
                      <tr key={index}>
                        {Array.from({ length: 10 }).map((__, cell) => (
                          <td key={cell} className="px-3 py-3">
                            <Skeleton className="h-4 w-full min-w-6" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : items.map((item) => {
                      const urgency = urgencyLabel(item.days_to_renewal);
                      return (
                        <tr
                          key={item.account_id}
                          data-selected={selected.has(item.account_id) ? "true" : undefined}
                        >
                          <td className="px-3">
                            <input
                              type="checkbox"
                              aria-label={`Select account ${item.account_id}`}
                              checked={selected.has(item.account_id)}
                              onChange={() => toggleSelected(item.account_id)}
                              className="h-4 w-4 cursor-pointer accent-[var(--av-accent)]"
                            />
                          </td>
                          <td className="px-3 text-xs text-ink-3 tabular">{item.risk_rank ?? "-"}</td>
                          <td className="min-w-[210px]">
                            <div className="flex items-center gap-2">
                              <div className="min-w-0">
                                <Link
                                  to={`/app/accounts/${item.account_id}`}
                                  state={accountLinkState}
                                  className="font-medium text-ink underline-offset-2 hover:text-brand hover:underline"
                                >
                                  Account #{item.account_id}
                                </Link>
                                <p className="mt-0.5 truncate text-xs text-ink-3">
                                  {titleCase(item.plan_code)} · {titleCase(item.billing_cycle)} ·{" "}
                                  {titleCase(item.company_size)}
                                </p>
                              </div>
                              <IconButton
                                label={`Quick view account ${item.account_id}`}
                                className="ml-auto h-7 w-7 shrink-0"
                                onClick={() => write({ preview: item.account_id }, { replace: true })}
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              </IconButton>
                            </div>
                          </td>
                          <td className="px-3 text-right font-semibold text-ink tabular">
                            {formatPercent(item.churn_probability)}
                          </td>
                          <td className="px-3">
                            <RiskPill band={item.risk_band} />
                          </td>
                          <td className="px-3 text-right">
                            <span className="font-medium text-ink tabular">
                              {item.priority_score !== undefined
                                ? item.priority_score.toFixed(1)
                                : "-"}
                            </span>
                            <span className="mt-1 block h-1 w-16 rounded-full bg-muted">
                              <span
                                className="block h-1 rounded-full bg-brand"
                                style={{
                                  width: `${Math.max(0, Math.min(100, item.priority_score ?? 0))}%`,
                                }}
                              />
                            </span>
                          </td>
                          <td className="px-3 text-right font-medium text-ink tabular">
                            {formatCurrency(item.mrr)}
                          </td>
                          <td className="whitespace-nowrap">
                            <span className="block text-ink">{formatDate(item.renewal_date)}</span>
                            <span className={cn("text-xs", urgency.className)}>{urgency.text}</span>
                          </td>
                          <td className="px-3">
                            <DeltaChip value={item.risk_delta_30d} />
                          </td>
                          <td className="min-w-[170px]">
                            {item.top_driver ? (
                              <>
                                <span className="block text-xs font-medium text-ink">
                                  {humanizeFeature(item.top_driver)}
                                </span>
                                <span className="mt-0.5 block text-xs text-ink-3 tabular">
                                  {item.top_driver_contribution !== undefined
                                    ? `${formatSignedPoints(item.top_driver_contribution)} contribution`
                                    : "Driver contribution unavailable"}
                                </span>
                              </>
                            ) : (
                              <span className="text-xs text-ink-3">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
            {!accountsQuery.isLoading && !accountsQuery.isError && items.length === 0 ? (
              <EmptyState
                icon={<SearchX className="h-5 w-5" aria-hidden="true" />}
                title="No accounts match these filters"
                message="Try a different account ID, clear a filter, or reset the view to see the full portfolio."
                action={
                  <Button variant="secondary" size="sm" onClick={resetAll}>
                    Clear all filters
                  </Button>
                }
              />
            ) : null}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle px-4 py-3">
          <p className="text-xs text-ink-3 tabular">
            Page {formatNumber(currentPage)} of {formatNumber(totalPages)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <SelectField
              label="Rows per page"
              hideLabel
              value={String(state.limit)}
              onChange={(value) => write({ limit: Number(value) as 10 | 25 | 50 | 100 })}
              options={LIMIT_OPTIONS.map((limit) => ({ value: String(limit), label: `${limit} rows` }))}
              className="w-[104px]"
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={state.offset === 0 || accountsQuery.isFetching}
              onClick={() => write({ offset: Math.max(0, state.offset - state.limit) })}
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Prev
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={state.offset + state.limit >= total || accountsQuery.isFetching}
              onClick={() => write({ offset: state.offset + state.limit })}
            >
              Next <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>

      {selected.size > 0 ? (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-3">
          <div
            className="av-animate-pop flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-elevated p-1.5 pl-3 shadow-dialog"
            role="region"
            aria-label="Bulk actions for selected accounts"
          >
            <span className="mr-1 text-xs font-semibold text-ink tabular">
              {selected.size} selected
            </span>
            <Button variant="ghost" size="sm" onClick={copySelectedIds}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy IDs
            </Button>
            <Button variant="ghost" size="sm" onClick={exportSelected}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export selected
            </Button>
            <IconButton label="Clear selection" className="h-8 w-8" onClick={() => setSelected(new Set())}>
              <X className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      ) : null}

      <QuickViewDrawer
        accountId={state.preview}
        items={items}
        onClose={() => write({ preview: null }, { replace: true })}
        onNavigate={(id) => write({ preview: id }, { replace: true })}
        linkState={accountLinkState}
        returnQuery={location.search}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Account quick-view drawer                                                  */
/* -------------------------------------------------------------------------- */

function QuickViewDrawer({
  accountId,
  items,
  onClose,
  onNavigate,
  linkState,
  returnQuery,
}: {
  accountId: number | null;
  items: AccountSummary[];
  onClose: () => void;
  onNavigate: (id: number) => void;
  linkState: { from: string };
  returnQuery: string;
}) {
  const enabled = accountId !== null;
  const detailQuery = useQuery({
    queryKey: ["account-preview", accountId],
    queryFn: () => apiGet<AccountDetailType>(`/accounts/${accountId}`),
    enabled,
    retry: (count, error) =>
      !(error instanceof ApiError && (error.status === 404 || error.status === 422)) && count < 2,
  });
  const explanationQuery = useQuery({
    queryKey: ["account-preview-explanation", accountId],
    queryFn: () => apiGet<ExplanationResponse>(`/accounts/${accountId}/explanation`, { top_n: 6 }),
    enabled,
    retry: (count, error) =>
      !(error instanceof ApiError && (error.status === 404 || error.status === 422)) && count < 2,
  });
  const historyQuery = useQuery({
    queryKey: ["account-preview-history", accountId],
    queryFn: () => apiGet<AccountHistoryResponse>(`/accounts/${accountId}/history`),
    enabled,
  });

  const index = items.findIndex((item) => item.account_id === accountId);
  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < items.length - 1;
  const detail = detailQuery.data;
  const explanation = explanationQuery.data;
  const snapshots = historyQuery.data?.snapshots ?? [];
  const cleanQuery = new URLSearchParams(returnQuery);
  cleanQuery.delete("preview");
  const fullAccountHref =
    accountId !== null
      ? `/app/accounts/${accountId}${cleanQuery.toString() ? `?${cleanQuery.toString()}` : ""}`
      : "/app/accounts";

  return (
    <Drawer
      open={accountId !== null}
      onClose={onClose}
      title={accountId !== null ? `Account #${accountId}` : "Account"}
      headerExtra={
        detail ? <RiskPill band={detail.risk_band} /> : null
      }
      footer={
        detail ? (
          <>
            <div className="flex items-center gap-1">
              <IconButton
                label="Previous account"
                bordered
                disabled={!hasPrev}
                onClick={() => {
                  if (hasPrev && accountId !== null) onNavigate(items[index - 1].account_id);
                }}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </IconButton>
              <span className="px-1 text-xs text-ink-3 tabular">
                {index >= 0 ? `${index + 1} of ${items.length}` : "Not in current page"}
              </span>
              <IconButton
                label="Next account"
                bordered
                disabled={!hasNext}
                onClick={() => {
                  if (hasNext && accountId !== null) onNavigate(items[index + 1].account_id);
                }}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </div>
            <Link
              to={fullAccountHref}
              state={linkState}
              className="av-btn av-btn-primary av-btn-sm"
              onClick={onClose}
            >
              Open full account
            </Link>
          </>
        ) : undefined
      }
    >
      {detailQuery.isLoading ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-16 w-full" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
          <Skeleton className="h-32 w-full" />
        </div>
      ) : detailQuery.isError || !detail ? (
        <ErrorState
          title={
            detailQuery.error instanceof ApiError && detailQuery.error.status === 404
              ? "Account not found"
              : "Account unavailable"
          }
          message={
            detailQuery.error instanceof ApiError
              ? detailQuery.error.message
              : "Could not load this account."
          }
          onRetry={
            detailQuery.error instanceof ApiError && detailQuery.error.status === 404
              ? undefined
              : () => detailQuery.refetch()
          }
        />
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-xs text-ink-2">
              {titleCase(detail.plan_code)} plan · {titleCase(detail.billing_cycle)} billing ·{" "}
              {titleCase(detail.company_size)}
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {titleCase(detail.industry)} · {detail.country_code ?? "US"} · Synthetic account
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="av-card-subtle p-3">
              <p className="av-eyebrow">60-day churn risk</p>
              <p className="mt-1 text-xl font-semibold text-ink tabular">
                {formatPercent(detail.churn_probability)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-3">
                Threshold {formatPercent(detail.decision_threshold)} · Rank #{detail.risk_rank ?? "-"}
              </p>
            </div>
            <div className="av-card-subtle p-3">
              <p className="av-eyebrow">Current MRR</p>
              <p className="mt-1 text-xl font-semibold text-ink tabular">
                {formatCurrency(detail.mrr)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-3">Priority {detail.priority_score?.toFixed(1) ?? "-"}</p>
            </div>
            <div className="av-card-subtle p-3">
              <p className="av-eyebrow">Next renewal</p>
              <p className="mt-1 text-sm font-semibold text-ink">
                {formatDate(detail.renewal_date)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-3">in {detail.days_to_renewal} days</p>
            </div>
            <div className="av-card-subtle p-3">
              <p className="av-eyebrow">30-day change</p>
              <div className="mt-2">
                <DeltaChip value={detail.risk_delta_30d} />
              </div>
              <p className="mt-1 text-[11px] text-ink-3">
                {snapshots.length} monthly snapshots
              </p>
            </div>
          </div>

          {explanation ? (
            <>
              <section aria-label="Why this account, why now">
                <h3 className="text-sm font-semibold text-ink">Why this account, why now</h3>
                <ol className="mt-2 space-y-1.5">
                  {explanation.summary_sentences.map((sentence, indexSentence) => (
                    <li key={indexSentence} className="flex gap-2 text-xs leading-relaxed text-ink-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-ink-2">
                        {indexSentence + 1}
                      </span>
                      <span>{sentence}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section aria-label="Top risk drivers">
                <h3 className="text-sm font-semibold text-ink">Top risk drivers</h3>
                <div tabIndex={0} className="scroll-thin mt-2 overflow-x-auto rounded-lg border border-line-subtle">
                  <table className="av-table min-w-[360px]">
                    <thead>
                      <tr>
                        <th scope="col">Driver</th>
                        <th scope="col" className="text-right">Account</th>
                        <th scope="col" className="text-right">Baseline</th>
                        <th scope="col" className="text-right">Contribution</th>
                      </tr>
                    </thead>
                    <tbody>
                      {explanation.top_reasons.map((reason) => (
                        <tr key={reason.feature}>
                          <th scope="row" className="text-left font-medium">
                            {humanizeFeature(reason.feature)}
                          </th>
                          <td className="text-right tabular">{reason.value ?? "-"}</td>
                          <td className="text-right text-ink-2 tabular">{reason.baseline_value ?? "-"}</td>
                          <td className="text-right">
                            <DeltaChip value={reason.contribution} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">{explanation.disclaimer}</p>
              </section>

              <section aria-label="Suggested playbook">
                <h3 className="text-sm font-semibold text-ink">Suggested playbook</h3>
                <div className="mt-2 space-y-2">
                  {explanation.playbook_suggestions.map((suggestion) => (
                    <div key={suggestion.title} className="av-card-subtle p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-ink">{suggestion.title}</p>
                        <Badge
                          tone={
                            suggestion.urgency === "now"
                              ? "high"
                              : suggestion.urgency === "soon"
                                ? "medium"
                                : "low"
                          }
                          className="capitalize"
                        >
                          {suggestion.urgency}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-2">{suggestion.rationale}</p>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
                        <span className="font-semibold text-ink">Suggested action: </span>
                        {suggestion.suggested_action}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">
                  {explanation.playbook_disclaimer}
                </p>
              </section>
            </>
          ) : explanationQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <ErrorState
              title="Explanation unavailable"
              message="The local explanation could not be loaded for this account."
              onRetry={() => explanationQuery.refetch()}
            />
          )}
        </div>
      )}
    </Drawer>
  );
}

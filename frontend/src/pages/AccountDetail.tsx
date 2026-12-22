import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";

import {
  DriverBarsChart,
  AccountSignalsChart,
  RiskTrendChart,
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
  RiskPill,
  SectionHeading,
  Skeleton,
  StatTile,
  Tabs,
} from "../components/ui";
import {
  ApiError,
  apiGet,
  type AccountDetail as AccountDetailType,
  type AccountHistoryResponse,
  type ExplanationReason,
  type ExplanationResponse,
} from "../lib/api";
import {
  cn,
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  formatShortDate,
  formatSignedPoints,
  humanizeFeature,
  titleCase,
} from "../lib/format";
import { usePageMeta } from "../lib/usePageMeta";

const TAB_VALUES = ["overview", "drivers", "signals", "playbook", "context"] as const;
type DetailTab = (typeof TAB_VALUES)[number];
const TAB_OPTIONS: Array<{ value: DetailTab; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "drivers", label: "Drivers" },
  { value: "signals", label: "Signals" },
  { value: "playbook", label: "Playbook" },
  { value: "context", label: "Context" },
];

function retryUnlessNotFound(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return false;
  return failureCount < 2;
}

export default function AccountDetail() {
  const { accountId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const rawId = accountId ?? "";
  const validId = /^\d+$/.test(rawId) && Number(rawId) > 0;
  const numericId = validId ? Number(rawId) : 0;
  const tabParam = searchParams.get("tab");
  const tab: DetailTab = (TAB_VALUES as readonly string[]).includes(tabParam ?? "")
    ? (tabParam as DetailTab)
    : "overview";

  const detailQuery = useQuery({
    queryKey: ["account", numericId],
    queryFn: () => apiGet<AccountDetailType>(`/accounts/${numericId}`),
    enabled: validId,
    retry: retryUnlessNotFound,
  });
  const notFound =
    detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
  const historyQuery = useQuery({
    queryKey: ["account-history", numericId],
    queryFn: () => apiGet<AccountHistoryResponse>(`/accounts/${numericId}/history`),
    enabled: validId && !notFound && !detailQuery.isError,
    retry: retryUnlessNotFound,
  });
  const explanationQuery = useQuery({
    queryKey: ["account-explanation", numericId],
    queryFn: () => apiGet<ExplanationResponse>(`/accounts/${numericId}/explanation`, { top_n: 8 }),
    enabled: validId && !notFound && !detailQuery.isError,
    retry: retryUnlessNotFound,
  });

  const account = detailQuery.data;
  usePageMeta(
    account ? `Account #${account.account_id} - Averta` : "Account 360 - Averta",
    "Account risk trend, drivers, engagement signals, and suggested retention playbook.",
  );

  const fromState = (location.state as { from?: string } | null)?.from;
  const backTo =
    typeof fromState === "string" && fromState.startsWith("/app/accounts") ? fromState : "/app/accounts";

  const setTab = (next: DetailTab) => {
    const params = new URLSearchParams(searchParams);
    if (next === "overview") params.delete("tab");
    else params.set("tab", next);
    setSearchParams(params, { replace: false });
  };

  if (!validId) {
    return (
      <div className="min-w-0 space-y-4">
        <Link to="/app/accounts" className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to accounts
        </Link>
        <ErrorState
          title="Invalid account"
          message="The account ID in the URL is not valid. Use a numeric account ID such as 12136."
        />
      </div>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="min-w-0 space-y-4" aria-busy="true">
        <span className="sr-only">Loading account...</span>
        <Card className="p-5">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-3 h-4 w-80" />
        </Card>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Card key={index} className="p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-4 h-8 w-24" />
            </Card>
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-12">
          <Card className="h-[340px] xl:col-span-8">
            <Skeleton className="h-full w-full" />
          </Card>
          <Card className="h-[340px] xl:col-span-4">
            <Skeleton className="h-full w-full" />
          </Card>
        </div>
      </div>
    );
  }

  if (detailQuery.isError || !account) {
    return (
      <div className="min-w-0 space-y-4">
        <Link to={backTo} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to accounts
        </Link>
        <ErrorState
          title={notFound ? "Account not found" : "Account unavailable"}
          message={
            notFound
              ? `Account #${numericId} was not found in the current snapshot.`
              : detailQuery.error instanceof Error
                ? detailQuery.error.message
                : "Unknown error loading account."
          }
          onRetry={notFound ? undefined : () => detailQuery.refetch()}
        />
      </div>
    );
  }

  const explanation = explanationQuery.data;
  const snapshots = historyQuery.data?.snapshots ?? [];
  const latestSnapshot = snapshots.length ? snapshots[snapshots.length - 1] : null;
  const threshold = account.decision_threshold;
  const askHref = `/app/assistant?account=${account.account_id}`;
  const panelId = (value: DetailTab) => `account-tab-panel-${value}`;

  return (
    <div className="min-w-0">
      {/* Sticky account header */}
      <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              to={backTo}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to accounts
            </Link>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em] text-ink">
                Account #{account.account_id}
              </h1>
              <RiskPill band={account.risk_band} />
              <Badge tone="brand">Synthetic account</Badge>
            </div>
            <p className="mt-1 text-xs text-ink-2">
              {titleCase(account.plan_code)} plan · {titleCase(account.billing_cycle)} billing ·{" "}
              {titleCase(account.company_size)} · {titleCase(account.industry)} ·{" "}
              {account.country_code ?? "US"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden text-xs text-ink-3 tabular md:inline">
              Snapshot {account.snapshot_date} · Rank #{account.risk_rank ?? "-"}
            </span>
            <Link to="/app/model?tab=explainability" className="av-btn av-btn-ghost av-btn-sm">
              How scores work
            </Link>
            <Link to={askHref} className="av-btn av-btn-secondary av-btn-sm">
              <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> Ask about this account
            </Link>
          </div>
        </div>
      </div>

      {/* KPI row */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Churn probability (60d)"
          value={formatPercent(account.churn_probability)}
          sub={`Threshold ${formatPercent(threshold)}`}
        />
        <KpiCard
          label="Current MRR"
          value={formatCurrency(account.mrr)}
          sub={`${titleCase(account.billing_cycle)} billing`}
        />
        <KpiCard
          label="Next renewal"
          value={<span className="text-[22px]">{formatDate(account.renewal_date)}</span>}
          sub={`in ${account.days_to_renewal} days`}
        />
        <KpiCard
          label="Priority score"
          value={account.priority_score !== undefined ? account.priority_score.toFixed(1) : "-"}
          sub="Heuristic: risk 60% · value 25% · urgency 15%"
        />
        <KpiCard
          label="Risk change vs prior snapshot"
          value={
            account.risk_delta_30d === null || account.risk_delta_30d === undefined
              ? "-"
              : `${account.risk_delta_30d > 0 ? "+" : account.risk_delta_30d < 0 ? "−" : ""}${Math.abs(account.risk_delta_30d * 100).toFixed(1)} pts`
          }
          sub={
            account.risk_delta_30d === null || account.risk_delta_30d === undefined
              ? "No prior snapshot"
              : account.risk_delta_30d > 0
                ? "Risk increased vs prior monthly snapshot"
                : account.risk_delta_30d < 0
                  ? "Risk decreased vs prior monthly snapshot"
                  : "Risk unchanged vs prior monthly snapshot"
          }
        />
      </div>

      <Tabs
        ariaLabel="Account sections"
        idBase="account-tabs"
        value={tab}
        onChange={setTab}
        options={TAB_OPTIONS}
        className="mb-4"
      />

      {tab === "overview" ? (
        <div
          role="tabpanel"
          id={panelId("overview")}
          aria-labelledby="account-tabs-tab-overview"
          className="grid min-w-0 gap-4 xl:grid-cols-12"
        >
          <div className="min-w-0 space-y-4 xl:col-span-8">
            <Card className="p-4 sm:p-5">
              <SectionHeading
                title="Why this account, why now"
                subtitle="Plain-English summary of the score, trend, and dominant drivers."
                actions={
                  explanation ? (
                    <Badge tone="neutral">{explanation.top_reasons.length} drivers</Badge>
                  ) : null
                }
              />
              {explanationQuery.isError ? (
                <ErrorState
                  title="Explanation unavailable"
                  message={
                    explanationQuery.error instanceof Error
                      ? explanationQuery.error.message
                      : "Could not load the local explanation."
                  }
                  onRetry={() => explanationQuery.refetch()}
                />
              ) : explanationQuery.isLoading || !explanation ? (
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-4/5" />
                </div>
              ) : (
                <>
                  <ol className="space-y-2.5">
                    {explanation.summary_sentences.map((sentence, index) => (
                      <li key={index} className="flex gap-3 text-[13px] leading-relaxed text-ink-2">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-ink-2">
                          {index + 1}
                        </span>
                        <span>{sentence}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-3 text-[11px] leading-relaxed text-ink-3">{explanation.disclaimer}</p>
                </>
              )}
            </Card>

            <Card className="p-4 sm:p-5">
              <SectionHeading
                title="Risk trend across monthly snapshots"
                subtitle="Predicted churn probability at each observed month-end. Marker color shows the risk band at that snapshot."
                actions={<Badge tone="neutral">{snapshots.length} snapshots</Badge>}
              />
              {historyQuery.isError ? (
                <ErrorState
                  title="Account history unavailable"
                  message={
                    historyQuery.error instanceof Error
                      ? historyQuery.error.message
                      : "Could not load account history."
                  }
                  onRetry={() => historyQuery.refetch()}
                />
              ) : historyQuery.isLoading ? (
                <Skeleton className="h-[280px] w-full" />
              ) : snapshots.length === 0 ? (
                <EmptyState
                  title="No snapshot history"
                  message="This account has no monthly snapshots in the current dataset."
                />
              ) : (
                <RiskTrendChart snapshots={snapshots} threshold={threshold} />
              )}
            </Card>

            <Card className="p-4 sm:p-5">
              <SectionHeading
                title="Top risk drivers"
                subtitle="Model-agnostic baseline-replacement contribution: probability drop if one feature is replaced by its training baseline, holding other values fixed."
                actions={
                  <Button variant="ghost" size="sm" onClick={() => setTab("drivers")}>
                    View all drivers
                  </Button>
                }
              />
              {explanationQuery.isLoading ? (
                <Skeleton className="h-[260px] w-full" />
              ) : explanationQuery.isError || !explanation ? (
                <p className="text-xs text-ink-3">Driver contributions are unavailable right now.</p>
              ) : (
                <DriverBarsChart reasons={explanation.top_reasons} height={260} />
              )}
            </Card>
          </div>

          <div className="min-w-0 space-y-4 xl:col-span-4">
            <Card className="p-4 sm:p-5">
              <SectionHeading
                title="Risk history timeline"
                subtitle="Monthly snapshots, risk band, and change versus the prior snapshot."
              />
              {historyQuery.isLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 w-full" />
                  ))}
                </div>
              ) : snapshots.length === 0 ? (
                <p className="text-xs text-ink-3">No snapshots available.</p>
              ) : (
                <ol className="relative space-y-4 border-l border-line pl-4">
                  {[...snapshots].reverse().map((snapshot) => (
                    <li key={snapshot.snapshot_date} className="relative">
                      <span
                        className={cn(
                          "absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-surface",
                          snapshot.risk_band === "high"
                            ? "bg-risk-high"
                            : snapshot.risk_band === "medium"
                              ? "bg-risk-medium"
                              : "bg-risk-low",
                        )}
                        aria-hidden="true"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-ink">
                          {formatShortDate(snapshot.snapshot_date)}
                        </p>
                        <RiskPill band={snapshot.risk_band} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                        <span className="font-medium text-ink tabular">
                          {formatPercent(snapshot.churn_probability)}
                        </span>
                        {snapshot.risk_delta_30d !== null && snapshot.risk_delta_30d !== undefined ? (
                          <DeltaChip value={snapshot.risk_delta_30d} />
                        ) : (
                          <span className="text-ink-3">No prior delta</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card className="p-4 sm:p-5">
              <SectionHeading title="Account snapshot" level={3} />
              <dl className="space-y-2.5 text-xs">
                {[
                  ["Plan", titleCase(account.plan_code)],
                  ["Billing cycle", titleCase(account.billing_cycle)],
                  ["Company size", titleCase(account.company_size)],
                  ["Industry", titleCase(account.industry)],
                  ["Tenure", `${formatNumber(account.tenure_days)} days`],
                  [
                    "Renewal",
                    `${formatDate(account.renewal_date)} (in ${account.days_to_renewal} days)`,
                  ],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-3">
                    <dt className="text-ink-3">{label}</dt>
                    <dd className="text-right font-medium text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "drivers" ? (
        <div
          role="tabpanel"
          id={panelId("drivers")}
          aria-labelledby="account-tabs-tab-drivers"
          className="min-w-0 space-y-4"
        >
          {explanationQuery.isError ? (
            <ErrorState
              title="Drivers unavailable"
              message={
                explanationQuery.error instanceof Error
                  ? explanationQuery.error.message
                  : "Could not load driver contributions."
              }
              onRetry={() => explanationQuery.refetch()}
            />
          ) : explanationQuery.isLoading || !explanation ? (
            <Card className="p-5">
              <Skeleton className="h-[300px] w-full" />
            </Card>
          ) : (
            <DriversPanel explanation={explanation} />
          )}
        </div>
      ) : null}

      {tab === "signals" ? (
        <div
          role="tabpanel"
          id={panelId("signals")}
          aria-labelledby="account-tabs-tab-signals"
          className="min-w-0 space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <SectionHeading
              title="Engagement & billing signals"
              subtitle="Latest observed values and monthly company-usage trend. Active days use the left axis; logins use the right axis."
              actions={
                latestSnapshot ? (
                  <Badge tone="neutral">Latest: {formatShortDate(latestSnapshot.snapshot_date)}</Badge>
                ) : null
              }
            />
            {historyQuery.isError ? (
              <ErrorState
                title="Signals unavailable"
                message="Could not load account history for signals."
                onRetry={() => historyQuery.refetch()}
              />
            ) : historyQuery.isLoading ? (
              <Skeleton className="h-[320px] w-full" />
            ) : !latestSnapshot ? (
              <EmptyState
                title="No signals available"
                message="This account has no observed usage snapshots in the current dataset."
              />
            ) : (
              <>
                <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <StatTile
                    label="Active days (30d)"
                    value={formatNumber(latestSnapshot.active_days_30d)}
                    hint={`${formatNumber(latestSnapshot.active_users_30d)} active users · ${formatNumber(latestSnapshot.events_30d)} events`}
                  />
                  <StatTile
                    label="Logins (30 / 60 / 90d)"
                    value={`${formatNumber(latestSnapshot.logins_30d)} / ${formatNumber(latestSnapshot.logins_60d)} / ${formatNumber(latestSnapshot.logins_90d)}`}
                    hint="Company-level login events"
                  />
                  <StatTile
                    label="Support tickets (30d)"
                    value={formatNumber(latestSnapshot.support_tickets_30d)}
                    hint={`${formatNumber(latestSnapshot.high_priority_tickets_30d)} high priority · ${formatNumber(latestSnapshot.unresolved_tickets_at_snapshot)} unresolved at snapshot`}
                  />
                  <StatTile
                    label="Failed payments (90d)"
                    value={formatNumber(latestSnapshot.failed_payments_90d)}
                    hint={`${formatNumber(latestSnapshot.days_since_last_successful_payment)} days since last successful payment`}
                  />
                </div>
                <AccountSignalsChart snapshots={snapshots} />
                <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                  Latest snapshot {latestSnapshot.snapshot_date}. Signals are observed account
                  behavior from the synthetic InsightFlow dataset and describe association, not
                  causation.
                </p>
              </>
            )}
          </Card>
        </div>
      ) : null}

      {tab === "playbook" ? (
        <div
          role="tabpanel"
          id={panelId("playbook")}
          aria-labelledby="account-tabs-tab-playbook"
          className="min-w-0 space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <SectionHeading
              title="Suggested playbook"
              subtitle="Heuristic suggestions derived from account context and risk drivers. These are recommendations for human review, not executable CRM actions."
              actions={
                <Link to={askHref} className="av-btn av-btn-secondary av-btn-sm">
                  <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" /> Ask Averta
                </Link>
              }
            />
            {explanationQuery.isError ? (
              <ErrorState
                title="Playbook unavailable"
                message={
                  explanationQuery.error instanceof Error
                    ? explanationQuery.error.message
                    : "Could not load the playbook."
                }
                onRetry={() => explanationQuery.refetch()}
              />
            ) : explanationQuery.isLoading || !explanation ? (
              <div className="grid gap-3 lg:grid-cols-2">
                <Skeleton className="h-36 w-full" />
                <Skeleton className="h-36 w-full" />
              </div>
            ) : (
              <>
                <div className="grid gap-3 lg:grid-cols-2">
                  {explanation.playbook_suggestions.map((suggestion) => (
                    <article key={suggestion.title} className="av-card p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-ink">{suggestion.title}</h3>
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
                      <p className="mt-2 text-xs leading-relaxed text-ink-2">{suggestion.rationale}</p>
                      <p className="mt-3 text-xs leading-relaxed text-ink">
                        <span className="font-semibold">Suggested action: </span>
                        {suggestion.suggested_action}
                      </p>
                      <p className="mt-3 text-[11px] text-ink-3">
                        Category: {titleCase(suggestion.category)}
                      </p>
                    </article>
                  ))}
                </div>
                <InfoNote tone="warning" className="mt-4">
                  {explanation.playbook_disclaimer} Averta is read-only: it never contacts
                  customers, changes account state, or guarantees retention outcomes.
                </InfoNote>
              </>
            )}
          </Card>
        </div>
      ) : null}

      {tab === "context" ? (
        <div
          role="tabpanel"
          id={panelId("context")}
          aria-labelledby="account-tabs-tab-context"
          className="min-w-0 space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <SectionHeading
              title="Account & model context"
              subtitle="Attributes, thresholds, and model context behind this account's score."
            />
            <dl className="grid gap-x-8 gap-y-3 text-xs sm:grid-cols-2 xl:grid-cols-3">
              {[
                ["Plan", titleCase(account.plan_code)],
                ["Billing cycle", titleCase(account.billing_cycle)],
                ["Company size", titleCase(account.company_size)],
                ["Industry", titleCase(account.industry)],
                ["Country", account.country_code ?? "US"],
                ["Tenure days", formatNumber(account.tenure_days)],
                ["Days to renewal", `${formatNumber(account.days_to_renewal)} days`],
                ["Snapshot date", formatDate(account.snapshot_date)],
                ["Decision threshold", formatPercent(threshold)],
                [
                  "Risk bands",
                  `High ≥ ${formatPercent(account.risk_bands?.high?.min_probability_inclusive)} · Medium ≥ ${formatPercent(account.risk_bands?.medium?.min_probability_inclusive)} · Low < ${formatPercent(account.risk_bands?.low?.max_probability_exclusive)}`,
                ],
                [
                  "Priority score",
                  `${account.priority_score?.toFixed(1) ?? "-"} (heuristic: risk 60% · value 25% · urgency 15%)`,
                ],
              ]
                .filter(([label], index, array) => array.findIndex(([other]) => other === label) === index)
                .map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-3 rounded-lg border border-line-subtle bg-subtle/60 px-3 py-2.5">
                    <dt className="text-ink-3">{label}</dt>
                    <dd className="text-right font-medium text-ink">{value}</dd>
                  </div>
                ))}
            </dl>
            <InfoNote className="mt-4">
              Scores are model estimates from synthetic data. Risk bands come from
              validation-derived thresholds. Feature contributions and playbooks describe model
              associations and heuristics, not causal treatment effects.
            </InfoNote>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function DriversPanel({ explanation }: { explanation: ExplanationResponse }) {
  const [ascending, setAscending] = useState(false);
  const reasons = useMemo(() => {
    return [...explanation.top_reasons].sort((a, b) =>
      ascending ? a.contribution - b.contribution : b.contribution - a.contribution,
    );
  }, [ascending, explanation.top_reasons]);

  return (
    <>
      <Card className="p-4 sm:p-5">
        <SectionHeading
          title="Risk driver breakdown"
          subtitle="Model-agnostic baseline-replacement contribution: probability drop if one feature is replaced by its training baseline, holding other values fixed. Positive values push predicted risk up."
          actions={<Badge tone="neutral">{explanation.method}</Badge>}
        />
        <DriverBarsChart reasons={explanation.top_reasons} height={300} />
        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          Feature contributions describe model associations for this account, not causal effects.
          Changing a feature does not guarantee a change in churn risk.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-line-subtle px-4 py-3 sm:px-5">
          <SectionHeading
            title="Driver contribution table"
            subtitle="Sort by contribution to compare which signals move this account's predicted risk most."
            className="mb-0"
          />
        </div>
        <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto">
          <table className="av-table min-w-[640px]">
            <caption className="sr-only">
              Baseline-replacement driver contributions for Account #{explanation.account_id}
            </caption>
            <thead>
              <tr>
                <th scope="col">Feature</th>
                <th scope="col" className="text-right">Account value</th>
                <th scope="col" className="text-right">Training baseline</th>
                <th scope="col" className="text-right">If baseline</th>
                <th scope="col" className="text-right" aria-sort={ascending ? "ascending" : "descending"}>
                  <button
                    type="button"
                    onClick={() => setAscending((value) => !value)}
                    className="inline-flex items-center gap-1 text-inherit hover:text-ink"
                    aria-label={`Sort by contribution ${ascending ? "descending" : "ascending"}`}
                  >
                    Contribution
                    {ascending ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <ArrowUpDown className="sr-only" aria-hidden="true" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {reasons.map((reason: ExplanationReason) => (
                <tr key={reason.feature}>
                  <th scope="row" className="text-left font-medium">
                    {humanizeFeature(reason.feature)}
                  </th>
                  <td className="text-right tabular">{reason.value ?? "-"}</td>
                  <td className="text-right text-ink-2 tabular">{reason.baseline_value ?? "-"}</td>
                  <td className="text-right text-ink-2 tabular">
                    {formatPercent(reason.probability_if_baseline)}
                  </td>
                  <td className="text-right">
                    <DeltaChip value={reason.contribution} />
                    <span className="sr-only"> {formatSignedPoints(reason.contribution)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

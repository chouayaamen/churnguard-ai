import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  DollarSign,
  Gauge,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link, useParams } from "react-router-dom";

import { DriverBarsChart } from "../components/charts";
import {
  Badge,
  Card,
  DeltaChip,
  ErrorState,
  InfoNote,
  KpiCard,
  RiskPill,
  SectionHeading,
  Skeleton,
  StatTile,
} from "../components/ui";
import {
  apiGet,
  type AccountDetail as AccountDetailType,
  type AccountHistoryResponse,
  type ExplanationResponse,
  type PlaybookSuggestion,
} from "../lib/api";
import {
  BRAND,
  RISK_META,
  cn,
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  formatShortDate,
  titleCase,
} from "../lib/format";

const URGENCY_TONE: Record<string, "rose" | "amber" | "slate"> = {
  now: "rose",
  soon: "amber",
  monitor: "slate",
};

function PlaybookCard({ suggestion }: { suggestion: PlaybookSuggestion }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-ink-950">{suggestion.title}</p>
        <Badge tone={URGENCY_TONE[suggestion.urgency] ?? "slate"} className="capitalize">
          {suggestion.urgency}
        </Badge>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500">{suggestion.rationale}</p>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-800">
        <span className="font-semibold text-ink-900">Suggested action: </span>
        {suggestion.suggested_action}
      </p>
    </div>
  );
}

export default function AccountDetail() {
  const { accountId } = useParams();
  const numericId = Number(accountId);
  const validId = Number.isFinite(numericId) && numericId > 0;

  const detailQuery = useQuery({
    queryKey: ["account", numericId],
    queryFn: () => apiGet<AccountDetailType>(`/accounts/${numericId}`),
    enabled: validId,
  });
  const historyQuery = useQuery({
    queryKey: ["account-history", numericId],
    queryFn: () => apiGet<AccountHistoryResponse>(`/accounts/${numericId}/history`),
    enabled: validId,
  });
  const explanationQuery = useQuery({
    queryKey: ["account-explanation", numericId],
    queryFn: () => apiGet<ExplanationResponse>(`/accounts/${numericId}/explanation`, { top_n: 8 }),
    enabled: validId,
  });

  if (!validId) {
    return <ErrorState title="Invalid account" message="The account ID in the URL is not valid." />;
  }
  if (detailQuery.isLoading) {
    return (
      <div className="space-y-5">
        <Card className="p-5">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-3 h-4 w-80" />
        </Card>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-4 h-8 w-28" />
            </Card>
          ))}
        </div>
        <div className="grid gap-5 xl:grid-cols-12">
          <Card className="h-[360px] xl:col-span-8">
            <Skeleton className="h-full w-full" />
          </Card>
          <Card className="h-[360px] xl:col-span-4">
            <Skeleton className="h-full w-full" />
          </Card>
        </div>
      </div>
    );
  }
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="space-y-4">
        <Link
          to="/accounts"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-600 hover:text-brand-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to accounts
        </Link>
        <ErrorState
          title="Account unavailable"
          message={
            detailQuery.error instanceof Error ? detailQuery.error.message : "Unknown error loading account"
          }
          onRetry={() => detailQuery.refetch()}
        />
      </div>
    );
  }

  const account = detailQuery.data;
  const explanation = explanationQuery.data;
  const snapshots = historyQuery.data?.snapshots ?? [];
  const latestHistory = snapshots.length ? snapshots[snapshots.length - 1] : null;
  const thresholdPct = Number((account.decision_threshold * 100).toFixed(2));
  const trendData = snapshots.map((snapshot) => ({
    ...snapshot,
    label: formatShortDate(snapshot.snapshot_date),
    probability_pct: Number((snapshot.churn_probability * 100).toFixed(2)),
    active_days: snapshot.active_days_30d ?? 0,
    logins: snapshot.logins_30d ?? 0,
  }));
  const maxProbability = Math.max(
    10,
    Math.ceil(Math.max(...trendData.map((point) => point.probability_pct), 0) / 10) * 10 + 4,
  );
  const activityMax = Math.max(
    30,
    Math.ceil(Math.max(...trendData.map((point) => point.active_days), 0) / 10) * 10,
  );
  const loginsMax = Math.max(
    20,
    Math.ceil(Math.max(...trendData.map((point) => point.logins), 0) / 20) * 20,
  );
  const highBand = explanation?.risk_bands?.high?.min_probability_inclusive;
  const mediumBand = explanation?.risk_bands?.medium?.min_probability_inclusive;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/accounts"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-600 transition hover:text-brand-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to accounts
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Snapshot {account.snapshot_date}</Badge>
          <Badge tone="slate">Rank #{account.risk_rank ?? "—"} by churn probability</Badge>
        </div>
      </div>

      <Card className="relative overflow-hidden p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-semibold tracking-tight text-ink-950">
                Account #{account.account_id}
              </h2>
              <RiskPill band={account.risk_band} className="text-xs" />
            </div>
            <p className="mt-1.5 text-xs text-ink-500">
              {titleCase(account.plan_code)} plan · {titleCase(account.billing_cycle)} billing ·{" "}
              {titleCase(account.company_size)} · {titleCase(account.industry)}
              {account.country_code ? ` · ${account.country_code}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">
              <Sparkles className="h-3 w-3" /> Synthetic account
            </Badge>
            <Link
              to="/model"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-700 shadow-sm transition hover:bg-panel hover:text-brand-700"
            >
              How scores work
            </Link>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Churn probability (60d)"
          value={formatPercent(account.churn_probability)}
          icon={<ShieldAlert className="h-4 w-4" />}
          accent={account.risk_band === "high" ? "rose" : account.risk_band === "medium" ? "amber" : "emerald"}
          sub={`Threshold ${formatPercent(account.decision_threshold)}`}
          hint="Model-estimated probability of effective churn in the 60 days after the snapshot date."
        />
        <KpiCard
          label="Current MRR"
          value={formatCurrency(account.mrr)}
          icon={<DollarSign className="h-4 w-4" />}
          accent="slate"
          sub={`${titleCase(account.billing_cycle)} billing`}
        />
        <KpiCard
          label="Next renewal"
          value={formatDate(account.renewal_date)}
          icon={<CalendarClock className="h-4 w-4" />}
          accent={account.days_to_renewal <= 30 ? "amber" : "teal"}
          sub={`in ${account.days_to_renewal} days`}
        />
        <KpiCard
          label="Priority score"
          value={account.priority_score !== undefined ? account.priority_score.toFixed(1) : "—"}
          icon={<Gauge className="h-4 w-4" />}
          accent="teal"
          sub="heuristic: risk 60% · value 25% · urgency 15%"
          hint="Transparent ordering heuristic for the work queue; not a model output or causal estimate."
        />
        <KpiCard
          label="Risk change vs prior snapshot"
          value={
            account.risk_delta_30d === null || account.risk_delta_30d === undefined
              ? "—"
              : `${account.risk_delta_30d > 0 ? "+" : ""}${(account.risk_delta_30d * 100).toFixed(1)} pts`
          }
          icon={<Activity className="h-4 w-4" />}
          accent="slate"
          sub={
            account.risk_delta_30d === null || account.risk_delta_30d === undefined
              ? "no prior observed snapshot"
              : account.risk_delta_30d > 0
                ? "risk increased month over month"
                : "risk decreased month over month"
          }
          hint="Difference in predicted churn probability versus the previous monthly snapshot (within 35–45 days)."
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          <Card>
            <SectionHeading
              title="Risk Trend Across Monthly Snapshots"
              subtitle="Predicted churn probability at each observed month-end. Marker color shows the risk band at that snapshot."
              action={
                <Badge tone="neutral">
                  {snapshots.length} snapshot{snapshots.length === 1 ? "" : "s"}
                </Badge>
              }
            />
            {historyQuery.isError ? (
              <ErrorState
                title="Account history unavailable"
                message={
                  historyQuery.error instanceof Error ? historyQuery.error.message : "Unknown error"
                }
                onRetry={() => historyQuery.refetch()}
              />
            ) : historyQuery.isLoading ? (
              <Skeleton className="h-[260px] w-full" />
            ) : trendData.length === 0 ? (
              <p className="py-10 text-center text-xs text-ink-500">No history available for this account.</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={trendData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-chart-grid)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }} />
                  <YAxis
                    domain={[0, maxProbability]}
                    tickFormatter={(value) => `${value}%`}
                    width={44}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }}
                  />
                  <ReferenceLine
                    y={thresholdPct}
                    stroke="var(--color-chart-muted)"
                    strokeDasharray="5 4"
                    label={{ value: "Decision threshold", position: "insideTopRight", fontSize: 10, fill: "var(--color-chart-axis)" }}
                  />
                  <Tooltip
                    content={({ active, payload }: any) => {
                      if (!active || !payload || !payload.length) return null;
                      const point = payload[0].payload;
                      return (
                        <div className="rounded-xl border border-line bg-surface/95 px-3 py-2.5 text-xs shadow-pop">
                          <p className="mb-1.5 font-semibold text-ink-950">
                            {formatDate(point.snapshot_date)}
                          </p>
                          <div className="space-y-1">
                            {[
                              ["Churn probability", formatPercent(point.churn_probability)],
                              ["Risk band", RISK_META[point.risk_band as keyof typeof RISK_META]?.label ?? point.risk_band],
                              ["MRR", formatCurrency(point.mrr)],
                              ["Days to renewal", formatNumber(point.days_to_renewal)],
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
                  <Line
                    type="monotone"
                    dataKey="probability_pct"
                    name="Churn probability"
                    stroke={BRAND.teal}
                    strokeWidth={2.5}
                    dot={(props: any) => {
                      const band = (props.payload?.risk_band ?? "low") as keyof typeof RISK_META;
                      return (
                        <circle
                          key={`${props.index}-${props.payload?.snapshot_date}`}
                          cx={props.cx}
                          cy={props.cy}
                          r={4.5}
                          fill={RISK_META[band].chart}
                          stroke="var(--color-surface)"
                          strokeWidth={2}
                        />
                      );
                    }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </Card>

          <Card>
            <SectionHeading
              title="Engagement & Billing Signals"
              subtitle="Latest observed values and monthly company-usage trend. Active days use the left axis; logins use the right axis."
              action={
                latestHistory ? (
                  <Badge tone="neutral">Latest: {formatShortDate(latestHistory.snapshot_date)}</Badge>
                ) : undefined
              }
            />
            {trendData.length > 0 && (
              <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile
                  label="Active days (30d)"
                  value={formatNumber(latestHistory?.active_days_30d ?? 0)}
                  sub={`${formatNumber(latestHistory?.active_users_30d ?? 0)} active users · ${formatNumber(latestHistory?.events_30d ?? 0)} events`}
                  tone="teal"
                />
                <StatTile
                  label="Logins (30 / 60 / 90d)"
                  value={`${formatNumber(latestHistory?.logins_30d ?? 0)} / ${formatNumber(latestHistory?.logins_60d ?? 0)} / ${formatNumber(latestHistory?.logins_90d ?? 0)}`}
                  sub={`Feature adoption count: ${formatNumber(latestHistory?.feature_adoption_count ?? 0)} of 8`}
                />
                <StatTile
                  label="Support tickets (30d)"
                  value={formatNumber(latestHistory?.support_tickets_30d ?? 0)}
                  sub={`${formatNumber(latestHistory?.high_priority_tickets_30d ?? 0)} high priority · ${formatNumber(latestHistory?.unresolved_tickets_at_snapshot ?? 0)} unresolved at snapshot`}
                  tone={(latestHistory?.support_tickets_30d ?? 0) > 0 ? "amber" : "neutral"}
                />
                <StatTile
                  label="Failed payments (90d)"
                  value={formatNumber(latestHistory?.failed_payments_90d ?? 0)}
                  sub={
                    latestHistory?.days_since_last_successful_payment !== null &&
                    latestHistory?.days_since_last_successful_payment !== undefined
                      ? `${formatNumber(latestHistory.days_since_last_successful_payment)} days since last successful payment`
                      : "No successful payment on record"
                  }
                  tone={(latestHistory?.failed_payments_90d ?? 0) > 0 ? "rose" : "neutral"}
                />
              </div>
            )}
            {trendData.length > 0 && (
              <ResponsiveContainer width="100%" height={240}>
                <ComposedChart data={trendData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="activeDaysGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={BRAND.teal} stopOpacity={0.28} />
                      <stop offset="100%" stopColor={BRAND.teal} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-chart-grid)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }} />
                  <YAxis
                    yAxisId="days"
                    domain={[0, activityMax]}
                    width={34}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }}
                  />
                  <YAxis
                    yAxisId="logins"
                    orientation="right"
                    domain={[0, loginsMax]}
                    width={38}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 11, fill: "var(--color-chart-axis)" }}
                  />
                  <Tooltip
                    content={({ active, payload }: any) => {
                      if (!active || !payload || !payload.length) return null;
                      const point = payload[0].payload;
                      return (
                        <div className="rounded-xl border border-line bg-surface/95 px-3 py-2.5 text-xs shadow-pop">
                          <p className="mb-1.5 font-semibold text-ink-950">
                            {formatShortDate(point.snapshot_date)}
                          </p>
                          <div className="space-y-1">
                            {[
                              ["Active days (30d)", formatNumber(point.active_days_30d)],
                              ["Logins (30d)", formatNumber(point.logins_30d)],
                              ["Support tickets (30d)", formatNumber(point.support_tickets_30d)],
                              ["Failed payments (90d)", formatNumber(point.failed_payments_90d)],
                              [
                                "Days since successful payment",
                                point.days_since_last_successful_payment === null ||
                                point.days_since_last_successful_payment === undefined
                                  ? "—"
                                  : formatNumber(point.days_since_last_successful_payment),
                              ],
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
                  <Legend wrapperStyle={{ fontSize: 11 }} formatter={(value) => <span className="text-ink-500">{value}</span>} />
                  <Area
                    yAxisId="days"
                    type="monotone"
                    dataKey="active_days"
                    name="Active days (left)"
                    stroke={BRAND.teal}
                    strokeWidth={2}
                    fill="url(#activeDaysGrad)"
                  />
                  <Line
                    yAxisId="logins"
                    type="monotone"
                    dataKey="logins"
                    name="Logins (right)"
                    stroke={BRAND.ink}
                    strokeWidth={2}
                    dot={{ r: 3, fill: BRAND.ink }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </Card>

          <Card>
            <SectionHeading
              title="Risk Driver Breakdown"
              subtitle="Model-agnostic baseline-replacement contribution: probability drop if one feature is replaced by its training baseline, holding other values fixed."
              action={<Badge tone="neutral">Probability points</Badge>}
            />
            {explanationQuery.isError ? (
              <ErrorState
                title="Explanation unavailable"
                message={
                  explanationQuery.error instanceof Error
                    ? explanationQuery.error.message
                    : "Unknown error"
                }
                onRetry={() => explanationQuery.refetch()}
              />
            ) : !explanation ? (
              <Skeleton className="h-[280px] w-full" />
            ) : (
              <>
                <DriverBarsChart reasons={explanation.top_reasons} mode="contribution" />
                <div className="scroll-thin mt-3 overflow-x-auto rounded-xl border border-line">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Feature</th>
                        <th className="px-3 py-2 font-semibold">Account value</th>
                        <th className="px-3 py-2 font-semibold">Training baseline</th>
                        <th className="px-3 py-2 text-right font-semibold">If baseline</th>
                        <th className="px-3 py-2 text-right font-semibold">Contribution</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {explanation.top_reasons.slice(0, 6).map((reason) => (
                        <tr key={reason.feature}>
                          <td className="px-3 py-2 font-medium text-ink-900">
                            {titleCase(reason.feature.replace(/_/g, " "))}
                          </td>
                          <td className="px-3 py-2 tabular text-ink-700">{String(reason.value ?? "—")}</td>
                          <td className="px-3 py-2 tabular text-ink-500">{String(reason.baseline_value ?? "—")}</td>
                          <td className="px-3 py-2 text-right tabular text-ink-700">
                            {formatPercent(reason.probability_if_baseline)}
                          </td>
                          <td
                            className={cn(
                              "px-3 py-2 text-right font-semibold tabular",
                              reason.contribution >= 0 ? "text-rose-700" : "text-brand-700",
                            )}
                          >
                            {reason.contribution >= 0 ? "+" : ""}
                            {(reason.contribution * 100).toFixed(1)} pts
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-ink-500">{explanation.disclaimer}</p>
              </>
            )}
          </Card>
        </div>

        <div className="space-y-5 xl:col-span-4">
          <Card>
            <SectionHeading title="Why This Account, Why Now" subtitle="Plain-English summary of the score, trend, and dominant drivers." />
            {explanationQuery.isError ? (
              <Skeleton className="h-24 w-full" />
            ) : !explanation ? (
              <Skeleton className="h-28 w-full" />
            ) : (
              <ul className="space-y-3">
                {explanation.summary_sentences.map((sentence, index) => (
                  <li key={index} className="flex items-start gap-2.5 text-xs leading-relaxed text-ink-700">
                    <span
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                        index === 0 ? "bg-rose-50 text-rose-700" : "bg-brand-50 text-brand-700",
                      )}
                    >
                      {index + 1}
                    </span>
                    <span>{sentence}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <SectionHeading
              title="Suggested Playbook"
              subtitle="Heuristic suggestions derived from account context and risk drivers."
              action={<Badge tone="violet">Heuristic</Badge>}
            />
            {explanationQuery.isError ? (
              <Skeleton className="h-32 w-full" />
            ) : !explanation ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <div className="space-y-3">
                {explanation.playbook_suggestions.map((suggestion) => (
                  <PlaybookCard key={suggestion.title} suggestion={suggestion} />
                ))}
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{explanation.playbook_disclaimer}</span>
                </div>
              </div>
            )}
          </Card>

          <Card>
            <SectionHeading title="Account & Model Context" />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              {[
                ["Plan", titleCase(account.plan_code)],
                ["Billing cycle", titleCase(account.billing_cycle)],
                ["Company size", titleCase(account.company_size)],
                ["Industry", titleCase(account.industry)],
                ["Tenure", `${formatNumber(account.tenure_days)} days`],
                ["Snapshot date", formatDate(account.snapshot_date)],
                ["Decision threshold", formatPercent(account.decision_threshold)],
                [
                  "Risk bands",
                  highBand !== undefined && mediumBand !== undefined
                    ? `High ≥ ${formatPercent(highBand)} · Med ≥ ${formatPercent(mediumBand)}`
                    : "—",
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[10px] font-semibold uppercase tracking-[0.07em] text-ink-500">
                    {label}
                  </dt>
                  <dd className="mt-0.5 font-medium text-ink-900">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4">
              <InfoNote>
                Scores are model estimates from synthetic data. Risk bands come from validation-derived
                thresholds. Feature contributions and playbooks are not causal treatment effects.
              </InfoNote>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

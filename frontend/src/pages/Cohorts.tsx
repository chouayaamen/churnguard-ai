import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Grid3x3, Percent, Users } from "lucide-react";
import { Link } from "react-router-dom";

import { CohortHeatmap } from "../components/CohortHeatmap";
import {
  Badge,
  Card,
  ErrorState,
  InfoNote,
  KpiCard,
  SectionHeading,
  Skeleton,
  StatTile,
} from "../components/ui";
import { apiGet, type CohortsResponse } from "../lib/api";
import { formatNumber, formatPercent } from "../lib/format";

export default function Cohorts() {
  const cohortsQuery = useQuery({
    queryKey: ["cohorts", 12],
    queryFn: () => apiGet<CohortsResponse>("/analytics/cohorts", { max_months: 12 }),
  });

  if (cohortsQuery.isError) {
    return (
      <ErrorState
        title="Cohort retention data unavailable"
        message={
          cohortsQuery.error instanceof Error ? cohortsQuery.error.message : "Unknown error"
        }
        onRetry={() => cohortsQuery.refetch()}
      />
    );
  }
  if (!cohortsQuery.data) {
    return (
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="p-5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-4 h-8 w-28" />
            </Card>
          ))}
        </div>
        <Card className="h-[420px]">
          <Skeleton className="h-full w-full" />
        </Card>
      </div>
    );
  }

  const data = cohortsQuery.data;
  const cohorts = data.cohorts;
  const totalAccounts = cohorts.reduce((sum, cohort) => sum + cohort.accounts, 0);
  const totalObserved = cohorts.reduce(
    (sum, cohort) => sum + cohort.observed_positive + cohort.observed_negative,
    0,
  );
  const totalPositive = cohorts.reduce((sum, cohort) => sum + cohort.observed_positive, 0);
  const overallObserved = totalObserved > 0 ? totalPositive / totalObserved : null;

  const peakCell = cohorts
    .flatMap((cohort) =>
      cohort.cells.map((cell) => ({ cohort: cohort.cohort, ...cell })),
    )
    .filter((cell) => cell.churn_rate !== null)
    .sort((a, b) => (b.churn_rate ?? 0) - (a.churn_rate ?? 0))[0];

  const latestCohort = cohorts[cohorts.length - 1];
  const newestObservedMonth = latestCohort?.cells.find((cell) => cell.churn_rate !== null);

  return (
    <div className="space-y-5">
      <Card className="relative overflow-hidden p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Grid3x3 className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-500">
                  Retention analytics
                </p>
                <h2 className="text-xl font-semibold tracking-tight text-ink-950">
                  Cohort churn heatmap
                </h2>
              </div>
            </div>
            <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-500">
              {data.metric} Each row groups accounts by the quarter of their first observed monthly
              snapshot; columns show months since that first snapshot. Read down a column to compare
              cohorts at the same age, and across a row to see how churn changes as a cohort ages.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">Synthetic data</Badge>
            <Badge tone="neutral">{cohorts.length} cohorts</Badge>
            <Badge tone="slate">12-month view</Badge>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Cohorts tracked"
          value={formatNumber(cohorts.length)}
          icon={<Grid3x3 className="h-4 w-4" />}
          accent="teal"
          sub={cohorts.length ? `${cohorts[0].cohort} → ${cohorts[cohorts.length - 1].cohort}` : undefined}
          hint="Quarterly groups defined by each account's first observed monthly snapshot in the scored history."
        />
        <KpiCard
          label="Accounts in cohorts"
          value={formatNumber(totalAccounts)}
          icon={<Users className="h-4 w-4" />}
          accent="slate"
          sub="latest observed snapshot per account"
          hint="Number of accounts present in the saved scored history, grouped once by their first observed snapshot."
        />
        <KpiCard
          label="Observed 60-day churn"
          value={formatPercent(overallObserved)}
          icon={<Percent className="h-4 w-4" />}
          accent="rose"
          sub={`${formatNumber(totalPositive)} churners across ${formatNumber(totalObserved)} labeled snapshots`}
          hint="Observed positive labels divided by observed positive + negative labels across all cohorts. Censored snapshots are excluded."
        />
        <KpiCard
          label="Peak observed cell"
          value={peakCell ? formatPercent(peakCell.churn_rate) : "—"}
          icon={<CalendarRange className="h-4 w-4" />}
          accent="amber"
          sub={peakCell ? `${peakCell.cohort} · M${peakCell.month_index} · ${formatNumber(peakCell.observed_rows)} snapshots` : undefined}
          hint="Highest observed 60-day churn rate among cells meeting the minimum sample size."
        />
      </div>

      <Card>
        <SectionHeading
          title="Observed 60-Day Churn by Cohort and Month Since First Snapshot"
          subtitle={`${data.cohort_definition} Cells with fewer than ${data.min_cell_rows} observed accounts are suppressed; blank cells are censored or not yet observable.`}
          action={<Badge tone="rose">Observed labels only</Badge>}
        />
        <CohortHeatmap cohorts={cohorts} maxMonthIndex={data.max_month_index} />
        <div className="mt-4">
          <InfoNote>{data.note}</InfoNote>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <SectionHeading
            title="Cohort Summary"
            subtitle="Observed churn counts and rates per first-observed quarter."
          />
          <div className="scroll-thin overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="bg-panel text-[10px] uppercase tracking-[0.06em] text-ink-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Cohort</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Accounts</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Labeled snapshots</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Churners</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Observed churn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {cohorts.map((cohort) => (
                  <tr key={cohort.cohort} className="bg-surface hover:bg-panel/70">
                    <td className="px-3 py-2.5 font-medium text-ink-900">{cohort.cohort}</td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">
                      {formatNumber(cohort.accounts)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">
                      {formatNumber(cohort.observed_positive + cohort.observed_negative)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular text-ink-700">
                      {formatNumber(cohort.observed_positive)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular text-ink-950">
                      {formatPercent(cohort.observed_churn_rate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-5 lg:col-span-5">
          <Card>
            <SectionHeading
              title="Latest Cohort Snapshot"
              subtitle="The newest cohort has the least follow-up time, so many of its later cells are still censored."
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <StatTile
                label="Latest cohort"
                value={latestCohort?.cohort ?? "—"}
                sub={`${formatNumber(latestCohort?.accounts ?? 0)} accounts`}
                tone="teal"
              />
              <StatTile
                label="First observable month"
                value={
                  newestObservedMonth ? `M${newestObservedMonth.month_index}` : "—"
                }
                sub={
                  newestObservedMonth
                    ? `${formatPercent(newestObservedMonth.churn_rate)} observed churn`
                    : "No label reached the sample threshold"
                }
              />
            </div>
          </Card>
          <Card>
            <SectionHeading
              title="Use It With the Account Worklist"
              subtitle="Cohort rates describe the synthetic portfolio overall. For account-level triage, use the ranked account explorer."
            />
            <div className="flex flex-wrap gap-2">
              <Link
                to="/accounts?risk_band=high&sort=priority_desc"
                className="inline-flex items-center gap-1.5 rounded-xl bg-ink-950 px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-ink-900 dark:bg-brand-500 dark:text-slate-950 dark:hover:bg-brand-600"
              >
                Open high-risk accounts
              </Link>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-700 shadow-sm transition hover:text-brand-700"
              >
                Back to Revenue Command Center
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

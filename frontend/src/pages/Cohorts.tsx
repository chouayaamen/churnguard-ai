import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  CohortHeatmap,
  type SelectedCohortCell,
} from "../components/CohortHeatmap";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  InfoNote,
  KpiCard,
  SectionHeading,
  SelectField,
  Skeleton,
  StatTile,
} from "../components/ui";
import { apiGet, type CohortRow, type CohortsResponse } from "../lib/api";
import { formatNumber, formatPercent } from "../lib/format";
import { usePageMeta } from "../lib/usePageMeta";

const MONTH_OPTIONS = [3, 6, 9, 12, 18, 24].map((value) => ({
  value: String(value),
  label: `${value} months`,
}));

function overallStats(rows: CohortRow[]): {
  positives: number;
  labeled: number;
  rate: number | null;
} {
  const positives = rows.reduce((total, row) => total + row.observed_positive, 0);
  const negatives = rows.reduce((total, row) => total + row.observed_negative, 0);
  const labeled = positives + negatives;
  return { positives, labeled, rate: labeled > 0 ? positives / labeled : null };
}

export default function Cohorts() {
  usePageMeta(
    "Retention & Cohorts - Averta",
    "Observed 60-day churn by first-observed cohort quarter and months since first snapshot.",
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const monthsRaw = Number(searchParams.get("months"));
  const months =
    Number.isFinite(monthsRaw) && [3, 6, 9, 12, 18, 24].includes(monthsRaw) ? monthsRaw : 12;
  const [selectedCell, setSelectedCell] = useState<SelectedCohortCell | null>(null);

  const cohortsQuery = useQuery({
    queryKey: ["cohorts", months],
    queryFn: () => apiGet<CohortsResponse>("/analytics/cohorts", { max_months: months }),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });

  const data = cohortsQuery.data;
  const rows = data?.cohorts ?? [];
  const stats = useMemo(() => overallStats(rows), [rows]);
  const accountsInCohorts = rows.reduce((total, row) => total + row.accounts, 0);
  const peak = useMemo(() => {
    type Peak = { rate: number; cohort: string; monthIndex: number; observedRows: number };
    let best: Peak | null = null;
    const minRows = data?.min_cell_rows ?? 0;
    for (const row of rows) {
      for (const cell of row.cells) {
        if (cell.churn_rate !== null && cell.observed_rows >= minRows) {
          if (best === null || cell.churn_rate > best.rate) {
            best = {
              rate: cell.churn_rate,
              cohort: row.cohort,
              monthIndex: cell.month_index,
              observedRows: cell.observed_rows,
            };
          }
        }
      }
    }
    return best;
  }, [data?.min_cell_rows, rows]);

  const latestCohort = rows.length ? rows[rows.length - 1] : null;

  const setMonths = (value: number) => {
    const next = new URLSearchParams(searchParams);
    if (value === 12) next.delete("months");
    else next.set("months", String(value));
    setSelectedCell(null);
    setSearchParams(next, { replace: false });
  };

  return (
    <div className="min-w-0">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em] text-ink">
            Retention &amp; Cohorts
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">
            Observed 60-day churn by first-observed cohort quarter and months since first snapshot.
            Censored and partially observed cells stay blank, and small cells are suppressed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            label="Month range"
            value={String(months)}
            onChange={(value) => setMonths(Number(value))}
            options={MONTH_OPTIONS}
            className="w-[136px]"
          />
          <Link to="/app/accounts?risk_band=high&sort=priority_desc" className="av-btn av-btn-primary av-btn-sm">
            Open high-risk accounts <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {cohortsQuery.isError ? (
        <ErrorState
          title="Cohort analysis unavailable"
          message={
            cohortsQuery.error instanceof Error
              ? cohortsQuery.error.message
              : "Could not load cohort analysis."
          }
          onRetry={() => cohortsQuery.refetch()}
        />
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Cohorts tracked"
              loading={cohortsQuery.isLoading && !data}
              value={formatNumber(rows.length)}
              sub={rows.length ? `${rows[0].cohort} → ${rows[rows.length - 1].cohort}` : "No cohorts"}
            />
            <KpiCard
              label="Accounts in cohorts"
              loading={cohortsQuery.isLoading && !data}
              value={formatNumber(accountsInCohorts)}
              sub="Latest observed snapshot per account"
            />
            <KpiCard
              label="Observed 60-day churn"
              loading={cohortsQuery.isLoading && !data}
              value={formatPercent(stats.rate)}
              sub={`${formatNumber(stats.positives)} churners across ${formatNumber(stats.labeled)} labeled snapshots`}
            />
            <KpiCard
              label="Peak observed cell"
              loading={cohortsQuery.isLoading && !data}
              value={peak ? formatPercent(peak.rate) : "-"}
              sub={
                peak
                  ? `${peak.cohort} · M${peak.monthIndex} · ${formatNumber(peak.observedRows)} snapshots`
                  : "No observable cells"
              }
            />
          </div>

          <Card className="mb-4 min-w-0 p-4 sm:p-5">
            <SectionHeading
              eyebrow="Observed retention"
              title="Cohort churn heatmap"
              subtitle={
                data?.metric ??
                "Observed 60-day churn rate among positive/negative labeled snapshots in fully observed months."
              }
              actions={
                <>
                  <Badge tone="neutral">{rows.length} cohorts</Badge>
                  <Badge tone="neutral">{months}-month view</Badge>
                </>
              }
            />
            {cohortsQuery.isLoading && !data ? (
              <Skeleton className="h-[360px] w-full" />
            ) : rows.length === 0 ? (
              <EmptyState
                title="No cohorts available"
                message="No cohort cells could be computed for this month range."
              />
            ) : (
              <>
                <CohortHeatmap
                  cohorts={rows}
                  maxMonthIndex={data?.max_month_index ?? months - 1}
                  selected={selectedCell}
                  onSelect={setSelectedCell}
                />
                <div
                  className="mt-3 rounded-lg border border-line-subtle bg-subtle px-3 py-2 text-xs leading-relaxed text-ink-2"
                  aria-live="polite"
                >
                  {selectedCell ? (
                    <>
                      <span className="font-semibold text-ink">
                        {selectedCell.cohort} · M{selectedCell.monthIndex}:
                      </span>{" "}
                      {selectedCell.cell.churn_rate !== null
                        ? `${formatPercent(selectedCell.cell.churn_rate)} observed 60-day churn across ${formatNumber(selectedCell.cell.observed_rows)} labeled snapshots (${formatNumber(selectedCell.cell.positives)} churners).`
                        : selectedCell.cell.observed_rows > 0
                          ? `Suppressed because ${formatNumber(selectedCell.cell.observed_rows)} observed labeled snapshots is below the minimum sample size of ${formatNumber(data?.min_cell_rows ?? 25)}.`
                          : "No observed labeled snapshots (censored or not yet observable)."}
                    </>
                  ) : (
                    "Select a heatmap cell to inspect its rate, sample size, and churner count."
                  )}
                </div>
              </>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-ink-3">
              <span>{data?.cohort_definition}</span>
              <span>{data?.note}</span>
            </div>
          </Card>

          <div className="grid min-w-0 gap-4 xl:grid-cols-12">
            <Card className="min-w-0 p-4 sm:p-5 xl:col-span-7">
              <SectionHeading
                eyebrow="Summary"
                title="Cohort summary"
                subtitle="Observed churn counts and rates per cohort quarter."
              />
              {cohortsQuery.isLoading && !data ? (
                <Skeleton className="h-[300px] w-full" />
              ) : (
                <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
                  <table className="av-table min-w-[520px]">
                    <caption className="sr-only">Cohort summary table</caption>
                    <thead>
                      <tr>
                        <th scope="col">Cohort</th>
                        <th scope="col" className="text-right">Accounts</th>
                        <th scope="col" className="text-right">Labeled snapshots</th>
                        <th scope="col" className="text-right">Churners</th>
                        <th scope="col" className="text-right">Observed churn</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => {
                        const labeled = row.observed_positive + row.observed_negative;
                        return (
                          <tr key={row.cohort}>
                            <th scope="row" className="text-left font-medium">{row.cohort}</th>
                            <td className="text-right tabular">{formatNumber(row.accounts)}</td>
                            <td className="text-right tabular">{formatNumber(labeled)}</td>
                            <td className="text-right tabular">{formatNumber(row.observed_positive)}</td>
                            <td className="text-right font-medium tabular">
                              {formatPercent(row.observed_churn_rate)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-ink-3">
                {data?.metric}
              </p>
            </Card>

            <div className="min-w-0 space-y-4 xl:col-span-5">
              <Card className="min-w-0 p-4 sm:p-5">
                <SectionHeading
                  eyebrow="Newest group"
                  title="Latest cohort snapshot"
                  subtitle="The newest cohort has the least follow-up time, so later month cells remain blank until fully observed."
                />
                {latestCohort ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <StatTile
                        label="Latest cohort"
                        value={latestCohort.cohort}
                        hint={`${formatNumber(latestCohort.accounts)} accounts`}
                      />
                      <StatTile
                        label="Observed churn so far"
                        value={formatPercent(latestCohort.observed_churn_rate)}
                        hint={`${formatNumber(latestCohort.observed_positive)} churners across ${formatNumber(latestCohort.observed_positive + latestCohort.observed_negative)} labeled snapshots`}
                      />
                      <StatTile
                        label="First month cell"
                        value={
                          latestCohort.cells[0]?.churn_rate !== null &&
                          latestCohort.cells[0]?.churn_rate !== undefined
                            ? formatPercent(latestCohort.cells[0].churn_rate)
                            : "-"
                        }
                        hint={
                          latestCohort.cells[0]
                            ? `M0 · ${formatNumber(latestCohort.cells[0].observed_rows)} observed snapshots`
                            : "No observed M0 cell"
                        }
                      />
                      <StatTile
                        label="Cohorts in view"
                        value={formatNumber(rows.length)}
                        hint={`${rows[0]?.cohort ?? "-"} to ${latestCohort.cohort}`}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-ink-3">No cohort data available.</p>
                )}
              </Card>

              <Card className="min-w-0 p-4 sm:p-5">
                <SectionHeading
                  eyebrow="Worklist"
                  title="Use it with the Accounts worklist"
                  subtitle="Turn portfolio-level exposure into an account-level review queue."
                />
                <p className="text-xs leading-relaxed text-ink-2">
                  Open high-risk accounts ranked by the transparent priority heuristic, then use
                  Account 360 to see the drivers and suggested retention playbook for each account.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to="/app/accounts?risk_band=high&sort=priority_desc" className="av-btn av-btn-primary av-btn-sm">
                    Open high-risk accounts
                  </Link>
                  <Link to="/app/accounts?risk_band=high&plan=starter&sort=probability_desc" className="av-btn av-btn-secondary av-btn-sm">
                    Starter watchlist
                  </Link>
                </div>
              </Card>

              <InfoNote>
                Cohorts approximate acquisition quarter from each account&apos;s first observed
                monthly snapshot, not contractual signing date. Observed churn excludes censored
                snapshots and partially observed months.
              </InfoNote>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

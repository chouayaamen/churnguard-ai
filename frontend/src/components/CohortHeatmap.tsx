import type { CSSProperties } from "react";

import type { CohortCell, CohortRow } from "../lib/api";
import { formatNumber, formatPercent } from "../lib/format";

export interface SelectedCohortCell {
  cohort: string;
  monthIndex: number;
  cell: CohortCell;
}

interface CellPresentation {
  label: string;
  description: string;
  style: CSSProperties;
  className: string;
  interactive: boolean;
  hasObservation: boolean;
}

type HeatLevel = 1 | 2 | 3 | 4 | 5;

function heatLevel(rate: number, scaleMax: number): HeatLevel {
  const ratio = scaleMax > 0 ? rate / scaleMax : 0;
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.4) return 2;
  if (ratio <= 0.62) return 3;
  if (ratio <= 0.82) return 4;
  return 5;
}

function describeCell(cohort: string, cell: CohortCell): string {
  const month = `Month ${cell.month_index}`;
  if (cell.churn_rate !== null) {
    return `${cohort}, ${month}: ${formatPercent(cell.churn_rate)} observed 60-day churn across ${formatNumber(cell.observed_rows)} labeled snapshots (${formatNumber(cell.positives)} churners).`;
  }
  if (cell.observed_rows > 0) {
    return `${cohort}, ${month}: suppressed because ${formatNumber(cell.observed_rows)} observed labeled snapshots is below the minimum cell size.`;
  }
  return `${cohort}, ${month}: no observed labeled snapshots (censored or not yet observable).`;
}

function cellPresentation(cohort: string, cell: CohortCell, scaleMax: number): CellPresentation {
  const description = describeCell(cohort, cell);
  if (cell.churn_rate !== null) {
    const level = heatLevel(cell.churn_rate, scaleMax);
    return {
      label: formatPercent(cell.churn_rate),
      description,
      style: {
        backgroundColor: `var(--av-heat-bg-${level})`,
        color: level >= 4 ? "var(--av-heat-fg-high)" : "var(--av-heat-fg-low)",
      },
      className: "font-semibold",
      interactive: true,
      hasObservation: true,
    };
  }
  if (cell.observed_rows > 0) {
    return {
      label: "*",
      description,
      style: {},
      className: "bg-subtle text-ink-3",
      interactive: true,
      hasObservation: false,
    };
  }
  return {
    label: "-",
    description,
    style: {},
    className: "bg-subtle/60 text-ink-3",
    interactive: false,
    hasObservation: false,
  };
}

export function CohortHeatmap({
  cohorts,
  maxMonthIndex,
  selected,
  onSelect,
}: {
  cohorts: CohortRow[];
  maxMonthIndex: number;
  selected?: SelectedCohortCell | null;
  onSelect?: (cell: SelectedCohortCell) => void;
}) {
  const rates = cohorts
    .flatMap((row) => row.cells.map((cell) => cell.churn_rate))
    .filter((value): value is number => value !== null);
  const scaleMax = Math.max(rates.length ? Math.max(...rates) : 0, 0.02);
  const monthIndexes = Array.from({ length: maxMonthIndex + 1 }, (_, index) => index);

  return (
    <div className="min-w-0">
      <div tabIndex={0} className="scroll-thin max-w-full overflow-x-auto rounded-lg border border-line-subtle">
        <table className="w-full min-w-[880px] border-separate border-spacing-1 text-xs">
          <caption className="sr-only">
            Observed 60-day churn rate heatmap by cohort quarter and months since first observed
            snapshot. Cells show rates, * for suppressed low-sample cells, or - for censored and
            not-yet-observed cells. Select a cell button for details.
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 rounded-md bg-surface px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3"
              >
                Cohort
              </th>
              <th
                scope="col"
                className="px-2 py-2 text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3"
              >
                Accounts
              </th>
              {monthIndexes.map((monthIndex) => (
                <th
                  key={monthIndex}
                  scope="col"
                  title={`Month index ${monthIndex} since the cohort's first observed snapshot`}
                  className="min-w-[62px] px-1.5 py-2 text-center text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-3"
                >
                  M{monthIndex}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map((row) => {
              const byMonth = new Map(row.cells.map((cell) => [cell.month_index, cell]));
              return (
                <tr key={row.cohort}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 whitespace-nowrap rounded-md bg-surface px-3 py-1.5 text-left text-xs font-semibold text-ink"
                  >
                    {row.cohort}
                  </th>
                  <td className="rounded-md bg-subtle px-2.5 py-1.5 text-right text-xs text-ink-2 tabular">
                    {formatNumber(row.accounts)}
                  </td>
                  {monthIndexes.map((monthIndex) => {
                    const cell =
                      byMonth.get(monthIndex) ??
                      ({ month_index: monthIndex, observed_rows: 0, positives: 0, churn_rate: null } as CohortCell);
                    const presentation = cellPresentation(row.cohort, cell, scaleMax);
                    const isSelected =
                      selected?.cohort === row.cohort && selected?.monthIndex === monthIndex;
                    return (
                      <td key={monthIndex} className="p-0 text-center">
                        {presentation.interactive ? (
                          <button
                            type="button"
                            title={presentation.description}
                            aria-label={presentation.description}
                            aria-pressed={isSelected}
                            onClick={() =>
                              onSelect?.({ cohort: row.cohort, monthIndex, cell })
                            }
                            style={presentation.style}
                            className={`flex h-9 w-full min-w-[58px] items-center justify-center rounded-md px-1.5 text-xs leading-none tabular transition-shadow hover:ring-2 hover:ring-brand/50 ${presentation.className} ${
                              isSelected ? "ring-2 ring-brand ring-offset-1 ring-offset-surface" : ""
                            }`}
                          >
                            {presentation.label}
                          </button>
                        ) : (
                          <span
                            title={presentation.description}
                            aria-label={presentation.description}
                            role="img"
                            style={presentation.style}
                            className={`flex h-9 w-full min-w-[58px] items-center justify-center rounded-md px-1.5 text-xs leading-none tabular ${presentation.className}`}
                          >
                            {presentation.label}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-3">
        <span className="flex flex-wrap items-center gap-2">
          <span>Lower churn</span>
          <span className="flex items-center gap-0.5" aria-hidden="true">
            {([1, 2, 3, 4, 5] as HeatLevel[]).map((level) => (
              <span
                key={level}
                className="h-3 w-6 rounded-sm border border-line-subtle"
                style={{ backgroundColor: `var(--av-heat-bg-${level})` }}
              />
            ))}
          </span>
          <span>Higher churn (scaled to peak cell {formatPercent(scaleMax)})</span>
        </span>
        <span className="flex flex-wrap items-center gap-3">
          <span>
            <span className="mr-1 font-semibold text-ink-3">*</span> suppressed: fewer observed
            accounts than the minimum cell size
          </span>
          <span>
            <span className="mr-1 font-semibold text-ink-3">-</span> censored / not yet observed
          </span>
        </span>
      </div>
    </div>
  );
}

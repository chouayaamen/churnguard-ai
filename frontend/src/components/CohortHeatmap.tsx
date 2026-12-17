import type { CSSProperties } from "react";

import type { CohortCell, CohortRow } from "../lib/api";
import { formatNumber, formatPercent } from "../lib/format";

function cellPresentation(
  cell: CohortCell,
  scaleMax: number,
): { label: string; title: string; style: CSSProperties; className: string } {
  const monthLabel = `M${cell.month_index}`;
  if (cell.churn_rate !== null) {
    const intensity = Math.min(1, 0.1 + 0.8 * (cell.churn_rate / scaleMax));
    return {
      label: `${(cell.churn_rate * 100).toFixed(1)}%`,
      title: `${monthLabel} · ${formatPercent(cell.churn_rate)} observed 60-day churn across ${formatNumber(cell.observed_rows)} labeled snapshots (${formatNumber(cell.positives)} churners)`,
      style: {
        backgroundColor: `rgba(190, 18, 60, ${intensity.toFixed(2)})`,
        color: intensity > 0.5 ? "var(--color-heat-text-strong)" : "var(--color-heat-text)",
      },
      className: "font-semibold",
    };
  }
  if (cell.observed_rows > 0) {
    return {
      label: "·",
      title: `${monthLabel} · ${formatNumber(cell.observed_rows)} observed labeled snapshots — suppressed because the cell is below the minimum sample size`,
      style: {},
      className: "bg-panel text-ink-300",
    };
  }
  return {
    label: "–",
    title: `${monthLabel} · no observed labeled snapshots (censored or not yet observed)`,
    style: {},
    className: "bg-panel/60 text-ink-300",
  };
}

export function CohortHeatmap({
  cohorts,
  maxMonthIndex,
}: {
  cohorts: CohortRow[];
  maxMonthIndex: number;
}) {
  const rates = cohorts
    .flatMap((row) => row.cells.map((cell) => cell.churn_rate))
    .filter((value): value is number => value !== null);
  const scaleMax = Math.max(rates.length ? Math.max(...rates) : 0, 0.02);
  const monthIndexes = Array.from({ length: maxMonthIndex + 1 }, (_, index) => index);

  return (
    <div>
      <div className="scroll-thin overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[940px] border-separate border-spacing-1 text-xs">
          <caption className="sr-only">
            Observed 60-day churn rate heatmap by cohort quarter and months since first observed
            snapshot.
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 bg-surface px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-500"
              >
                Cohort
              </th>
              <th
                scope="col"
                className="px-2 py-2 text-right text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-500"
              >
                Accounts
              </th>
              {monthIndexes.map((monthIndex) => (
                <th
                  key={monthIndex}
                  scope="col"
                  title={`Month index ${monthIndex} since the cohort's first observed snapshot`}
                  className="min-w-[62px] px-1.5 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.04em] text-ink-500"
                >
                  M{monthIndex}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map((row) => (
              <tr key={row.cohort}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 whitespace-nowrap rounded-lg bg-surface px-3 py-1.5 text-left text-xs font-semibold text-ink-900"
                >
                  {row.cohort}
                </th>
                <td className="rounded-lg bg-panel px-2.5 py-1.5 text-right text-[11px] tabular text-ink-600">
                  {formatNumber(row.accounts)}
                </td>
                {row.cells.map((cell) => {
                  const presentation = cellPresentation(cell, scaleMax);
                  return (
                    <td
                      key={cell.month_index}
                      title={presentation.title}
                      style={presentation.style}
                      className={`rounded-lg px-1.5 py-2 text-center text-[11px] leading-none tabular ${presentation.className}`}
                    >
                      {presentation.label}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
        <span className="flex flex-wrap items-center gap-2">
          <span>Lower churn</span>
          <span className="flex items-center gap-0.5">
            {[0.12, 0.32, 0.52, 0.72, 0.9].map((alpha) => (
              <span
                key={alpha}
                className="h-3 w-6 rounded-sm"
                style={{ backgroundColor: `rgba(190, 18, 60, ${alpha})` }}
              />
            ))}
          </span>
          <span>Higher churn (scaled to peak cell {formatPercent(scaleMax)})</span>
        </span>
        <span className="flex flex-wrap items-center gap-3">
          <span>
            <span className="mr-1 font-semibold text-ink-400">·</span>fewer observed accounts than the
            minimum cell size (suppressed)
          </span>
          <span>
            <span className="mr-1 font-semibold text-ink-400">–</span>censored / not yet observed
          </span>
        </span>
      </div>
    </div>
  );
}

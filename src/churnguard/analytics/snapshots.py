"""Build derived analytics tables from the loaded core dataset.

All steps run in one database transaction:

1. ``analytics.account_usage_daily`` is rebuilt from ``core.activity_events``.
2. ``analytics.churn_episodes`` is rebuilt from final billing periods plus
   ``churned`` / ``cancellation_requested`` lifecycle events.
3. ``analytics.account_monthly_snapshots`` is built for every calendar month-end
   in the dataset's observation window, only for accounts active on that date.
   Every feature uses data with UTC business date <= snapshot_date and window
   conventions ``(t - N days, t]`` (or cumulative as of ``t``).
4. ``analytics.churn_labels`` is built independently from lifecycle dates and
   ``observation_end_date`` using the approved 60-day label policy (D5).

Feature definitions (feature_schema_version v2)
-----------------------------------------------
- active_users_30d: distinct users with at least one activity event in (t-30, t].
- logins_30d/60d/90d: login events in the trailing window.
- active_days_30d/60d/90d: distinct account-days with at least one event.
- events_30d: all product activity events in (t-30, t].
- feature_adoption_count: number of distinct activity event types used in (t-90, t].
- support_tickets_30d / high_priority_tickets_30d: tickets created in (t-30, t].
- unresolved_tickets_at_snapshot: tickets created on/before t not resolved by t.
- avg_resolution_hours_90d: mean (resolved_at - created_at) in hours for tickets
  created in (t-90, t] and resolved on/before t.
- failed_payments_90d: failed payment attempts in (t-90, t].
- days_since_last_successful_payment: days from t back to the latest successful
  payment attempt on/before t (NULL if none).
- mrr: pinned price_amount / billing_period_months rounded half-up to 2 decimals.
- mrr_change_30d: mrr minus the previous monthly snapshot's mrr when the previous
  snapshot is within 35 days (NULL otherwise).
- plan_changes_90d: upgraded/downgraded events in (t-90, t].
- last_activity_date: latest UTC business date with any activity on/before t.
"""

from __future__ import annotations

import calendar
import time
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from datetime import time as datetime_time
from typing import Any

from sqlalchemy import Engine, text
from sqlalchemy.engine import Connection

SUPPORTED_FEATURE_SCHEMA_VERSION = "v2"


class AnalyticsError(ValueError):
    """Raised when analytics tables cannot be built from the current database state."""


@dataclass(frozen=True)
class AnalyticsSummary:
    """Counts produced by an analytics build."""

    dataset_version_id: int
    version_label: str
    observation_start_date: date
    observation_end_date: date
    feature_schema_version: str
    usage_daily_rows: int
    churn_episodes: int
    snapshots: int
    labels_positive: int
    labels_negative: int
    labels_censored: int
    duration_seconds: float

    @property
    def labels_total(self) -> int:
        return self.labels_positive + self.labels_negative + self.labels_censored

    @property
    def positive_rate(self) -> float | None:
        observed = self.labels_positive + self.labels_negative
        return round(self.labels_positive / observed, 4) if observed else None

    def to_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        payload["labels_total"] = self.labels_total
        payload["positive_rate_among_labeled"] = self.positive_rate
        return payload


def month_end_dates(start_date: date, end_date: date) -> list[date]:
    """Return calendar month-end dates from the month of start through end's month."""
    dates: list[date] = []
    year, month = start_date.year, start_date.month
    while (year, month) <= (end_date.year, end_date.month):
        last_day = calendar.monthrange(year, month)[1]
        dates.append(date(year, month, last_day))
        month += 1
        if month == 13:
            year += 1
            month = 1
    return dates


_USAGE_DAILY_SQL = """
INSERT INTO analytics.account_usage_daily (
    account_id, usage_date, login_count, dashboard_view_count, dashboard_created_count,
    report_generated_count, report_exported_count, kpi_view_count,
    data_source_connect_count, collaboration_action_count, active_users
)
SELECT
    account_id,
    (occurred_at AT TIME ZONE 'UTC')::date AS usage_date,
    count(*) FILTER (WHERE event_type = 'login'),
    count(*) FILTER (WHERE event_type = 'dashboard_viewed'),
    count(*) FILTER (WHERE event_type = 'dashboard_created'),
    count(*) FILTER (WHERE event_type = 'report_generated'),
    count(*) FILTER (WHERE event_type = 'report_exported'),
    count(*) FILTER (WHERE event_type = 'kpi_viewed'),
    count(*) FILTER (WHERE event_type = 'data_source_connected'),
    count(*) FILTER (WHERE event_type = 'collaboration_action'),
    count(DISTINCT user_id)
FROM core.activity_events
WHERE occurred_at >= :obs_start_ts AND occurred_at < :obs_end_excl_ts
GROUP BY account_id, (occurred_at AT TIME ZONE 'UTC')::date
"""

_CHURN_EPISODES_SQL = """
INSERT INTO analytics.churn_episodes (
    subscription_id, account_id, cancellation_requested_at, effective_churn_date,
    effective_churn_at, churn_type, primary_reason
)
SELECT
    p.subscription_id,
    s.account_id,
    (
        SELECT max(e.occurred_at)
        FROM core.subscription_events e
        WHERE e.subscription_id = p.subscription_id
          AND e.event_type = 'cancellation_requested'
          AND e.occurred_at < (p.last_end::timestamp AT TIME ZONE 'UTC')
    ) AS cancellation_requested_at,
    p.last_end AS effective_churn_date,
    (p.last_end::timestamp AT TIME ZONE 'UTC') AS effective_churn_at,
    ce.metadata ->> 'churn_type' AS churn_type,
    ce.metadata ->> 'primary_reason' AS primary_reason
FROM (
    SELECT subscription_id, max(end_date) AS last_end
    FROM core.subscription_periods
    GROUP BY subscription_id
    HAVING max(end_date) <= :obs_end
) p
JOIN core.subscriptions s ON s.subscription_id = p.subscription_id
JOIN core.subscription_events ce
  ON ce.subscription_id = p.subscription_id AND ce.event_type = 'churned'
ORDER BY p.subscription_id
"""

_USAGE_FEATURES_SQL = """
UPDATE analytics.account_monthly_snapshots AS s
SET active_days_30d = COALESCE(u.active_days_30d, 0),
    logins_30d = COALESCE(u.logins_30d, 0),
    feature_adoption_count = COALESCE(u.feature_adoption_count, 0),
    last_activity_date = la.last_activity_date,
    logins_60d = COALESCE(u.logins_60d, 0),
    logins_90d = COALESCE(u.logins_90d, 0),
    active_days_60d = COALESCE(u.active_days_60d, 0),
    active_days_90d = COALESCE(u.active_days_90d, 0),
    events_30d = COALESCE(u.events_30d, 0)
FROM analytics.account_monthly_snapshots AS b
LEFT JOIN LATERAL (
    SELECT
        count(*) FILTER (WHERE d.usage_date > b.snapshot_date - 30) AS active_days_30d,
        count(*) FILTER (WHERE d.usage_date > b.snapshot_date - 60) AS active_days_60d,
        count(*) AS active_days_90d,
        COALESCE(
            sum(d.login_count) FILTER (WHERE d.usage_date > b.snapshot_date - 30), 0
        ) AS logins_30d,
        COALESCE(
            sum(d.login_count) FILTER (WHERE d.usage_date > b.snapshot_date - 60), 0
        ) AS logins_60d,
        COALESCE(sum(d.login_count), 0) AS logins_90d,
        COALESCE(
            sum(
                d.login_count + d.dashboard_view_count + d.dashboard_created_count
                + d.report_generated_count + d.report_exported_count + d.kpi_view_count
                + d.data_source_connect_count + d.collaboration_action_count
            ) FILTER (WHERE d.usage_date > b.snapshot_date - 30),
            0
        ) AS events_30d,
        COALESCE(
            MAX(CASE WHEN d.login_count > 0 THEN 1 ELSE 0 END)
            + MAX(CASE WHEN d.dashboard_view_count > 0 THEN 1 ELSE 0 END)
            + MAX(CASE WHEN d.dashboard_created_count > 0 THEN 1 ELSE 0 END)
            + MAX(CASE WHEN d.report_generated_count > 0 THEN 1 ELSE 0 END)
            + MAX(CASE WHEN d.report_exported_count > 0 THEN 1 ELSE 0 END)
            + MAX(CASE WHEN d.kpi_view_count > 0 THEN 1 ELSE 0 END)
            + MAX(CASE WHEN d.data_source_connect_count > 0 THEN 1 ELSE 0 END)
            + MAX(CASE WHEN d.collaboration_action_count > 0 THEN 1 ELSE 0 END),
            0
        ) AS feature_adoption_count
    FROM analytics.account_usage_daily d
    WHERE d.account_id = b.account_id
      AND d.usage_date > b.snapshot_date - 90
      AND d.usage_date <= b.snapshot_date
) u ON TRUE
LEFT JOIN LATERAL (
    SELECT d.usage_date AS last_activity_date
    FROM analytics.account_usage_daily d
    WHERE d.account_id = b.account_id AND d.usage_date <= b.snapshot_date
    ORDER BY d.usage_date DESC
    LIMIT 1
) la ON TRUE
WHERE s.snapshot_id = b.snapshot_id
  AND b.dataset_version_id = :version_id
"""

_INTERACTION_FEATURES_SQL = """
UPDATE analytics.account_monthly_snapshots AS s
SET active_users_30d = COALESCE(au.active_users_30d, 0),
    support_tickets_30d = COALESCE(tk.support_tickets_30d, 0),
    high_priority_tickets_30d = COALESCE(tk.high_priority_tickets_30d, 0),
    avg_resolution_hours_90d = tk.avg_resolution_hours_90d,
    unresolved_tickets_at_snapshot = COALESCE(un.open_tickets, 0),
    failed_payments_90d = COALESCE(pay.failed_payments_90d, 0),
    days_since_last_successful_payment = CASE
        WHEN ls.last_success_date IS NULL THEN NULL
        ELSE (b.snapshot_date - ls.last_success_date)
    END,
    plan_changes_90d = COALESCE(pc.plan_changes_90d, 0)
FROM analytics.account_monthly_snapshots AS b
LEFT JOIN LATERAL (
    SELECT count(DISTINCT e.user_id) AS active_users_30d
    FROM core.activity_events e
    WHERE e.account_id = b.account_id
      AND e.occurred_at >= (((b.snapshot_date - 29)::timestamp) AT TIME ZONE 'UTC')
      AND e.occurred_at < (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
) au ON TRUE
LEFT JOIN LATERAL (
    SELECT
        count(*) FILTER (
            WHERE t.created_at >= (((b.snapshot_date - 29)::timestamp) AT TIME ZONE 'UTC')
        ) AS support_tickets_30d,
        count(*) FILTER (
            WHERE t.priority IN ('high', 'urgent')
              AND t.created_at >= (((b.snapshot_date - 29)::timestamp) AT TIME ZONE 'UTC')
        ) AS high_priority_tickets_30d,
        ROUND(
            AVG(
                EXTRACT(EPOCH FROM (t.resolved_at - t.created_at)) / 3600.0
            ) FILTER (
                WHERE t.resolved_at IS NOT NULL
                  AND t.resolved_at < (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
            ),
            2
        ) AS avg_resolution_hours_90d
    FROM core.support_tickets t
    WHERE t.account_id = b.account_id
      AND t.created_at >= (((b.snapshot_date - 89)::timestamp) AT TIME ZONE 'UTC')
      AND t.created_at < (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
) tk ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) FILTER (
        WHERE t.resolved_at IS NULL
           OR t.resolved_at >= (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
    ) AS open_tickets
    FROM core.support_tickets t
    WHERE t.account_id = b.account_id
      AND t.created_at < (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
) un ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS failed_payments_90d
    FROM core.payment_attempts pa
    JOIN core.invoices inv ON inv.invoice_id = pa.invoice_id
    JOIN core.subscription_periods sp ON sp.period_id = inv.period_id
    JOIN core.subscriptions sub ON sub.subscription_id = sp.subscription_id
    WHERE sub.account_id = b.account_id
      AND pa.outcome = 'failed'
      AND pa.attempted_at >= (((b.snapshot_date - 89)::timestamp) AT TIME ZONE 'UTC')
      AND pa.attempted_at < (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
) pay ON TRUE
LEFT JOIN LATERAL (
    SELECT max((pa.attempted_at AT TIME ZONE 'UTC')::date) AS last_success_date
    FROM core.payment_attempts pa
    JOIN core.invoices inv ON inv.invoice_id = pa.invoice_id
    JOIN core.subscription_periods sp ON sp.period_id = inv.period_id
    JOIN core.subscriptions sub ON sub.subscription_id = sp.subscription_id
    WHERE sub.account_id = b.account_id
      AND pa.outcome = 'succeeded'
      AND pa.attempted_at < (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
) ls ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS plan_changes_90d
    FROM core.subscription_events se
    JOIN core.subscriptions sub ON sub.subscription_id = se.subscription_id
    WHERE sub.account_id = b.account_id
      AND se.event_type IN ('upgraded', 'downgraded')
      AND se.occurred_at >= (((b.snapshot_date - 89)::timestamp) AT TIME ZONE 'UTC')
      AND se.occurred_at < (((b.snapshot_date + 1)::timestamp) AT TIME ZONE 'UTC')
) pc ON TRUE
WHERE s.snapshot_id = b.snapshot_id
  AND b.dataset_version_id = :version_id
"""

_MRR_CHANGE_SQL = """
WITH monthly AS (
    SELECT
        snapshot_id,
        mrr,
        LAG(mrr) OVER (
            PARTITION BY dataset_version_id, account_id ORDER BY snapshot_date
        ) AS previous_mrr,
        LAG(snapshot_date) OVER (
            PARTITION BY dataset_version_id, account_id ORDER BY snapshot_date
        ) AS previous_date
    FROM analytics.account_monthly_snapshots
    WHERE dataset_version_id = :version_id
)
UPDATE analytics.account_monthly_snapshots AS s
SET mrr_change_30d = CASE
    WHEN m.previous_mrr IS NULL THEN NULL
    WHEN m.previous_date >= (s.snapshot_date - 35) THEN m.mrr - m.previous_mrr
    ELSE NULL
END
FROM monthly m
WHERE s.snapshot_id = m.snapshot_id
"""

_LABELS_SQL = """
INSERT INTO analytics.churn_labels (
    snapshot_id, horizon_days, label_status, churn_within_horizon, target_churn_date,
    label_schema_version
)
SELECT
    s.snapshot_id,
    CAST(:horizon_days AS smallint),
    CASE
        WHEN c.first_churn IS NOT NULL THEN 'positive'
        WHEN s.snapshot_date + CAST(:horizon_days AS integer) <= :obs_end THEN 'negative'
        ELSE 'censored'
    END,
    CASE
        WHEN c.first_churn IS NOT NULL THEN TRUE
        WHEN s.snapshot_date + CAST(:horizon_days AS integer) <= :obs_end THEN FALSE
        ELSE NULL
    END,
    c.first_churn,
    :label_schema_version
FROM analytics.account_monthly_snapshots s
LEFT JOIN LATERAL (
    SELECT min(e.effective_churn_date) AS first_churn
    FROM analytics.churn_episodes e
    WHERE e.account_id = s.account_id
      AND e.effective_churn_date > s.snapshot_date
      AND e.effective_churn_date <= s.snapshot_date + CAST(:horizon_days AS integer)
) c ON TRUE
WHERE s.dataset_version_id = :version_id
"""


def _resolve_dataset_version(
    connection: Connection, dataset_version_id: int | None
) -> tuple[int, str, date, date]:
    if dataset_version_id is None:
        row = connection.execute(
            text(
                """
                SELECT dataset_version_id, version_label, observation_start_date,
                       observation_end_date
                FROM meta.dataset_versions
                ORDER BY created_at DESC, dataset_version_id DESC
                LIMIT 1
                """
            )
        ).one_or_none()
        if row is None:
            raise AnalyticsError(
                "No dataset version found. Load a generated dataset first "
                "(churnguard-generate ...)."
            )
    else:
        row = connection.execute(
            text(
                """
                SELECT dataset_version_id, version_label, observation_start_date,
                       observation_end_date
                FROM meta.dataset_versions
                WHERE dataset_version_id = :version_id
                """
            ),
            {"version_id": dataset_version_id},
        ).one_or_none()
        if row is None:
            raise AnalyticsError(f"Dataset version {dataset_version_id} does not exist")
    return (
        int(row.dataset_version_id),
        str(row.version_label),
        row.observation_start_date,
        row.observation_end_date,
    )


def _build_in_transaction(
    connection: Connection,
    *,
    dataset_version_id: int | None,
    horizon_days: int,
    feature_schema_version: str,
    label_schema_version: str,
) -> tuple[AnalyticsSummary, float]:
    clock = time.perf_counter()
    if horizon_days != 60:
        raise AnalyticsError("Only the approved 60-day label horizon is supported")
    if feature_schema_version != SUPPORTED_FEATURE_SCHEMA_VERSION:
        raise AnalyticsError(
            f"Unsupported feature_schema_version {feature_schema_version!r}; "
            f"expected {SUPPORTED_FEATURE_SCHEMA_VERSION!r}"
        )
    version_id, version_label, obs_start, obs_end = _resolve_dataset_version(
        connection, dataset_version_id
    )
    snapshot_dates = month_end_dates(obs_start, obs_end)
    obs_start_ts = datetime.combine(obs_start, datetime_time.min, tzinfo=UTC)
    obs_end_excl_ts = datetime.combine(obs_end + timedelta(days=1), datetime_time.min, tzinfo=UTC)

    # Remove any previous derived rows for this dataset version.
    connection.execute(
        text(
            """
            DELETE FROM analytics.churn_labels
            WHERE snapshot_id IN (
                SELECT snapshot_id FROM analytics.account_monthly_snapshots
                WHERE dataset_version_id = :version_id
            )
            """
        ),
        {"version_id": version_id},
    )
    connection.execute(
        text(
            "DELETE FROM analytics.account_monthly_snapshots WHERE dataset_version_id = :version_id"
        ),
        {"version_id": version_id},
    )
    connection.execute(text("TRUNCATE TABLE analytics.account_usage_daily"))
    connection.execute(text("TRUNCATE TABLE analytics.churn_episodes"))

    # 1. Daily usage aggregate derived from activity events.
    connection.execute(
        text(_USAGE_DAILY_SQL),
        {"obs_start_ts": obs_start_ts, "obs_end_excl_ts": obs_end_excl_ts},
    )

    # 2. Churn episodes from final periods + churned events.
    connection.execute(text(_CHURN_EPISODES_SQL), {"obs_end": obs_end})

    # 3. Base snapshots for accounts active at each month-end.
    date_sql = " UNION ALL ".join(
        f"SELECT CAST(:d{index} AS date) AS snapshot_date" for index in range(len(snapshot_dates))
    )
    params: dict[str, Any] = {
        "version_id": version_id,
        "feature_version": feature_schema_version,
        "d0": snapshot_dates[0],
    }
    for index, snapshot_date in enumerate(snapshot_dates):
        params[f"d{index}"] = snapshot_date
    base_snapshot_sql = f"""
        INSERT INTO analytics.account_monthly_snapshots (
            dataset_version_id, account_id, snapshot_date, subscription_id, plan_id,
            billing_cycle, mrr, tenure_days, days_to_renewal, active_users_30d, logins_30d,
            active_days_30d, feature_adoption_count, support_tickets_30d, failed_payments_90d,
            last_activity_date, feature_schema_version
        )
        SELECT
            :version_id, a.account_id, s.snapshot_date, p.subscription_id, pl.plan_id,
            pp.billing_cycle,
            ROUND(pp.price_amount / pp.billing_period_months, 2),
            (s.snapshot_date - (a.created_at AT TIME ZONE 'UTC')::date),
            (p.end_date - s.snapshot_date),
            0, 0, 0, 0, 0, 0, NULL, :feature_version
        FROM ({date_sql}) AS s
        JOIN core.accounts a
          ON (a.created_at AT TIME ZONE 'UTC')::date <= s.snapshot_date
        JOIN core.subscriptions sub ON sub.account_id = a.account_id
        JOIN core.subscription_periods p
          ON p.subscription_id = sub.subscription_id
         AND p.start_date <= s.snapshot_date
         AND p.end_date > s.snapshot_date
        JOIN core.plan_prices pp ON pp.plan_price_id = p.plan_price_id
        JOIN core.plans pl ON pl.plan_id = pp.plan_id
    """
    connection.execute(text(base_snapshot_sql), params)

    # 4. Feature updates (all as-of snapshot_date).
    connection.execute(text(_USAGE_FEATURES_SQL), {"version_id": version_id})
    connection.execute(text(_INTERACTION_FEATURES_SQL), {"version_id": version_id})
    connection.execute(text(_MRR_CHANGE_SQL), {"version_id": version_id})

    # 5. Labels, independent of features.
    connection.execute(
        text(_LABELS_SQL),
        {
            "version_id": version_id,
            "horizon_days": horizon_days,
            "obs_end": obs_end,
            "label_schema_version": label_schema_version,
        },
    )

    # 6. Stamp version metadata.
    connection.execute(
        text(
            """
            UPDATE meta.dataset_versions
            SET feature_schema_version = :feature_version,
                manifest = COALESCE(manifest, '{}'::jsonb)
                    || jsonb_build_object(
                        'feature_schema_version', CAST(:feature_version_text AS text)
                    )
            WHERE dataset_version_id = :version_id
            """
        ),
        {
            "version_id": version_id,
            "feature_version": feature_schema_version,
            "feature_version_text": feature_schema_version,
        },
    )

    usage_rows = int(
        connection.execute(text("SELECT count(*) FROM analytics.account_usage_daily")).scalar_one()
    )
    episodes = int(
        connection.execute(text("SELECT count(*) FROM analytics.churn_episodes")).scalar_one()
    )
    snapshot_count = int(
        connection.execute(
            text(
                "SELECT count(*) FROM analytics.account_monthly_snapshots "
                "WHERE dataset_version_id = :version_id"
            ),
            {"version_id": version_id},
        ).scalar_one()
    )
    label_counts: dict[str, int] = dict(
        connection.execute(
            text(
                """
                SELECT l.label_status, count(*)
                FROM analytics.churn_labels l
                JOIN analytics.account_monthly_snapshots s USING (snapshot_id)
                WHERE s.dataset_version_id = :version_id
                GROUP BY l.label_status
                """
            ),
            {"version_id": version_id},
        ).all()
    )
    duration = round(time.perf_counter() - clock, 4)
    summary = AnalyticsSummary(
        dataset_version_id=version_id,
        version_label=version_label,
        observation_start_date=obs_start,
        observation_end_date=obs_end,
        feature_schema_version=feature_schema_version,
        usage_daily_rows=usage_rows,
        churn_episodes=episodes,
        snapshots=snapshot_count,
        labels_positive=int(label_counts.get("positive", 0)),
        labels_negative=int(label_counts.get("negative", 0)),
        labels_censored=int(label_counts.get("censored", 0)),
        duration_seconds=duration,
    )
    return summary, duration


def build_analytics(
    engine: Engine,
    *,
    dataset_version_id: int | None = None,
    horizon_days: int = 60,
    feature_schema_version: str = SUPPORTED_FEATURE_SCHEMA_VERSION,
    label_schema_version: str = "v1",
) -> AnalyticsSummary:
    """Rebuild usage daily, churn episodes, monthly snapshots, and 60-day labels."""
    with engine.begin() as connection:
        summary, _ = _build_in_transaction(
            connection,
            dataset_version_id=dataset_version_id,
            horizon_days=horizon_days,
            feature_schema_version=feature_schema_version,
            label_schema_version=label_schema_version,
        )
    return summary

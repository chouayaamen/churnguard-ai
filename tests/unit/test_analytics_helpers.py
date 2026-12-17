"""Unit tests for analytics helper functions."""

from __future__ import annotations

from datetime import date

from churnguard.analytics import month_end_dates
from churnguard.analytics.snapshots import AnalyticsSummary


def test_month_end_dates_handles_leap_years_and_year_rollover() -> None:
    dates = month_end_dates(date(2024, 1, 1), date(2024, 3, 31))
    assert dates == [date(2024, 1, 31), date(2024, 2, 29), date(2024, 3, 31)]

    assert month_end_dates(date(2023, 11, 1), date(2024, 2, 29)) == [
        date(2023, 11, 30),
        date(2023, 12, 31),
        date(2024, 1, 31),
        date(2024, 2, 29),
    ]

    full = month_end_dates(date(2023, 1, 1), date(2024, 12, 31))
    assert len(full) == 24
    assert full[0] == date(2023, 1, 31)
    assert full[-1] == date(2024, 12, 31)


def test_analytics_summary_rates_and_serialization() -> None:
    summary = AnalyticsSummary(
        dataset_version_id=1,
        version_label="test",
        observation_start_date=date(2023, 1, 1),
        observation_end_date=date(2023, 6, 30),
        feature_schema_version="v2",
        usage_daily_rows=10,
        churn_episodes=2,
        snapshots=20,
        labels_positive=4,
        labels_negative=12,
        labels_censored=4,
        duration_seconds=0.1,
    )

    assert summary.labels_total == 20
    assert summary.positive_rate == 0.25
    payload = summary.to_dict()
    assert payload["labels_total"] == 20
    assert payload["positive_rate_among_labeled"] == 0.25

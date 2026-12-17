"""Model feature list and chronological split policy for ChurnGuard AI."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

NUMERIC_FEATURES: tuple[str, ...] = (
    "tenure_days",
    "days_to_renewal",
    "mrr",
    "mrr_change_30d",
    "active_users_30d",
    "logins_30d",
    "logins_60d",
    "logins_90d",
    "active_days_30d",
    "active_days_60d",
    "active_days_90d",
    "events_30d",
    "feature_adoption_count",
    "support_tickets_30d",
    "high_priority_tickets_30d",
    "unresolved_tickets_at_snapshot",
    "avg_resolution_hours_90d",
    "failed_payments_90d",
    "days_since_last_successful_payment",
    "plan_changes_90d",
)

CATEGORICAL_FEATURES: tuple[str, ...] = (
    "plan_code",
    "billing_cycle",
    "company_size",
    "industry",
)

MODEL_FEATURES: tuple[str, ...] = NUMERIC_FEATURES + CATEGORICAL_FEATURES

ID_COLUMNS: tuple[str, ...] = (
    "snapshot_id",
    "dataset_version_id",
    "account_id",
    "subscription_id",
    "plan_id",
    "snapshot_date",
    "country_code",
)

LABEL_COLUMNS: tuple[str, ...] = (
    "label_status",
    "churn_within_horizon",
    "target_churn_date",
)

# Columns that must never be used as model features.
NON_FEATURE_COLUMNS: frozenset[str] = frozenset(
    {
        "snapshot_id",
        "dataset_version_id",
        "account_id",
        "subscription_id",
        "plan_id",
        "snapshot_date",
        "country_code",
        "computed_at",
        "label_status",
        "churn_within_horizon",
        "target_churn_date",
        "horizon_days",
        "label_schema_version",
        "label_id",
        "split",
    }
)


@dataclass(frozen=True, slots=True)
class SplitWindow:
    """Named chronological snapshot-date range (inclusive on both ends)."""

    name: str
    start_date: date
    end_date: date


# Approved chronological partition rule: each next split starts at the first
# month-end strictly greater than the previous split's last snapshot + 60 days.
# - Warm-up: 2023-01-31 excluded (only 30 days of history).
# - Embargo gap 1: 2023-09-30 excluded (train ends 2023-08-31, validation starts 2023-10-31).
# - Embargo gap 2: 2024-03-31 excluded (validation ends 2024-02-29, test starts 2024-04-30).
# - Censored snapshots 2024-11-30 and 2024-12-31 are excluded from modeling splits.
DEFAULT_SPLIT_POLICY: tuple[SplitWindow, ...] = (
    SplitWindow("train", date(2023, 2, 28), date(2023, 8, 31)),
    SplitWindow("validation", date(2023, 10, 31), date(2024, 2, 29)),
    SplitWindow("test", date(2024, 4, 30), date(2024, 10, 31)),
)

SPLIT_ORDER: tuple[str, ...] = ("train", "validation", "test")
EXCLUDED_SPLIT = "excluded"


def validate_split_policy(
    policy: tuple[SplitWindow, ...] = DEFAULT_SPLIT_POLICY, horizon_days: int = 60
) -> None:
    """Check chronological order and the minimum embargo between splits.

    Raises:
        ValueError: If dates are reversed, overlap, names are wrong, or the gap
            between one split's last snapshot and the next split's first
            snapshot is not strictly greater than ``horizon_days``.
    """
    if len(policy) != len(SPLIT_ORDER):
        raise ValueError(f"split policy must define exactly {len(SPLIT_ORDER)} windows")
    for window in policy:
        if window.end_date < window.start_date:
            raise ValueError(f"split {window.name!r} has end before start")
    for previous, current in zip(policy[:-1], policy[1:], strict=True):
        gap_days = (current.start_date - previous.end_date).days
        if gap_days <= horizon_days:
            raise ValueError(
                f"embargo between {previous.name} and {current.name} is {gap_days} days; "
                f"must be strictly greater than {horizon_days}"
            )
    if tuple(window.name for window in policy) != SPLIT_ORDER:
        raise ValueError(f"split names must be {SPLIT_ORDER}")

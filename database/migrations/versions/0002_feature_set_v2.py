"""Feature set v2: additional snapshot features from the Phase 6 feature engineering.

Revision ID: 0002_feature_set_v2
Revises: 0001_schema_v1
Create Date: 2026-12-17
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0002_feature_set_v2"
down_revision: str | Sequence[str] | None = "0001_schema_v1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_ADDED_COLUMNS: tuple[tuple[str, str], ...] = (
    ("logins_60d", "INTEGER NOT NULL DEFAULT 0"),
    ("logins_90d", "INTEGER NOT NULL DEFAULT 0"),
    ("active_days_60d", "INTEGER NOT NULL DEFAULT 0"),
    ("active_days_90d", "INTEGER NOT NULL DEFAULT 0"),
    ("events_30d", "INTEGER NOT NULL DEFAULT 0"),
    ("high_priority_tickets_30d", "INTEGER NOT NULL DEFAULT 0"),
    ("unresolved_tickets_at_snapshot", "INTEGER NOT NULL DEFAULT 0"),
    ("avg_resolution_hours_90d", "NUMERIC(10,2) NULL"),
    ("mrr_change_30d", "NUMERIC(12,2) NULL"),
    ("plan_changes_90d", "INTEGER NOT NULL DEFAULT 0"),
    ("days_since_last_successful_payment", "INTEGER NULL"),
)

_NON_NEGATIVE_COLUMNS: tuple[str, ...] = (
    "logins_60d",
    "logins_90d",
    "active_days_60d",
    "active_days_90d",
    "events_30d",
    "high_priority_tickets_30d",
    "unresolved_tickets_at_snapshot",
    "avg_resolution_hours_90d",
    "plan_changes_90d",
    "days_since_last_successful_payment",
)


def upgrade() -> None:
    """Add Phase 6 v2 feature columns to account_monthly_snapshots."""
    for column_name, column_type in _ADDED_COLUMNS:
        op.execute(
            f"ALTER TABLE analytics.account_monthly_snapshots "
            f"ADD COLUMN {column_name} {column_type}"
        )
    for column_name in _NON_NEGATIVE_COLUMNS:
        op.execute(
            f"ALTER TABLE analytics.account_monthly_snapshots "
            f"ADD CONSTRAINT ck_account_monthly_snapshots_{column_name} "
            f"CHECK ({column_name} IS NULL OR {column_name} >= 0)"
        )


def downgrade() -> None:
    """Remove the v2 feature columns."""
    for column_name, _ in reversed(_ADDED_COLUMNS):
        op.execute(f"ALTER TABLE analytics.account_monthly_snapshots DROP COLUMN {column_name}")

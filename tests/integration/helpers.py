"""Helpers for PostgreSQL integration tests."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import IntegrityError

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DAY_START = datetime(2023, 1, 1, 0, 0, tzinfo=UTC)


def make_alembic_config(database_url: str) -> Config:
    """Build an Alembic config pointing at this repository and a database URL."""
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(PROJECT_ROOT / "database" / "migrations"))
    config.set_main_option("sqlalchemy.url", database_url)
    return config


def expect_integrity_error(
    connection: Connection, sql: str, params: dict[str, Any] | None = None
) -> None:
    """Execute SQL inside a savepoint and assert that PostgreSQL rejects it."""
    savepoint = connection.begin_nested()
    try:
        with pytest.raises(IntegrityError):
            connection.execute(text(sql), params or {})
    finally:
        savepoint.rollback()


def expect_integrity_failure(connection: Connection, action: Callable[[], object]) -> None:
    """Run an action inside a savepoint and assert that PostgreSQL rejects it."""
    savepoint = connection.begin_nested()
    try:
        with pytest.raises(IntegrityError):
            action()
    finally:
        savepoint.rollback()


def scalar(connection: Connection, sql: str, params: dict[str, Any] | None = None) -> Any:
    """Execute a statement and return its first scalar result."""
    return connection.execute(text(sql), params or {}).scalar_one()


def insert_source(
    connection: Connection,
    name: str = "test_source",
    source_type: str = "synthetic",
) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO meta.data_sources (source_name, source_type, description)
        VALUES (:name, :source_type, 'Integration test source')
        RETURNING source_id
        """,
        {"name": name, "source_type": source_type},
    )
    return result


def insert_generation_run(connection: Connection, source_id: int) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO meta.generation_runs (
            source_id, seed, config_hash, generator_version, status, started_at, config_snapshot
        )
        VALUES (:source_id, 42, repeat('a', 64), 'test-0.1', 'succeeded', :started_at,
                CAST('{}' AS jsonb))
        RETURNING generation_run_id
        """,
        {"source_id": source_id, "started_at": DAY_START},
    )
    return result


def insert_dataset_version(
    connection: Connection,
    source_id: int | None = None,
    label: str = "test-version",
) -> int:
    if source_id is None:
        source_id = insert_source(connection, name=f"source_for_{label}")
    run_id = insert_generation_run(connection, source_id)
    result: int = scalar(
        connection,
        """
        INSERT INTO meta.dataset_versions (
            version_label, generation_run_id, observation_start_date, observation_end_date,
            schema_revision, label_definition_version
        )
        VALUES (:label, :run_id, DATE '2023-01-01', DATE '2024-12-31', '0001_schema_v1', 'v1')
        RETURNING dataset_version_id
        """,
        {"label": label, "run_id": run_id},
    )
    return result


def insert_account(
    connection: Connection,
    source_id: int,
    *,
    company_name: str = "Acme Synthetic Ltd",
    company_size: str = "startup",
) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO core.accounts (
            company_name, industry, company_size, country_code, created_at, source_id
        )
        VALUES (:company_name, 'technology', :company_size, 'US', :created_at, :source_id)
        RETURNING account_id
        """,
        {
            "company_name": company_name,
            "company_size": company_size,
            "created_at": DAY_START,
            "source_id": source_id,
        },
    )
    return result


def insert_user(
    connection: Connection,
    account_id: int,
    *,
    role: str = "admin",
    created_at: datetime = DAY_START,
    deactivated_at: datetime | None = None,
) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO core.account_users (account_id, role, created_at, deactivated_at)
        VALUES (:account_id, :role, :created_at, :deactivated_at)
        RETURNING user_id
        """,
        {
            "account_id": account_id,
            "role": role,
            "created_at": created_at,
            "deactivated_at": deactivated_at,
        },
    )
    return result


def insert_plan(connection: Connection, plan_code: str = "test_plan") -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO core.plans (plan_code, plan_name, max_users, features)
        VALUES (:plan_code, 'Test Plan', 25, CAST('{"sso": false}' AS jsonb))
        RETURNING plan_id
        """,
        {"plan_code": plan_code},
    )
    return result


def insert_price(
    connection: Connection,
    plan_id: int,
    *,
    billing_cycle: str = "monthly",
    amount: Decimal = Decimal("49.00"),
    effective_from: date = date(2020, 1, 1),
    effective_to: date | None = None,
) -> int:
    months = 1 if billing_cycle == "monthly" else 12
    result: int = scalar(
        connection,
        """
        INSERT INTO core.plan_prices (
            plan_id, billing_cycle, billing_period_months, price_amount, currency,
            effective_from, effective_to
        )
        VALUES (:plan_id, :billing_cycle, :months, :amount, 'USD', :effective_from, :effective_to)
        RETURNING plan_price_id
        """,
        {
            "plan_id": plan_id,
            "billing_cycle": billing_cycle,
            "months": months,
            "amount": amount,
            "effective_from": effective_from,
            "effective_to": effective_to,
        },
    )
    return result


def insert_subscription(
    connection: Connection,
    account_id: int,
    *,
    reactivated_from: int | None = None,
) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO core.subscriptions (account_id, reactivated_from_subscription_id)
        VALUES (:account_id, :reactivated_from)
        RETURNING subscription_id
        """,
        {"account_id": account_id, "reactivated_from": reactivated_from},
    )
    return result


def insert_period(
    connection: Connection,
    subscription_id: int,
    plan_price_id: int,
    *,
    start_date: date = date(2023, 1, 1),
    end_date: date = date(2023, 2, 1),
    start_reason: str = "new",
) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO core.subscription_periods (
            subscription_id, plan_price_id, start_date, end_date, start_reason
        )
        VALUES (:subscription_id, :plan_price_id, :start_date, :end_date, :start_reason)
        RETURNING period_id
        """,
        {
            "subscription_id": subscription_id,
            "plan_price_id": plan_price_id,
            "start_date": start_date,
            "end_date": end_date,
            "start_reason": start_reason,
        },
    )
    return result


def insert_invoice(connection: Connection, period_id: int) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO core.invoices (
            period_id, invoice_date, due_date, amount, currency
        )
        VALUES (:period_id, DATE '2023-01-01', DATE '2023-01-08', 49.00, 'USD')
        RETURNING invoice_id
        """,
        {"period_id": period_id},
    )
    return result


def insert_snapshot(
    connection: Connection,
    *,
    dataset_version_id: int,
    account_id: int,
    subscription_id: int,
    plan_id: int,
    snapshot_date: date = date(2023, 1, 31),
    mrr: Decimal = Decimal("49.00"),
    tenure_days: int = 30,
    days_to_renewal: int = 1,
    logins_30d: int = 12,
) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO analytics.account_monthly_snapshots (
            dataset_version_id, account_id, snapshot_date, subscription_id, plan_id,
            billing_cycle, mrr, tenure_days, days_to_renewal, active_users_30d,
            logins_30d, active_days_30d, feature_adoption_count, support_tickets_30d,
            failed_payments_90d, last_activity_date, feature_schema_version
        )
        VALUES (
            :dataset_version_id, :account_id, :snapshot_date, :subscription_id, :plan_id,
            'monthly', :mrr, :tenure_days, :days_to_renewal, 3,
            :logins_30d, 8, 4, 1, 0, DATE '2023-01-30', 'v1'
        )
        RETURNING snapshot_id
        """,
        {
            "dataset_version_id": dataset_version_id,
            "account_id": account_id,
            "snapshot_date": snapshot_date,
            "subscription_id": subscription_id,
            "plan_id": plan_id,
            "mrr": mrr,
            "tenure_days": tenure_days,
            "days_to_renewal": days_to_renewal,
            "logins_30d": logins_30d,
        },
    )
    return result


def insert_label(
    connection: Connection,
    snapshot_id: int,
    *,
    label_status: str = "positive",
    churn_within_horizon: bool | None = True,
    target_churn_date: date | None = date(2023, 3, 1),
    horizon_days: int = 60,
) -> int:
    result: int = scalar(
        connection,
        """
        INSERT INTO analytics.churn_labels (
            snapshot_id, horizon_days, label_status, churn_within_horizon,
            target_churn_date, label_schema_version
        )
        VALUES (
            :snapshot_id, :horizon_days, :label_status, :churn_within_horizon,
            :target_churn_date, 'v1'
        )
        RETURNING label_id
        """,
        {
            "snapshot_id": snapshot_id,
            "horizon_days": horizon_days,
            "label_status": label_status,
            "churn_within_horizon": churn_within_horizon,
            "target_churn_date": target_churn_date,
        },
    )
    return result


def build_minimal_graph(
    connection: Connection,
) -> dict[str, int]:
    """Insert one valid row per core entity and return their identifiers."""
    source_id = insert_source(connection)
    account_id = insert_account(connection, source_id)
    user_id = insert_user(connection, account_id)
    plan_id = insert_plan(connection)
    price_id = insert_price(connection, plan_id)
    subscription_id = insert_subscription(connection, account_id)
    period_id = insert_period(connection, subscription_id, price_id)
    invoice_id = insert_invoice(connection, period_id)
    return {
        "source_id": source_id,
        "account_id": account_id,
        "user_id": user_id,
        "plan_id": plan_id,
        "plan_price_id": price_id,
        "subscription_id": subscription_id,
        "period_id": period_id,
        "invoice_id": invoice_id,
    }

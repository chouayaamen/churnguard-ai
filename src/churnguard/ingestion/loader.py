"""Batch PostgreSQL loader for generated datasets.

The load runs in a single transaction: reference catalog tables
(``meta.data_sources``, ``meta.generation_runs``, ``core.plans``,
``core.plan_prices``) are preserved, previously generated core/analytics data
is replaced, and all generated rows are inserted with explicit deterministic
IDs. Identity sequences are synchronized afterwards.
"""

from __future__ import annotations

import json
import time
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import Engine, text
from sqlalchemy.engine import Connection
from sqlalchemy.exc import SQLAlchemyError

from churnguard.generation.generator import SYNTHETIC_SOURCE_NAME
from churnguard.generation.records import ActivityEventRow, GeneratedDataset, PriceRef

CORE_DATA_TABLES: tuple[str, ...] = (
    "accounts",
    "account_users",
    "subscriptions",
    "subscription_periods",
    "subscription_events",
    "activity_events",
    "support_tickets",
    "invoices",
    "payment_attempts",
)

_RESET_SQL = """
TRUNCATE TABLE
    analytics.churn_labels,
    analytics.account_monthly_snapshots,
    analytics.churn_episodes,
    analytics.account_usage_daily,
    core.payment_attempts,
    core.invoices,
    core.support_tickets,
    core.activity_events,
    core.subscription_events,
    core.subscription_periods,
    core.subscriptions,
    core.account_users,
    core.accounts
RESTART IDENTITY
"""

_INSERT_SQL: dict[str, str] = {
    "accounts": """
        INSERT INTO core.accounts (
            account_id, company_name, industry, company_size, country_code, created_at, source_id
        ) VALUES (
            :account_id, :company_name, :industry, :company_size, :country_code, :created_at,
            :source_id
        )
    """,
    "account_users": """
        INSERT INTO core.account_users (
            user_id, account_id, role, created_at, deactivated_at
        ) VALUES (
            :user_id, :account_id, :role, :created_at, :deactivated_at
        )
    """,
    "subscriptions": """
        INSERT INTO core.subscriptions (
            subscription_id, account_id, reactivated_from_subscription_id, created_at
        ) VALUES (
            :subscription_id, :account_id, :reactivated_from_subscription_id, :created_at
        )
    """,
    "subscription_periods": """
        INSERT INTO core.subscription_periods (
            period_id, subscription_id, plan_price_id, start_date, end_date, start_reason
        ) VALUES (
            :period_id, :subscription_id, :plan_price_id, :start_date, :end_date, :start_reason
        )
    """,
    "subscription_events": """
        INSERT INTO core.subscription_events (
            event_id, subscription_id, event_type, occurred_at, effective_date,
            old_plan_price_id, new_plan_price_id, metadata
        ) VALUES (
            :event_id, :subscription_id, :event_type, :occurred_at, :effective_date,
            :old_plan_price_id, :new_plan_price_id, CAST(:metadata AS jsonb)
        )
    """,
    "invoices": """
        INSERT INTO core.invoices (
            invoice_id, period_id, invoice_date, due_date, amount, currency
        ) VALUES (
            :invoice_id, :period_id, :invoice_date, :due_date, :amount, :currency
        )
    """,
    "payment_attempts": """
        INSERT INTO core.payment_attempts (
            payment_attempt_id, invoice_id, attempted_at, amount, outcome, failure_reason
        ) VALUES (
            :payment_attempt_id, :invoice_id, :attempted_at, :amount, :outcome, :failure_reason
        )
    """,
    "support_tickets": """
        INSERT INTO core.support_tickets (
            ticket_id, account_id, category, priority, created_at, first_response_at, resolved_at
        ) VALUES (
            :ticket_id, :account_id, :category, :priority, :created_at, :first_response_at,
            :resolved_at
        )
    """,
}


class LoaderError(ValueError):
    """Raised when the target database cannot accept the generated dataset."""


@dataclass(frozen=True)
class LoadSummary:
    """Result returned by a successful dataset load."""

    generation_run_id: int | None
    row_counts: dict[str, int]
    duration_seconds: float
    table_sizes_bytes: dict[str, int]


def _batched(rows: Iterable[dict[str, Any]], batch_size: int) -> Iterator[list[dict[str, Any]]]:
    batch: list[dict[str, Any]] = []
    for row in rows:
        batch.append(row)
        if len(batch) >= batch_size:
            yield batch
            batch = []
    if batch:
        yield batch


def _insert_rows(
    connection: Connection, table: str, rows: Iterable[dict[str, Any]], batch_size: int
) -> None:
    sql = text(_INSERT_SQL[table])
    for batch in _batched(rows, batch_size):
        connection.execute(sql, batch)


def _sync_identity(connection: Connection, schema: str, table: str, column: str) -> None:
    max_id = connection.execute(text(f"SELECT MAX({column}) FROM {schema}.{table}")).scalar_one()
    if max_id is None:
        connection.execute(
            text("SELECT setval(pg_get_serial_sequence(:qualified, :column), 1, false)"),
            {"qualified": f"{schema}.{table}", "column": column},
        )
    else:
        connection.execute(
            text("SELECT setval(pg_get_serial_sequence(:qualified, :column), :max_id, true)"),
            {"qualified": f"{schema}.{table}", "column": column, "max_id": int(max_id)},
        )


def _copy_activity_events(connection: Connection, rows: Sequence[ActivityEventRow]) -> None:
    """Load activity events with psycopg's COPY protocol (fast path for large tables)."""
    if not rows:
        return
    driver_connection: Any = getattr(
        connection.connection, "driver_connection", connection.connection
    )
    copy_sql = (
        "COPY core.activity_events "
        "(event_id, account_id, user_id, event_type, occurred_at) FROM STDIN"
    )
    with driver_connection.cursor() as cursor, cursor.copy(copy_sql) as copy:
        for row in rows:
            copy.write_row(
                (
                    row.event_id,
                    row.account_id,
                    row.user_id,
                    row.event_type,
                    row.occurred_at,
                )
            )


def _resolve_price(price_ids: dict[PriceRef, int], ref: PriceRef) -> int:
    try:
        return price_ids[ref]
    except KeyError as exc:
        raise LoaderError(
            f"Price reference {ref} is missing from core.plan_prices; "
            "update config/catalog.yaml and run churnguard-db-seed before loading"
        ) from exc


def _table_sizes(connection: Connection) -> dict[str, int]:
    sizes: dict[str, int] = {}
    for table in CORE_DATA_TABLES:
        size = connection.execute(
            text("SELECT pg_total_relation_size(to_regclass(:qualified))"),
            {"qualified": f"core.{table}"},
        ).scalar_one()
        sizes[table] = int(size)
    return sizes


def _load_in_transaction(
    connection: Connection,
    dataset: GeneratedDataset,
    *,
    batch_size: int,
    reset: bool,
    record_run: bool,
    code_commit: str | None,
    source_name: str,
    started_at: datetime,
) -> tuple[int | None, dict[str, int], dict[str, int]]:
    source_id = connection.execute(
        text("SELECT source_id FROM meta.data_sources WHERE source_name = :name"),
        {"name": source_name},
    ).scalar_one_or_none()
    if source_id is None:
        raise LoaderError(
            f"Data source {source_name!r} is not registered; run churnguard-db-seed first"
        )

    price_ids: dict[PriceRef, int] = {}
    rows = connection.execute(
        text(
            """
            SELECT p.plan_code, pp.billing_cycle, pp.effective_from, pp.plan_price_id
            FROM core.plans AS p
            JOIN core.plan_prices AS pp ON pp.plan_id = p.plan_id
            """
        )
    ).all()
    for plan_code, billing_cycle, effective_from, plan_price_id in rows:
        price_ids[(str(plan_code), str(billing_cycle), effective_from)] = int(plan_price_id)
    if not price_ids:
        raise LoaderError("core.plans/core.plan_prices are empty; run churnguard-db-seed first")

    if reset:
        connection.execute(text(_RESET_SQL))

    _insert_rows(
        connection,
        "accounts",
        (
            {
                "account_id": row.account_id,
                "company_name": row.company_name,
                "industry": row.industry,
                "company_size": row.company_size,
                "country_code": row.country_code,
                "created_at": row.created_at,
                "source_id": source_id,
            }
            for row in dataset.accounts
        ),
        batch_size,
    )
    _insert_rows(
        connection,
        "account_users",
        (
            {
                "user_id": row.user_id,
                "account_id": row.account_id,
                "role": row.role,
                "created_at": row.created_at,
                "deactivated_at": row.deactivated_at,
            }
            for row in dataset.account_users
        ),
        batch_size,
    )
    _insert_rows(
        connection,
        "subscriptions",
        (
            {
                "subscription_id": row.subscription_id,
                "account_id": row.account_id,
                "reactivated_from_subscription_id": row.reactivated_from_subscription_id,
                "created_at": row.created_at,
            }
            for row in dataset.subscriptions
        ),
        batch_size,
    )
    _insert_rows(
        connection,
        "subscription_periods",
        (
            {
                "period_id": row.period_id,
                "subscription_id": row.subscription_id,
                "plan_price_id": _resolve_price(price_ids, row.price_ref),
                "start_date": row.start_date,
                "end_date": row.end_date,
                "start_reason": row.start_reason,
            }
            for row in dataset.subscription_periods
        ),
        batch_size,
    )
    _insert_rows(
        connection,
        "subscription_events",
        (
            {
                "event_id": row.event_id,
                "subscription_id": row.subscription_id,
                "event_type": row.event_type,
                "occurred_at": row.occurred_at,
                "effective_date": row.effective_date,
                "old_plan_price_id": (
                    _resolve_price(price_ids, row.old_price_ref)
                    if row.old_price_ref is not None
                    else None
                ),
                "new_plan_price_id": (
                    _resolve_price(price_ids, row.new_price_ref)
                    if row.new_price_ref is not None
                    else None
                ),
                "metadata": json.dumps(row.metadata),
            }
            for row in dataset.subscription_events
        ),
        batch_size,
    )
    _insert_rows(
        connection,
        "invoices",
        (
            {
                "invoice_id": row.invoice_id,
                "period_id": row.period_id,
                "invoice_date": row.invoice_date,
                "due_date": row.due_date,
                "amount": row.amount,
                "currency": row.currency,
            }
            for row in dataset.invoices
        ),
        batch_size,
    )
    _insert_rows(
        connection,
        "payment_attempts",
        (
            {
                "payment_attempt_id": row.payment_attempt_id,
                "invoice_id": row.invoice_id,
                "attempted_at": row.attempted_at,
                "amount": row.amount,
                "outcome": row.outcome,
                "failure_reason": row.failure_reason,
            }
            for row in dataset.payment_attempts
        ),
        batch_size,
    )
    _copy_activity_events(connection, dataset.activity_events)
    _insert_rows(
        connection,
        "support_tickets",
        (
            {
                "ticket_id": row.ticket_id,
                "account_id": row.account_id,
                "category": row.category,
                "priority": row.priority,
                "created_at": row.created_at,
                "first_response_at": row.first_response_at,
                "resolved_at": row.resolved_at,
            }
            for row in dataset.support_tickets
        ),
        batch_size,
    )

    id_columns = {
        "accounts": "account_id",
        "account_users": "user_id",
        "subscriptions": "subscription_id",
        "subscription_periods": "period_id",
        "subscription_events": "event_id",
        "invoices": "invoice_id",
        "payment_attempts": "payment_attempt_id",
        "activity_events": "event_id",
        "support_tickets": "ticket_id",
    }
    for table, column in id_columns.items():
        _sync_identity(connection, "core", table, column)

    row_counts = dataset.row_counts()
    generation_run_id: int | None = None
    if record_run:
        finished_at = datetime.now(UTC)
        generation_run_id = int(
            connection.execute(
                text(
                    """
                    INSERT INTO meta.generation_runs (
                        source_id, seed, config_hash, generator_version, code_commit, status,
                        started_at, finished_at, row_counts, config_snapshot
                    ) VALUES (
                        :source_id, :seed, :config_hash, :generator_version, :code_commit,
                        'succeeded', :started_at, :finished_at, CAST(:row_counts AS jsonb),
                        CAST(:config_snapshot AS jsonb)
                    )
                    RETURNING generation_run_id
                    """
                ),
                {
                    "source_id": source_id,
                    "seed": dataset.seed,
                    "config_hash": dataset.config_hash,
                    "generator_version": dataset.generator_version,
                    "code_commit": code_commit,
                    "started_at": started_at,
                    "finished_at": finished_at,
                    "row_counts": json.dumps(row_counts),
                    "config_snapshot": json.dumps(dataset.config_snapshot),
                },
            ).scalar_one()
        )
    sizes = _table_sizes(connection)
    return generation_run_id, row_counts, sizes


def load_generated_dataset(
    engine: Engine,
    dataset: GeneratedDataset,
    *,
    batch_size: int = 10_000,
    reset: bool = True,
    record_run: bool = True,
    code_commit: str | None = None,
    source_name: str = SYNTHETIC_SOURCE_NAME,
    started_at: datetime | None = None,
) -> LoadSummary:
    """Load all generated rows into PostgreSQL in one transaction.

    Args:
        engine: SQLAlchemy engine for the target database.
        dataset: Validated generated dataset.
        batch_size: Maximum rows per executemany batch.
        reset: Replace previously generated core/analytics data (reference
            catalog rows in ``core.plans``/``core.plan_prices`` are preserved).
        code_commit: Optional git commit hash recorded with the run.
        source_name: Registered synthetic provenance source.
        started_at: Optional run start timestamp recorded in ``meta.generation_runs``.

    Returns:
        Summary with the new generation run ID, loaded counts, elapsed seconds,
        and core table sizes.

    Raises:
        LoaderError: If reference data or price rows are missing.
        SQLAlchemyError: On database errors (the transaction rolls back).
    """
    if batch_size < 1:
        raise ValueError("batch_size must be >= 1")
    clock_start = time.perf_counter()
    run_started = started_at if started_at is not None else datetime.now(UTC)
    try:
        with engine.begin() as connection:
            generation_run_id, row_counts, sizes = _load_in_transaction(
                connection,
                dataset,
                batch_size=batch_size,
                reset=reset,
                record_run=record_run,
                code_commit=code_commit,
                source_name=source_name,
                started_at=run_started,
            )
    except SQLAlchemyError as exc:
        cause = getattr(exc, "orig", None) or exc
        raise LoaderError(f"Database load failed and was rolled back: {cause}") from exc
    duration = round(time.perf_counter() - clock_start, 4)
    return LoadSummary(
        generation_run_id=generation_run_id,
        row_counts=row_counts,
        duration_seconds=duration,
        table_sizes_bytes=sizes,
    )


def get_table_sizes(engine: Engine) -> dict[str, int]:
    """Return total on-disk sizes (table + indexes) for core data tables."""
    with engine.connect() as connection:
        return _table_sizes(connection)


def record_generation_run(
    engine: Engine,
    *,
    seed: int,
    config_hash: str,
    generator_version: str,
    row_counts: dict[str, int],
    config_snapshot: dict[str, Any],
    started_at: datetime,
    finished_at: datetime,
    code_commit: str | None = None,
    source_name: str = SYNTHETIC_SOURCE_NAME,
) -> int:
    """Record one successful generation run covering one or more loaded chunks."""
    with engine.begin() as connection:
        source_id = connection.execute(
            text("SELECT source_id FROM meta.data_sources WHERE source_name = :name"),
            {"name": source_name},
        ).scalar_one_or_none()
        if source_id is None:
            raise LoaderError(
                f"Data source {source_name!r} is not registered; run churnguard-db-seed first"
            )
        run_id = connection.execute(
            text(
                """
                INSERT INTO meta.generation_runs (
                    source_id, seed, config_hash, generator_version, code_commit, status,
                    started_at, finished_at, row_counts, config_snapshot
                ) VALUES (
                    :source_id, :seed, :config_hash, :generator_version, :code_commit,
                    'succeeded', :started_at, :finished_at, CAST(:row_counts AS jsonb),
                    CAST(:config_snapshot AS jsonb)
                )
                RETURNING generation_run_id
                """
            ),
            {
                "source_id": source_id,
                "seed": seed,
                "config_hash": config_hash,
                "generator_version": generator_version,
                "code_commit": code_commit,
                "started_at": started_at,
                "finished_at": finished_at,
                "row_counts": json.dumps(row_counts),
                "config_snapshot": json.dumps(config_snapshot),
            },
        ).scalar_one()
    return int(run_id)


def create_dataset_version(
    engine: Engine,
    *,
    version_label: str,
    generation_run_id: int,
    observation_start_date: date,
    observation_end_date: date,
    schema_revision: str = "0002_feature_set_v2",
    label_definition_version: str = "d1-d5-v1",
    feature_schema_version: str | None = None,
    manifest: dict[str, Any] | None = None,
) -> int:
    """Create (or update) the dataset version row for a loaded dataset build."""
    with engine.begin() as connection:
        dataset_version_id = connection.execute(
            text(
                """
                INSERT INTO meta.dataset_versions (
                    version_label, generation_run_id, observation_start_date,
                    observation_end_date, schema_revision, label_definition_version,
                    feature_schema_version, manifest
                ) VALUES (
                    :version_label, :generation_run_id, :observation_start_date,
                    :observation_end_date, :schema_revision, :label_definition_version,
                    :feature_schema_version, CAST(:manifest AS jsonb)
                )
                ON CONFLICT (version_label) DO UPDATE SET
                    generation_run_id = EXCLUDED.generation_run_id,
                    observation_start_date = EXCLUDED.observation_start_date,
                    observation_end_date = EXCLUDED.observation_end_date,
                    schema_revision = EXCLUDED.schema_revision,
                    label_definition_version = EXCLUDED.label_definition_version,
                    feature_schema_version = EXCLUDED.feature_schema_version,
                    manifest = EXCLUDED.manifest
                RETURNING dataset_version_id
                """
            ),
            {
                "version_label": version_label,
                "generation_run_id": generation_run_id,
                "observation_start_date": observation_start_date,
                "observation_end_date": observation_end_date,
                "schema_revision": schema_revision,
                "label_definition_version": label_definition_version,
                "feature_schema_version": feature_schema_version,
                "manifest": json.dumps(manifest) if manifest is not None else None,
            },
        ).scalar_one()
    return int(dataset_version_id)

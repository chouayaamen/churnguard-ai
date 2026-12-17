"""Integration tests for Alembic migrations, schema shape, and health check."""

from __future__ import annotations

import json
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, create_engine, inspect, make_url, text
from sqlalchemy.exc import ProgrammingError

from churnguard.db.health import REQUIRED_SCHEMAS, check_database_health
from churnguard.db.health import main as health_main
from tests.integration.helpers import PROJECT_ROOT, make_alembic_config

EXPECTED_TABLES: dict[str, set[str]] = {
    "meta": {"data_sources", "generation_runs", "dataset_versions"},
    "core": {
        "plans",
        "plan_prices",
        "accounts",
        "account_users",
        "subscriptions",
        "subscription_periods",
        "subscription_events",
        "activity_events",
        "support_tickets",
        "invoices",
        "payment_attempts",
    },
    "analytics": {
        "account_usage_daily",
        "churn_episodes",
        "account_monthly_snapshots",
        "churn_labels",
    },
}

EXPECTED_INDEXES = {
    "ix_subscriptions_account_id",
    "ix_subscription_periods_subscription_start",
    "ix_subscription_events_subscription_occurred",
    "ix_activity_events_account_occurred",
    "ix_support_tickets_account_created",
    "ix_invoices_invoice_date",
    "ux_payment_attempts_one_success_per_invoice",
    "ix_payment_attempts_invoice_attempted",
    "ix_account_usage_daily_usage_date",
    "ix_churn_episodes_account_effective",
    "ix_account_monthly_snapshots_version_date",
    "ix_account_monthly_snapshots_account_date",
}

EXPECTED_EXCLUSION_CONSTRAINTS = {
    "ex_plan_prices_no_overlap",
    "ex_subscription_periods_no_overlap",
}


def test_head_revision_creates_expected_tables(migrated_engine: Engine) -> None:
    inspector = inspect(migrated_engine)
    for schema, expected in EXPECTED_TABLES.items():
        actual = set(inspector.get_table_names(schema=schema))
        assert actual == expected, f"unexpected tables in schema {schema}"

    with migrated_engine.connect() as connection:
        revision = connection.execute(
            text("SELECT version_num FROM public.alembic_version")
        ).scalar_one()
        has_btree_gist = connection.execute(
            text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'btree_gist')")
        ).scalar_one()

    assert revision == "0002_feature_set_v2"
    assert has_btree_gist is True


def test_expected_indexes_and_exclusion_constraints_exist(migrated_engine: Engine) -> None:
    with migrated_engine.connect() as connection:
        indexes = set(
            connection.execute(
                text("SELECT indexname FROM pg_indexes WHERE schemaname IN ('core', 'analytics')")
            ).scalars()
        )
        exclusions = set(
            connection.execute(
                text("SELECT conname FROM pg_constraint WHERE contype = 'x'")
            ).scalars()
        )

    assert EXPECTED_INDEXES.issubset(indexes)
    assert EXPECTED_EXCLUSION_CONSTRAINTS.issubset(exclusions)


def test_downgrade_base_and_reupgrade_on_temporary_database(
    test_database_url: str,
) -> None:
    """Verify the full upgrade -> downgrade -> upgrade cycle in a fresh database."""
    admin_url = make_url(test_database_url)
    admin_engine = create_engine(
        admin_url, isolation_level="AUTOCOMMIT", connect_args={"connect_timeout": 5}
    )
    temp_db_name = f"churnguard_mig_{uuid4().hex[:8]}_test"
    try:
        with admin_engine.connect() as connection:
            try:
                connection.execute(text(f'CREATE DATABASE "{temp_db_name}"'))
            except ProgrammingError as exc:  # insufficient privilege
                pytest.skip(f"Test role cannot create temporary databases: {exc.orig}")
    except Exception:
        admin_engine.dispose()
        raise

    temp_url = admin_url.set(database=temp_db_name).render_as_string(hide_password=False)
    temp_engine = create_engine(temp_url)
    try:
        config = make_alembic_config(temp_url)
        command.upgrade(config, "head")
        assert set(inspect(temp_engine).get_table_names(schema="core")) == EXPECTED_TABLES["core"]

        command.downgrade(config, "base")
        inspector = inspect(temp_engine)
        for schema in EXPECTED_TABLES:
            assert inspector.get_table_names(schema=schema) == []
        assert inspector.get_table_names(schema="public") == ["alembic_version"]

        command.upgrade(config, "head")
        with temp_engine.connect() as connection:
            revision = connection.execute(
                text("SELECT version_num FROM public.alembic_version")
            ).scalar_one()
        assert revision == "0002_feature_set_v2"
        for schema, expected in EXPECTED_TABLES.items():
            assert set(inspect(temp_engine).get_table_names(schema=schema)) == expected
    finally:
        temp_engine.dispose()
        with admin_engine.connect() as connection:
            connection.execute(text(f'DROP DATABASE IF EXISTS "{temp_db_name}" WITH (FORCE)'))
        admin_engine.dispose()


def test_health_check_reports_migrated_database(
    migrated_engine: Engine, test_database_url: str
) -> None:
    head = ScriptDirectory.from_config(make_alembic_config(test_database_url)).get_current_head()
    health = check_database_health(migrated_engine)

    assert health.ok is True
    assert health.error is None
    assert health.database == make_url(test_database_url).database
    assert health.server_version
    assert health.alembic_revision == head == "0002_feature_set_v2"
    assert set(health.schemas) == set(REQUIRED_SCHEMAS)
    assert health.migrations_applied is True


def test_health_check_reports_unreachable_database() -> None:
    engine = create_engine(
        "postgresql+psycopg://nobody:wrong@127.0.0.1:1/nope",
        connect_args={"connect_timeout": 1},
    )
    try:
        health = check_database_health(engine)
    finally:
        engine.dispose()

    assert health.ok is False
    assert health.migrations_applied is False
    assert health.error is not None
    assert "wrong" not in health.error


def test_health_cli_prints_json_and_exits_zero(
    migrated_engine: Engine,
    test_database_url: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    from churnguard.config import get_settings

    get_settings.cache_clear()
    try:
        exit_code = health_main(["--json"])
    finally:
        get_settings.cache_clear()

    payload = json.loads(capsys.readouterr().out)
    assert exit_code == 0
    assert payload["ok"] is True
    assert payload["migrations_applied"] is True
    assert payload["alembic_revision"] == "0002_feature_set_v2"
    assert set(payload["schemas"]) == set(REQUIRED_SCHEMAS)


def test_migration_script_location_is_expected() -> None:
    config = make_alembic_config("postgresql+psycopg://unused:unused@localhost:5432/unused")
    script_location = Path(config.get_main_option("script_location") or "")
    assert script_location == PROJECT_ROOT / "database" / "migrations"

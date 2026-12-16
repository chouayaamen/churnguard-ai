"""Integration tests for idempotent reference-data seeding."""

from __future__ import annotations

import json
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.engine import Connection

from churnguard.db.catalog import CatalogConfig, CatalogConfigError, load_catalog_config
from churnguard.db.seed import DATA_SOURCES, SeedSummary, seed_reference_data
from churnguard.db.seed import main as seed_main
from tests.integration.helpers import PROJECT_ROOT

pytestmark = pytest.mark.integration

CATALOG_PATH = PROJECT_ROOT / "config" / "catalog.yaml"

EXPECTED_PRICES: dict[tuple[str, str], tuple[Decimal, int, Decimal]] = {
    ("starter", "monthly"): (Decimal("49.00"), 1, Decimal("49.00")),
    ("starter", "annual"): (Decimal("490.00"), 12, Decimal("40.83")),
    ("professional", "monthly"): (Decimal("199.00"), 1, Decimal("199.00")),
    ("professional", "annual"): (Decimal("1990.00"), 12, Decimal("165.83")),
    ("enterprise", "monthly"): (Decimal("799.00"), 1, Decimal("799.00")),
    ("enterprise", "annual"): (Decimal("7990.00"), 12, Decimal("665.83")),
}


def _expected_summary(catalog: CatalogConfig) -> SeedSummary:
    return SeedSummary(
        sources=len(DATA_SOURCES),
        plans=len(catalog.plans),
        plan_prices=sum(len(plan.prices) for plan in catalog.plans),
    )


def test_seed_populates_sources_plans_and_prices(db_connection: Connection) -> None:
    catalog = load_catalog_config(CATALOG_PATH)

    summary = seed_reference_data(db_connection, catalog)

    assert summary == _expected_summary(catalog)
    assert summary == SeedSummary(sources=2, plans=3, plan_prices=6)

    sources = set(
        db_connection.execute(
            text("SELECT source_name FROM meta.data_sources WHERE source_name = ANY(:names)"),
            {"names": [name for name, _, _ in DATA_SOURCES]},
        ).scalars()
    )
    assert sources == {name for name, _, _ in DATA_SOURCES}

    rows = db_connection.execute(
        text(
            """
            SELECT p.plan_code, p.max_users, pp.billing_cycle, pp.billing_period_months,
                   pp.price_amount, pp.currency, pp.effective_from, pp.effective_to
            FROM core.plans AS p
            JOIN core.plan_prices AS pp USING (plan_id)
            ORDER BY p.plan_code, pp.billing_cycle
            """
        )
    ).all()
    assert len(rows) == 6
    for row in rows:
        key = (row.plan_code, row.billing_cycle)
        expected_amount, expected_months, expected_mrr = EXPECTED_PRICES[key]
        assert row.price_amount == expected_amount
        assert row.billing_period_months == expected_months
        assert row.currency == "USD"
        assert row.effective_from.isoformat() == "2020-01-01"
        assert row.effective_to is None
        computed_mrr = (row.price_amount / Decimal(row.billing_period_months)).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        assert computed_mrr == expected_mrr


def test_seed_is_idempotent_and_updates_in_place(db_connection: Connection) -> None:
    catalog = load_catalog_config(CATALOG_PATH)

    first = seed_reference_data(db_connection, catalog)
    second = seed_reference_data(db_connection, catalog)
    assert first == second == _expected_summary(catalog)

    plan_count = db_connection.execute(text("SELECT count(*) FROM core.plans")).scalar_one()
    price_count = db_connection.execute(text("SELECT count(*) FROM core.plan_prices")).scalar_one()
    assert plan_count == 3
    assert price_count == 6

    # Catalog edits are applied in place rather than duplicating rows.
    edited_catalog = CatalogConfig.model_validate(
        {
            **catalog.model_dump(),
            "plans": [
                {**catalog.plans[0].model_dump(), "plan_name": "Starter Updated"},
                *[plan.model_dump() for plan in catalog.plans[1:]],
            ],
        }
    )
    seed_reference_data(db_connection, edited_catalog)

    plan_name = db_connection.execute(
        text("SELECT plan_name FROM core.plans WHERE plan_code = 'starter'")
    ).scalar_one()
    assert plan_name == "Starter Updated"
    assert db_connection.execute(text("SELECT count(*) FROM core.plans")).scalar_one() == 3


def test_seed_cli_prints_json_summary(
    migrated_engine: Engine,
    test_database_url: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv("DATABASE_URL", test_database_url)

    exit_code = seed_main(["--json", "--catalog", str(CATALOG_PATH)])

    payload = json.loads(capsys.readouterr().out)
    assert exit_code == 0
    assert payload == {"sources": 2, "plans": 3, "plan_prices": 6}


def test_seed_cli_reports_invalid_catalog_without_connecting(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    missing = tmp_path / "missing.yaml"

    exit_code = seed_main(["--catalog", str(missing)])

    assert exit_code == 2
    assert "Cannot read catalog config" in capsys.readouterr().err
    assert issubclass(CatalogConfigError, ValueError)

"""Idempotent reference-data seeding (data sources, plans, plan prices).

Run from the command line with ``uv run churnguard-db-seed`` or
``python -m churnguard.db.seed``. Existing rows are updated in place using
natural keys, so the command is safe to re-run after changing the catalog.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from pathlib import Path

from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import SQLAlchemyError

from churnguard.config import Settings
from churnguard.db.catalog import CatalogConfig, CatalogConfigError, load_catalog_config
from churnguard.db.engine import create_db_engine

DEFAULT_CATALOG_PATH = Path("config/catalog.yaml")

# Managed provenance rows. These names are stable natural keys.
DATA_SOURCES: tuple[tuple[str, str, str], ...] = (
    (
        "insightflow_synthetic_generator",
        "synthetic",
        "InsightFlow synthetic accounts, subscriptions, activity, billing, and support "
        "records produced by the ChurnGuard generator. All rows are fictional.",
    ),
    (
        "plan_catalog_config",
        "manual_config",
        "Baseline InsightFlow plans and price book seeded from config/catalog.yaml.",
    ),
)


@dataclass(frozen=True)
class SeedSummary:
    """Counts of managed reference rows upserted by a seed run."""

    sources: int
    plans: int
    plan_prices: int

    def to_dict(self) -> dict[str, int]:
        """Return a plain dict for logging or JSON output."""
        return asdict(self)


def _seed_in_connection(connection: Connection, catalog: CatalogConfig) -> SeedSummary:
    for source_name, source_type, description in DATA_SOURCES:
        connection.execute(
            text(
                """
                INSERT INTO meta.data_sources (source_name, source_type, description)
                VALUES (:source_name, :source_type, :description)
                ON CONFLICT (source_name) DO UPDATE SET
                    source_type = EXCLUDED.source_type,
                    description = EXCLUDED.description
                """
            ),
            {
                "source_name": source_name,
                "source_type": source_type,
                "description": description,
            },
        )

    price_count = 0
    for plan in catalog.plans:
        plan_id = connection.execute(
            text(
                """
                INSERT INTO core.plans (plan_code, plan_name, max_users, features, is_active)
                VALUES (:plan_code, :plan_name, :max_users, CAST(:features AS jsonb), TRUE)
                ON CONFLICT (plan_code) DO UPDATE SET
                    plan_name = EXCLUDED.plan_name,
                    max_users = EXCLUDED.max_users,
                    features = EXCLUDED.features,
                    is_active = TRUE
                RETURNING plan_id
                """
            ),
            {
                "plan_code": plan.plan_code,
                "plan_name": plan.plan_name,
                "max_users": plan.max_users,
                "features": json.dumps(plan.features),
            },
        ).scalar_one()

        for price in plan.prices:
            connection.execute(
                text(
                    """
                    INSERT INTO core.plan_prices (
                        plan_id,
                        billing_cycle,
                        billing_period_months,
                        price_amount,
                        currency,
                        effective_from,
                        effective_to
                    )
                    VALUES (
                        :plan_id,
                        :billing_cycle,
                        :billing_period_months,
                        :price_amount,
                        :currency,
                        :effective_from,
                        :effective_to
                    )
                    ON CONFLICT (plan_id, billing_cycle, effective_from) DO UPDATE SET
                        billing_period_months = EXCLUDED.billing_period_months,
                        price_amount = EXCLUDED.price_amount,
                        currency = EXCLUDED.currency,
                        effective_to = EXCLUDED.effective_to
                    """
                ),
                {
                    "plan_id": plan_id,
                    "billing_cycle": price.billing_cycle,
                    "billing_period_months": price.billing_period_months,
                    "price_amount": price.amount,
                    "currency": catalog.currency,
                    "effective_from": price.effective_from,
                    "effective_to": price.effective_to,
                },
            )
            price_count += 1

    return SeedSummary(sources=len(DATA_SOURCES), plans=len(catalog.plans), plan_prices=price_count)


def seed_reference_data(target: Engine | Connection, catalog: CatalogConfig) -> SeedSummary:
    """Upsert data sources, plans, and plan prices.

    Args:
        target: An :class:`Engine` (a transaction is opened and committed) or an
            open :class:`Connection` (the caller's transaction is used, which
            lets tests roll the seed back).
        catalog: Validated catalog configuration.

    Returns:
        Counts of managed rows upserted.
    """
    if isinstance(target, Engine):
        with target.begin() as connection:
            return _seed_in_connection(connection, catalog)
    return _seed_in_connection(target, catalog)


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for reference-data seeding."""
    parser = argparse.ArgumentParser(
        prog="churnguard-db-seed",
        description="Seed InsightFlow data sources, plans, and plan prices.",
    )
    parser.add_argument(
        "--catalog",
        type=Path,
        default=DEFAULT_CATALOG_PATH,
        help=f"Path to the catalog YAML file (default: {DEFAULT_CATALOG_PATH}).",
    )
    parser.add_argument("--json", action="store_true", help="Print the summary as JSON.")
    args = parser.parse_args(argv)

    try:
        catalog = load_catalog_config(args.catalog)
    except CatalogConfigError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    try:
        settings = Settings()
    except ValidationError as exc:
        print(f"Invalid database configuration:\n{exc}", file=sys.stderr)
        return 2

    engine = create_db_engine(settings)
    try:
        summary = seed_reference_data(engine, catalog)
    except SQLAlchemyError as exc:
        cause = getattr(exc, "orig", None) or exc
        print(f"Seeding failed: {exc.__class__.__name__}: {cause}", file=sys.stderr)
        return 1
    finally:
        engine.dispose()

    if args.json:
        print(json.dumps(summary.to_dict()))
    else:
        print(
            "Reference data seeded: "
            f"{summary.sources} data sources, {summary.plans} plans, "
            f"{summary.plan_prices} prices."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Database connectivity and migration health check.

Run from the command line with ``uv run churnguard-db-health`` or
``python -m churnguard.db.health``. Exit codes: 0 = healthy and migrated,
1 = connected but migrations are missing/incomplete or connection failed,
2 = application configuration is invalid.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from dataclasses import asdict, dataclass

from pydantic import ValidationError
from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError

from churnguard.config import Settings
from churnguard.db.engine import create_db_engine

REQUIRED_SCHEMAS: tuple[str, ...] = ("analytics", "core", "meta")


@dataclass(frozen=True)
class DatabaseHealth:
    """Result of a database health check."""

    ok: bool
    database: str | None
    server_version: str | None
    alembic_revision: str | None
    schemas: tuple[str, ...]
    error: str | None = None

    @property
    def migrations_applied(self) -> bool:
        """True when the Schema v1 schemas and an Alembic revision are present."""
        return set(REQUIRED_SCHEMAS).issubset(self.schemas) and self.alembic_revision is not None

    def to_dict(self) -> dict[str, object]:
        """Return a JSON-serializable representation."""
        payload = asdict(self)
        payload["schemas"] = list(self.schemas)
        payload["migrations_applied"] = self.migrations_applied
        return payload


def _summarize_error(exc: SQLAlchemyError) -> str:
    cause = getattr(exc, "orig", None) or exc
    first_line = str(cause).splitlines()[0] if str(cause) else type(exc).__name__
    return f"{type(exc).__name__}: {first_line}"


def check_database_health(engine: Engine) -> DatabaseHealth:
    """Check connectivity, server version, schemas, and current migration revision.

    Connection errors are reported as ``ok=False`` rather than raised so the
    check is safe to use from CLIs and readiness probes.
    """
    try:
        with engine.connect() as connection:
            database, server_version = connection.execute(
                text("SELECT current_database(), current_setting('server_version')")
            ).one()
            schemas = tuple(
                connection.execute(
                    text(
                        "SELECT schema_name FROM information_schema.schemata "
                        "WHERE schema_name = ANY(:required) ORDER BY schema_name"
                    ),
                    {"required": list(REQUIRED_SCHEMAS)},
                ).scalars()
            )
            has_version_table = bool(
                connection.execute(
                    text("SELECT to_regclass('public.alembic_version') IS NOT NULL")
                ).scalar_one()
            )
            revision: str | None = None
            if has_version_table:
                revision = connection.execute(
                    text("SELECT version_num FROM public.alembic_version LIMIT 1")
                ).scalar_one_or_none()
    except SQLAlchemyError as exc:
        return DatabaseHealth(
            ok=False,
            database=None,
            server_version=None,
            alembic_revision=None,
            schemas=(),
            error=_summarize_error(exc),
        )
    return DatabaseHealth(
        ok=True,
        database=str(database),
        server_version=str(server_version),
        alembic_revision=str(revision) if revision is not None else None,
        schemas=schemas,
    )


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for the database health check."""
    parser = argparse.ArgumentParser(
        prog="churnguard-db-health",
        description="Check PostgreSQL connectivity and ChurnGuard AI schema migrations.",
    )
    parser.add_argument("--json", action="store_true", help="Print the report as JSON.")
    args = parser.parse_args(argv)

    try:
        settings = Settings()
    except ValidationError as exc:
        print(f"Invalid database configuration:\n{exc}", file=sys.stderr)
        return 2

    engine = create_db_engine(settings)
    try:
        health = check_database_health(engine)
    finally:
        engine.dispose()

    if args.json:
        print(json.dumps(health.to_dict(), indent=2))
    elif not health.ok:
        print(f"Database health check FAILED: {health.error}")
    else:
        state = "applied" if health.migrations_applied else "NOT applied or incomplete"
        print(f"Database: {health.database}")
        print(f"PostgreSQL version: {health.server_version}")
        print(f"Alembic revision: {health.alembic_revision or 'none'}")
        print(f"Schemas present: {', '.join(health.schemas) or 'none'}")
        print(f"Migrations: {state}")

    return 0 if health.ok and health.migrations_applied else 1


if __name__ == "__main__":
    raise SystemExit(main())

"""Fixtures for PostgreSQL integration tests.

Integration tests run only when ``TEST_DATABASE_URL`` points to a disposable
test database whose name ends with ``_test``. This guard prevents tests from
dropping schemas in a development or production database.
"""

from __future__ import annotations

import os
from collections.abc import Iterator

import pytest
from alembic import command
from sqlalchemy import Engine, create_engine, make_url, text
from sqlalchemy.engine import Connection

from tests.integration.helpers import make_alembic_config


@pytest.fixture(scope="session")
def test_database_url() -> str:
    """Return the validated test database URL, or skip if not configured."""
    raw_url = os.environ.get("TEST_DATABASE_URL", "").strip()
    if not raw_url:
        pytest.skip(
            "TEST_DATABASE_URL is not set; skipping PostgreSQL integration tests. "
            "Point it at a disposable database whose name ends with '_test'."
        )
    url = make_url(raw_url)
    database = url.database or ""
    if not database.endswith("_test"):
        pytest.fail(
            "TEST_DATABASE_URL must name a disposable database ending with '_test' "
            f"(got database {database!r}); refusing to modify a non-test database."
        )
    return raw_url


@pytest.fixture(scope="session")
def migrated_engine(test_database_url: str) -> Iterator[Engine]:
    """Drop ChurnGuard schemas in the test database, then migrate to head."""
    engine = create_engine(test_database_url, pool_pre_ping=True)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA IF EXISTS analytics CASCADE"))
        connection.execute(text("DROP SCHEMA IF EXISTS core CASCADE"))
        connection.execute(text("DROP SCHEMA IF EXISTS meta CASCADE"))
        connection.execute(text("DROP TABLE IF EXISTS public.alembic_version"))
    command.upgrade(make_alembic_config(test_database_url), "head")
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def db_connection(migrated_engine: Engine) -> Iterator[Connection]:
    """A connection inside an outer transaction that is rolled back after each test."""
    with migrated_engine.connect() as connection:
        transaction = connection.begin()
        try:
            yield connection
        finally:
            transaction.rollback()

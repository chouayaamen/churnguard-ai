"""Integration tests for the PostgreSQL dataset loader and generation CLI."""

from __future__ import annotations

import json
from collections.abc import Iterator
from dataclasses import replace
from datetime import date
from pathlib import Path
from uuid import uuid4

import pytest
import yaml
from alembic import command
from sqlalchemy import Engine, create_engine, make_url, text
from sqlalchemy.exc import ProgrammingError

from churnguard.config import GenerationConfig, load_generation_config
from churnguard.db.catalog import CatalogConfig, load_catalog_config
from churnguard.db.seed import seed_reference_data
from churnguard.generation.chunked import run_chunked_generation_pipeline
from churnguard.generation.cli import main as generate_main
from churnguard.generation.generator import generate_dataset
from churnguard.generation.pipeline import run_generation_pipeline
from churnguard.generation.records import GeneratedDataset
from churnguard.ingestion.loader import LoaderError, load_generated_dataset
from tests.integration.helpers import PROJECT_ROOT, make_alembic_config

pytestmark = pytest.mark.integration

CATALOG_PATH = PROJECT_ROOT / "config" / "catalog.yaml"
PROTOTYPE_CONFIG_PATH = PROJECT_ROOT / "config" / "generation.prototype.yaml"


@pytest.fixture(scope="module")
def catalog() -> CatalogConfig:
    return load_catalog_config(CATALOG_PATH)


@pytest.fixture(scope="module")
def small_config() -> GenerationConfig:
    base = load_generation_config(PROTOTYPE_CONFIG_PATH)
    return base.model_copy(
        deep=True,
        update={
            "account_count": 60,
            "history_months": 4,
            "observation_start_date": base.observation_start_date,
            "observation_end_date": date(2023, 4, 30),
        },
    )


@pytest.fixture(scope="module")
def small_dataset(small_config: GenerationConfig, catalog: CatalogConfig) -> GeneratedDataset:
    return generate_dataset(small_config, catalog)


@pytest.fixture
def isolated_db_url(test_database_url: str) -> Iterator[str]:
    """Create a fresh temporary database for one loader test and drop it after."""
    admin_url = make_url(test_database_url)
    admin_engine = create_engine(
        admin_url, isolation_level="AUTOCOMMIT", connect_args={"connect_timeout": 5}
    )
    db_name = f"churnguard_loader_{uuid4().hex[:8]}_test"
    try:
        with admin_engine.connect() as connection:
            try:
                connection.execute(text(f'CREATE DATABASE "{db_name}"'))
            except ProgrammingError as exc:
                pytest.skip(f"Test role cannot create temporary databases: {exc.orig}")
    except Exception:
        admin_engine.dispose()
        raise
    url = admin_url.set(database=db_name).render_as_string(hide_password=False)
    try:
        yield url
    finally:
        with admin_engine.connect() as connection:
            connection.execute(text(f'DROP DATABASE IF EXISTS "{db_name}" WITH (FORCE)'))
        admin_engine.dispose()


@pytest.fixture
def isolated_engine(isolated_db_url: str, catalog: CatalogConfig) -> Iterator[Engine]:
    """Migrated and seeded temporary database engine."""
    command.upgrade(make_alembic_config(isolated_db_url), "head")
    engine = create_engine(isolated_db_url, pool_pre_ping=True)
    seed_reference_data(engine, catalog)
    try:
        yield engine
    finally:
        engine.dispose()


def _count(engine: Engine, schema: str, table: str) -> int:
    with engine.connect() as connection:
        value = connection.execute(text(f"SELECT count(*) FROM {schema}.{table}")).scalar_one()
    return int(value)


def test_load_inserts_all_rows_and_records_generation_run(
    isolated_engine: Engine,
    small_dataset: GeneratedDataset,
) -> None:
    summary = load_generated_dataset(isolated_engine, small_dataset, batch_size=500)

    assert summary.row_counts == small_dataset.row_counts()
    assert summary.duration_seconds >= 0
    assert summary.table_sizes_bytes["activity_events"] > 0
    for table, expected in small_dataset.row_counts().items():
        assert _count(isolated_engine, "core", table) == expected, table

    with isolated_engine.connect() as connection:
        run = connection.execute(
            text(
                "SELECT seed, config_hash, generator_version, status, row_counts, config_snapshot "
                "FROM meta.generation_runs WHERE generation_run_id = :run_id"
            ),
            {"run_id": summary.generation_run_id},
        ).one()
    assert run.seed == 42
    assert run.config_hash == small_dataset.config_hash
    assert run.generator_version == small_dataset.generator_version
    assert run.status == "succeeded"
    assert run.row_counts == small_dataset.row_counts()
    assert run.config_snapshot["account_count"] == 60


def test_reload_replaces_generated_data_atomically(
    isolated_engine: Engine,
    small_dataset: GeneratedDataset,
) -> None:
    first = load_generated_dataset(isolated_engine, small_dataset)
    second = load_generated_dataset(isolated_engine, small_dataset)

    assert first.generation_run_id != second.generation_run_id
    assert first.row_counts == second.row_counts
    assert _count(isolated_engine, "core", "accounts") == len(small_dataset.accounts)
    assert _count(isolated_engine, "core", "activity_events") == len(small_dataset.activity_events)
    assert _count(isolated_engine, "meta", "generation_runs") == 2
    # Reference catalog rows are preserved across rebuilds.
    assert _count(isolated_engine, "core", "plans") == 3
    assert _count(isolated_engine, "core", "plan_prices") == 6


def test_identity_sequences_are_synchronized_after_explicit_id_load(
    isolated_engine: Engine,
    small_dataset: GeneratedDataset,
) -> None:
    load_generated_dataset(isolated_engine, small_dataset)
    max_id = max(account.account_id for account in small_dataset.accounts)

    with isolated_engine.begin() as connection:
        source_id = connection.execute(
            text(
                "SELECT source_id FROM meta.data_sources "
                "WHERE source_name = 'insightflow_synthetic_generator'"
            )
        ).scalar_one()
        new_id = connection.execute(
            text(
                """
                INSERT INTO core.accounts (
                    company_name, industry, company_size, country_code, created_at, source_id
                )
                VALUES ('Sequence Probe Ltd', 'technology', 'startup', 'US', now(), :source_id)
                RETURNING account_id
                """
            ),
            {"source_id": source_id},
        ).scalar_one()
    assert new_id > max_id


def test_chunked_pipeline_matches_full_generation_and_records_one_version(
    isolated_engine: Engine,
    small_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    outcome = run_chunked_generation_pipeline(
        small_config, catalog, engine=isolated_engine, chunk_size=25, batch_size=40
    )
    full = generate_dataset(small_config, catalog)
    report = outcome.report

    assert report["mode"] == "chunked_full"
    assert report["chunks"] == 3
    assert report["account_count"] == 60
    assert report["row_counts"] == full.row_counts()
    assert len(report["content_hash"]) == 64
    assert report["load"]["generation_run_id"] is not None
    assert _count(isolated_engine, "core", "accounts") == 60
    assert _count(isolated_engine, "core", "activity_events") == len(full.activity_events)
    assert _count(isolated_engine, "meta", "generation_runs") == 1
    assert _count(isolated_engine, "meta", "dataset_versions") == 1

    with isolated_engine.connect() as connection:
        version = connection.execute(
            text("SELECT dataset_version_id, version_label, manifest FROM meta.dataset_versions")
        ).one()
        assert version.dataset_version_id == report["load"]["dataset_version_id"]
        assert version.manifest["content_hash"] == report["content_hash"]
        assert version.manifest["row_counts"] == full.row_counts()
        distinct_accounts = connection.execute(
            text(
                "SELECT count(DISTINCT account_id), min(account_id), max(account_id) "
                "FROM core.accounts"
            )
        ).one()
    assert tuple(distinct_accounts) == (60, 1, 60)

    # Repeating the same chunked run replaces data and updates the same version label.
    again = run_chunked_generation_pipeline(
        small_config, catalog, engine=isolated_engine, chunk_size=17, batch_size=40
    )
    assert again.report["content_hash"] == report["content_hash"]
    assert again.report["row_counts"] == report["row_counts"]
    assert _count(isolated_engine, "core", "accounts") == 60
    assert _count(isolated_engine, "meta", "generation_runs") == 2
    assert _count(isolated_engine, "meta", "dataset_versions") == 1


def test_load_requires_seeded_reference_data(
    isolated_db_url: str,
    small_dataset: GeneratedDataset,
) -> None:
    command.upgrade(make_alembic_config(isolated_db_url), "head")
    engine = create_engine(isolated_db_url)
    try:
        with pytest.raises(LoaderError, match="run churnguard-db-seed first"):
            load_generated_dataset(engine, small_dataset)
    finally:
        engine.dispose()


def test_failed_load_rolls_back_and_preserves_previous_data(
    isolated_engine: Engine,
    small_dataset: GeneratedDataset,
) -> None:
    first = load_generated_dataset(isolated_engine, small_dataset)
    bad_period = replace(
        small_dataset.subscription_periods[0],
        price_ref=("starter", "monthly", date(1990, 1, 1)),
    )
    bad_dataset = replace(
        small_dataset,
        subscription_periods=[bad_period, *small_dataset.subscription_periods[1:]],
    )

    with pytest.raises(LoaderError, match="Price reference .* is missing from core.plan_prices"):
        load_generated_dataset(isolated_engine, bad_dataset)

    assert _count(isolated_engine, "core", "accounts") == len(small_dataset.accounts)
    assert _count(isolated_engine, "core", "activity_events") == len(small_dataset.activity_events)
    with isolated_engine.connect() as connection:
        run_ids = (
            connection.execute(text("SELECT generation_run_id FROM meta.generation_runs"))
            .scalars()
            .all()
        )
    assert run_ids == [first.generation_run_id]


def test_generation_pipeline_with_load_returns_report_and_summary(
    isolated_engine: Engine,
    small_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    outcome = run_generation_pipeline(
        small_config, catalog, load=True, engine=isolated_engine, batch_size=97
    )

    assert outcome.load_summary is not None
    report = outcome.report
    assert report["validation"] == {"passed": True, "errors": []}
    assert report["load"]["generation_run_id"] == outcome.load_summary.generation_run_id
    assert report["load"]["row_counts"] == outcome.dataset.row_counts()
    assert set(outcome.timings_seconds) == {"generation", "validation", "metrics", "load"}
    assert report["row_counts"]["accounts"] == 60
    assert _count(isolated_engine, "core", "accounts") == 60


def test_generate_cli_loads_dataset_and_writes_report(
    isolated_db_url: str,
    isolated_engine: Engine,
    small_config: GenerationConfig,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    config_path = tmp_path / "generation.yaml"
    config_path.write_text(
        yaml.safe_dump(small_config.model_dump(mode="json"), sort_keys=False),
        encoding="utf-8",
    )
    report_path = tmp_path / "reports" / "report.json"
    monkeypatch.setenv("DATABASE_URL", isolated_db_url)

    exit_code = generate_main(
        [
            "--config",
            str(config_path),
            "--catalog",
            str(CATALOG_PATH),
            "--report",
            str(report_path),
            "--json",
        ]
    )

    stdout_payload = json.loads(capsys.readouterr().out)
    file_payload = json.loads(report_path.read_text(encoding="utf-8"))
    assert exit_code == 0
    assert stdout_payload == file_payload
    assert file_payload["validation"]["passed"] is True
    assert file_payload["seed"] == 42
    assert file_payload["account_count"] == 60
    assert file_payload["load"]["generation_run_id"] >= 1
    assert _count(isolated_engine, "core", "accounts") == 60


def test_generate_cli_no_load_reports_without_database(
    small_config: GenerationConfig,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    for name in ("DATABASE_URL", "POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD"):
        monkeypatch.delenv(name, raising=False)
    config_path = tmp_path / "generation.yaml"
    config_path.write_text(
        yaml.safe_dump(small_config.model_dump(mode="json"), sort_keys=False),
        encoding="utf-8",
    )

    exit_code = generate_main(
        [
            "--config",
            str(config_path),
            "--catalog",
            str(CATALOG_PATH),
            "--no-load",
            "--json",
        ]
    )

    payload = json.loads(capsys.readouterr().out)
    assert exit_code == 0
    assert payload["validation"]["passed"] is True
    assert "load" not in payload
    assert payload["row_counts"]["accounts"] == 60

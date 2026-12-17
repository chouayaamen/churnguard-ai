"""Integration tests for analytics builders: usage daily, episodes, snapshots, labels."""

from __future__ import annotations

import json
from collections import defaultdict
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import uuid4

import pandas as pd
import pytest
from alembic import command
from sqlalchemy import Engine, create_engine, make_url, text
from sqlalchemy.exc import ProgrammingError

from churnguard.analytics import AnalyticsError, build_analytics, month_end_dates
from churnguard.analytics.cli import main as analytics_main
from churnguard.config import GenerationConfig, load_generation_config
from churnguard.db.catalog import CatalogConfig, load_catalog_config
from churnguard.db.seed import seed_reference_data
from churnguard.features.export import export_modeling_dataset
from churnguard.features.schema import DEFAULT_SPLIT_POLICY, MODEL_FEATURES, NON_FEATURE_COLUMNS
from churnguard.generation.analysis import derive_churn_episodes
from churnguard.generation.generator import generate_dataset
from churnguard.generation.records import GeneratedDataset
from churnguard.ingestion.loader import (
    LoaderError,
    create_dataset_version,
    load_generated_dataset,
    record_generation_run,
)
from tests.integration.helpers import PROJECT_ROOT, make_alembic_config

pytestmark = pytest.mark.integration

CATALOG_PATH = PROJECT_ROOT / "config" / "catalog.yaml"
PROTOTYPE_CONFIG_PATH = PROJECT_ROOT / "config" / "generation.prototype.yaml"


@pytest.fixture(scope="module")
def catalog() -> CatalogConfig:
    return load_catalog_config(CATALOG_PATH)


@pytest.fixture(scope="module")
def analytics_config() -> GenerationConfig:
    base = load_generation_config(PROTOTYPE_CONFIG_PATH)
    return base.model_copy(
        deep=True,
        update={
            "account_count": 120,
            "history_months": 4,
            "observation_start_date": base.observation_start_date,
            "observation_end_date": date(2023, 4, 30),
        },
    )


@pytest.fixture(scope="module")
def analytics_dataset(
    analytics_config: GenerationConfig, catalog: CatalogConfig
) -> GeneratedDataset:
    return generate_dataset(analytics_config, catalog)


@pytest.fixture
def isolated_db_url(test_database_url: str) -> Iterator[str]:
    admin_url = make_url(test_database_url)
    admin_engine = create_engine(
        admin_url, isolation_level="AUTOCOMMIT", connect_args={"connect_timeout": 5}
    )
    db_name = f"churnguard_analytics_{uuid4().hex[:8]}_test"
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
def analytics_engine(
    isolated_db_url: str,
    catalog: CatalogConfig,
    analytics_dataset: GeneratedDataset,
) -> Iterator[Engine]:
    command.upgrade(make_alembic_config(isolated_db_url), "head")
    engine = create_engine(isolated_db_url, pool_pre_ping=True)
    seed_reference_data(engine, catalog)
    load_summary = load_generated_dataset(engine, analytics_dataset, batch_size=500)
    assert load_summary.generation_run_id is not None
    create_dataset_version(
        engine,
        version_label="analytics-test-version",
        generation_run_id=load_summary.generation_run_id,
        observation_start_date=analytics_dataset.observation_start_date,
        observation_end_date=analytics_dataset.observation_end_date,
        manifest={"content_hash": analytics_dataset.content_hash()},
    )
    try:
        yield engine
    finally:
        engine.dispose()


def _fetch_snapshots(engine: Engine) -> list[dict[str, Any]]:
    with engine.connect() as connection:
        return [
            dict(row)
            for row in connection.execute(
                text("SELECT * FROM analytics.account_monthly_snapshots")
            ).mappings()
        ]


def _fetch_labels(engine: Engine) -> list[dict[str, Any]]:
    with engine.connect() as connection:
        return [
            dict(row)
            for row in connection.execute(text("SELECT * FROM analytics.churn_labels")).mappings()
        ]


def _periods_by_account(dataset: GeneratedDataset) -> dict[int, list[Any]]:
    sub_account = {s.subscription_id: s.account_id for s in dataset.subscriptions}
    grouped: dict[int, list[Any]] = defaultdict(list)
    for period in dataset.subscription_periods:
        grouped[sub_account[period.subscription_id]].append(period)
    return grouped


def test_build_analytics_matches_independent_episode_snapshot_and_label_rules(
    analytics_engine: Engine,
    analytics_dataset: GeneratedDataset,
    analytics_config: GenerationConfig,
) -> None:
    summary = build_analytics(analytics_engine)
    dataset = analytics_dataset
    episodes = derive_churn_episodes(dataset)

    assert summary.churn_episodes == len(episodes)
    assert summary.feature_schema_version == "v2"
    with analytics_engine.connect() as connection:
        episode_rows = connection.execute(
            text(
                "SELECT subscription_id, account_id, effective_churn_date, churn_type, "
                "primary_reason FROM analytics.churn_episodes ORDER BY subscription_id"
            )
        ).all()
    assert [
        (r.subscription_id, r.account_id, r.effective_churn_date, r.churn_type, r.primary_reason)
        for r in episode_rows
    ] == [
        (e.subscription_id, e.account_id, e.effective_churn_date, e.churn_type, e.primary_reason)
        for e in sorted(episodes, key=lambda item: item.subscription_id)
    ]

    # Independent expected snapshots: month-end dates, active accounts only.
    obs_end = dataset.observation_end_date
    snapshot_dates = month_end_dates(dataset.observation_start_date, obs_end)
    periods_by_account = _periods_by_account(dataset)
    expected_snapshots: set[tuple[int, date]] = set()
    for snapshot_date in snapshot_dates:
        for account in dataset.accounts:
            if account.created_at.date() > snapshot_date:
                continue
            active_periods = [
                p
                for p in periods_by_account.get(account.account_id, [])
                if p.start_date <= snapshot_date < p.end_date
            ]
            if active_periods:
                expected_snapshots.add((account.account_id, snapshot_date))

    snapshots = _fetch_snapshots(analytics_engine)
    assert len(snapshots) == len(expected_snapshots) == summary.snapshots
    assert {
        (int(row["account_id"]), row["snapshot_date"]) for row in snapshots
    } == expected_snapshots

    # Independent expected labels from churn episodes + observation end.
    churn_dates: dict[int, list[date]] = defaultdict(list)
    for episode in episodes:
        churn_dates[episode.account_id].append(episode.effective_churn_date)
    labels = {(int(row["snapshot_id"])): row for row in _fetch_labels(analytics_engine)}
    assert len(labels) == len(snapshots) == summary.labels_total
    positives = negatives = censored = 0
    for snapshot in snapshots:
        snapshot_id = int(snapshot["snapshot_id"])
        snapshot_date = snapshot["snapshot_date"]
        assert isinstance(snapshot_date, date)
        account_id = int(snapshot["account_id"])
        window_end = snapshot_date + timedelta(days=60)
        in_window = sorted(
            churn_date
            for churn_date in churn_dates.get(account_id, [])
            if snapshot_date < churn_date <= window_end
        )
        if in_window:
            expected_status = "positive"
            expected_flag: bool | None = True
            expected_date: date | None = in_window[0]
            positives += 1
        elif window_end <= obs_end:
            expected_status = "negative"
            expected_flag = False
            expected_date = None
            negatives += 1
        else:
            expected_status = "censored"
            expected_flag = None
            expected_date = None
            censored += 1
        label = labels[snapshot_id]
        assert label["label_status"] == expected_status
        assert label["churn_within_horizon"] is expected_flag
        assert label["target_churn_date"] == expected_date
        assert label["horizon_days"] == 60
        if expected_status == "positive":
            assert snapshot_date < label["target_churn_date"] <= window_end

    assert (summary.labels_positive, summary.labels_negative, summary.labels_censored) == (
        positives,
        negatives,
        censored,
    )
    assert positives > 0
    assert negatives > 0
    assert censored > 0


def _in_window(snapshot_date: date, day: date, days: int) -> bool:
    return snapshot_date - timedelta(days=days) < day <= snapshot_date


def test_snapshot_features_match_as_of_1_computation(
    analytics_engine: Engine,
    analytics_dataset: GeneratedDataset,
    catalog: CatalogConfig,
) -> None:
    build_analytics(analytics_engine)
    dataset = analytics_dataset
    snapshots = _fetch_snapshots(analytics_engine)
    assert snapshots

    sub_account = {s.subscription_id: s.account_id for s in dataset.subscriptions}
    attempts_by_invoice: dict[int, list[Any]] = defaultdict(list)
    for attempt in dataset.payment_attempts:
        attempts_by_invoice[attempt.invoice_id].append(attempt)
    period_subscription = {p.period_id: p.subscription_id for p in dataset.subscription_periods}
    sub_events_by_account: dict[int, list[Any]] = defaultdict(list)
    for event in dataset.subscription_events:
        sub_id = event.subscription_id
        sub_events_by_account[sub_account[sub_id]].append(event)

    events_by_account: dict[int, list[Any]] = defaultdict(list)
    for activity_row in dataset.activity_events:
        events_by_account[activity_row.account_id].append(activity_row)
    tickets_by_account: dict[int, list[Any]] = defaultdict(list)
    for ticket in dataset.support_tickets:
        tickets_by_account[ticket.account_id].append(ticket)
    failed_attempts_by_account: dict[int, list[date]] = defaultdict(list)
    successful_attempts_by_account: dict[int, list[date]] = defaultdict(list)
    for invoice in dataset.invoices:
        account_id = sub_account[period_subscription[invoice.period_id]]
        for attempt in attempts_by_invoice.get(invoice.invoice_id, []):
            target = (
                failed_attempts_by_account
                if attempt.outcome == "failed"
                else successful_attempts_by_account
            )
            target[account_id].append(attempt.attempted_at.date())

    accounts = {a.account_id: a for a in dataset.accounts}

    # MRR change is derived per account across consecutive snapshots.
    by_account: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for snapshot in snapshots:
        by_account[int(snapshot["account_id"])].append(snapshot)

    for account_id, account_snapshots in by_account.items():
        account_snapshots.sort(key=lambda row: row["snapshot_date"])
        previous_date: date | None = None
        previous_mrr: Decimal | None = None
        for snapshot in account_snapshots:
            snapshot_date = snapshot["snapshot_date"]
            assert isinstance(snapshot_date, date)
            # Resolve the covering period for this active subscription/date.
            covering = next(
                p
                for p in dataset.subscription_periods
                if p.subscription_id == int(snapshot["subscription_id"])
                and p.start_date <= snapshot_date < p.end_date
            )
            price = catalog.find_price_by_ref(*covering.price_ref)
            assert price is not None
            expected_mrr = price.monthly_recurring_revenue
            assert snapshot["mrr"] == expected_mrr
            assert snapshot["billing_cycle"] == covering.price_ref[1]
            assert (
                snapshot["tenure_days"]
                == (snapshot_date - accounts[account_id].created_at.date()).days
            )
            assert snapshot["days_to_renewal"] == (covering.end_date - snapshot_date).days
            if previous_date is not None and previous_date >= snapshot_date - timedelta(days=35):
                assert snapshot["mrr_change_30d"] == expected_mrr - (previous_mrr or Decimal("0"))
            else:
                assert snapshot["mrr_change_30d"] is None
            previous_date, previous_mrr = snapshot_date, expected_mrr

            account_events = events_by_account.get(account_id, [])
            windows = {
                n: [
                    event
                    for event in account_events
                    if _in_window(snapshot_date, event.occurred_at.date(), n)
                ]
                for n in (30, 60, 90)
            }
            assert snapshot["logins_30d"] == sum(1 for e in windows[30] if e.event_type == "login")
            assert snapshot["logins_60d"] == sum(1 for e in windows[60] if e.event_type == "login")
            assert snapshot["logins_90d"] == sum(1 for e in windows[90] if e.event_type == "login")
            assert snapshot["events_30d"] == len(windows[30])
            for n in (30, 60, 90):
                assert snapshot[f"active_days_{n}d"] == len(
                    {e.occurred_at.date() for e in windows[n]}
                )
            assert snapshot["active_users_30d"] == len(
                {e.user_id for e in windows[30] if e.user_id is not None}
            )
            assert snapshot["feature_adoption_count"] == len({e.event_type for e in windows[90]})
            prior_dates = [
                e.occurred_at.date()
                for e in account_events
                if e.occurred_at.date() <= snapshot_date
            ]
            expected_last_activity = max(prior_dates) if prior_dates else None
            assert snapshot["last_activity_date"] == expected_last_activity

            account_tickets = tickets_by_account.get(account_id, [])
            tickets_30 = [
                t for t in account_tickets if _in_window(snapshot_date, t.created_at.date(), 30)
            ]
            assert snapshot["support_tickets_30d"] == len(tickets_30)
            assert snapshot["high_priority_tickets_30d"] == sum(
                1 for t in tickets_30 if t.priority in ("high", "urgent")
            )
            assert snapshot["unresolved_tickets_at_snapshot"] == sum(
                1
                for t in account_tickets
                if t.created_at.date() <= snapshot_date
                and (t.resolved_at is None or t.resolved_at.date() > snapshot_date)
            )
            resolved_90 = [
                t
                for t in account_tickets
                if _in_window(snapshot_date, t.created_at.date(), 90)
                and t.resolved_at is not None
                and t.resolved_at.date() <= snapshot_date
            ]
            if resolved_90:
                expected_avg = sum(
                    (t.resolved_at - t.created_at).total_seconds() / 3600.0 for t in resolved_90
                ) / len(resolved_90)
                assert float(snapshot["avg_resolution_hours_90d"]) == pytest.approx(
                    expected_avg, abs=0.02
                )
            else:
                assert snapshot["avg_resolution_hours_90d"] is None
            failed_dates = failed_attempts_by_account.get(account_id, [])
            assert snapshot["failed_payments_90d"] == sum(
                1 for day in failed_dates if _in_window(snapshot_date, day, 90)
            )
            success_dates = [
                day
                for day in successful_attempts_by_account.get(account_id, [])
                if day <= snapshot_date
            ]
            if success_dates:
                assert (
                    snapshot["days_since_last_successful_payment"]
                    == (snapshot_date - max(success_dates)).days
                )
            else:
                assert snapshot["days_since_last_successful_payment"] is None
            assert snapshot["plan_changes_90d"] == sum(
                1
                for e in sub_events_by_account.get(account_id, [])
                if e.event_type in ("upgraded", "downgraded")
                and _in_window(snapshot_date, e.occurred_at.date(), 90)
            )


def test_build_is_idempotent_and_records_version_metadata(
    analytics_engine: Engine,
) -> None:
    first = build_analytics(analytics_engine)
    second = build_analytics(analytics_engine)

    assert (first.snapshots, first.labels_total, first.churn_episodes) == (
        second.snapshots,
        second.labels_total,
        second.churn_episodes,
    )
    assert (first.labels_positive, first.labels_negative, first.labels_censored) == (
        second.labels_positive,
        second.labels_negative,
        second.labels_censored,
    )
    with analytics_engine.connect() as connection:
        version = connection.execute(
            text(
                "SELECT feature_schema_version, manifest->>'feature_schema_version' "
                "FROM meta.dataset_versions"
            )
        ).one()
    assert version[0] == "v2"
    assert version[1] == "v2"


@pytest.fixture(scope="module")
def export_config() -> GenerationConfig:
    return load_generation_config(PROJECT_ROOT / "config" / "generation.yaml").model_copy(
        deep=True, update={"account_count": 240}
    )


@pytest.fixture(scope="module")
def export_dataset(export_config: GenerationConfig, catalog: CatalogConfig) -> GeneratedDataset:
    return generate_dataset(export_config, catalog)


def test_export_modeling_dataset_writes_versioned_parquet_manifest_and_eda(
    isolated_db_url: str,
    catalog: CatalogConfig,
    export_config: GenerationConfig,
    export_dataset: GeneratedDataset,
    tmp_path: Any,
) -> None:
    from pathlib import Path

    output_dir = Path(tmp_path)
    command.upgrade(make_alembic_config(isolated_db_url), "head")
    engine = create_engine(isolated_db_url, pool_pre_ping=True)
    try:
        seed_reference_data(engine, catalog)
        load_summary = load_generated_dataset(engine, export_dataset)
        assert load_summary.generation_run_id is not None
        create_dataset_version(
            engine,
            version_label="export-test-version",
            generation_run_id=load_summary.generation_run_id,
            observation_start_date=export_dataset.observation_start_date,
            observation_end_date=export_dataset.observation_end_date,
            manifest={"content_hash": export_dataset.content_hash()},
        )
        analytics_summary = build_analytics(engine)
        summary = export_modeling_dataset(engine, output_dir=output_dir)
    finally:
        engine.dispose()

    manifest = json.loads((output_dir / "manifest.json").read_text(encoding="utf-8"))
    eda = json.loads((output_dir / "eda_summary.json").read_text(encoding="utf-8"))
    assert summary.dataset_version_id == analytics_summary.dataset_version_id
    assert (output_dir / "dataset_all.parquet").exists()
    for name in ("train", "validation", "test"):
        path = output_dir / f"{name}.parquet"
        assert path.exists()
        frame = pd.read_parquet(path)
        counts = manifest["split_counts"][name]
        assert len(frame) == counts["rows"] == summary.split_counts[name]["rows"]
        assert counts["positives"] + counts["negatives"] == counts["rows"]
        assert counts["positives"] > 0 and counts["negatives"] > 0
        assert set(frame["label_status"]) <= {"positive", "negative"}
        assert not frame["churn_within_horizon"].isna().any()
        assert set(MODEL_FEATURES) <= set(frame.columns)
        assert set(MODEL_FEATURES).isdisjoint(NON_FEATURE_COLUMNS)
        assert manifest["files"][name]["sha256"] == summary.files[name]["sha256"]
        assert len(manifest["files"][name]["sha256"]) == 64

    # Exact split boundaries and >60-day embargo between split windows.
    policy = {item["name"]: item for item in manifest["split_policy"]}
    assert policy["train"]["start_date"] == "2023-02-28"
    assert policy["train"]["end_date"] == "2023-08-31"
    assert policy["validation"]["start_date"] == "2023-10-31"
    assert policy["validation"]["end_date"] == "2024-02-29"
    assert policy["test"]["start_date"] == "2024-04-30"
    assert policy["test"]["end_date"] == "2024-10-31"
    assert len(DEFAULT_SPLIT_POLICY) == 3

    all_rows = pd.read_parquet(output_dir / "dataset_all.parquet")
    assert len(all_rows) == manifest["total_rows"] == analytics_summary.snapshots
    assert int((all_rows["label_status"] == "censored").sum()) == manifest["censored_rows"] > 0
    assert set(MODEL_FEATURES).isdisjoint({"label_status", "churn_within_horizon", "account_id"})
    assert manifest["dataset_fingerprint"] == summary.dataset_fingerprint
    assert len(manifest["dataset_fingerprint"]) == 64

    # EDA summary contains split and segment breakdowns without leakage columns.
    assert eda["observed_label_rows"] == manifest["total_rows"] - manifest["censored_rows"]
    assert (
        sum(counts["rows"] for counts in manifest["split_counts"].values())
        <= eda["observed_label_rows"]
    )
    assert {"technology", "financial_services"} & set(eda["churn_rate_by_industry"])
    assert {"starter", "professional", "enterprise"} <= set(eda["churn_rate_by_plan"])
    assert {"startup", "small_business", "medium_business", "large_enterprise"} <= set(
        eda["churn_rate_by_company_size"]
    )
    assert {"monthly", "annual"} <= set(eda["churn_rate_by_billing_cycle"])
    assert set(eda["numeric_feature_summary"]) == set(MODEL_FEATURES) - {
        "plan_code",
        "billing_cycle",
        "company_size",
        "industry",
    }


def test_analytics_rejects_unsupported_parameters_and_missing_data(
    analytics_engine: Engine, isolated_db_url: str
) -> None:
    with pytest.raises(AnalyticsError, match="Only the approved 60-day"):
        build_analytics(analytics_engine, horizon_days=30)
    with pytest.raises(AnalyticsError, match="Unsupported feature_schema_version"):
        build_analytics(analytics_engine, feature_schema_version="v1")
    with pytest.raises(AnalyticsError, match="does not exist"):
        build_analytics(analytics_engine, dataset_version_id=999999)

    # A migrated but empty database has no dataset version.
    admin_url = make_url(isolated_db_url)
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    empty_name = f"churnguard_empty_{uuid4().hex[:8]}_test"
    with admin_engine.connect() as connection:
        connection.execute(text(f'CREATE DATABASE "{empty_name}"'))
    empty_url = admin_url.set(database=empty_name).render_as_string(hide_password=False)
    try:
        command.upgrade(make_alembic_config(empty_url), "head")
        empty_engine = create_engine(empty_url)
        try:
            with pytest.raises(AnalyticsError, match="No dataset version found"):
                build_analytics(empty_engine)
        finally:
            empty_engine.dispose()
    finally:
        with admin_engine.connect() as connection:
            connection.execute(text(f'DROP DATABASE IF EXISTS "{empty_name}" WITH (FORCE)'))
        admin_engine.dispose()


def test_analytics_cli_prints_json_summary(
    analytics_engine: Engine,
    isolated_db_url: str,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setenv("DATABASE_URL", isolated_db_url)
    exit_code = analytics_main(["--json"])
    payload = json.loads(capsys.readouterr().out)
    assert exit_code == 0
    assert payload["snapshots"] > 0
    assert payload["feature_schema_version"] == "v2"
    assert payload["labels_total"] == payload["snapshots"]


def test_metadata_helpers_validate_source_and_price_errors(analytics_engine: Engine) -> None:

    with pytest.raises(LoaderError, match="not registered"):
        record_generation_run(
            analytics_engine,
            seed=1,
            config_hash="x" * 64,
            generator_version="test",
            row_counts={},
            config_snapshot={},
            started_at=datetime.now(UTC),
            finished_at=datetime.now(UTC),
            source_name="missing_source",
        )
    run_id = record_generation_run(
        analytics_engine,
        seed=1,
        config_hash="a" * 64,
        generator_version="test",
        row_counts={},
        config_snapshot={"seed": 1},
        started_at=datetime.now(UTC),
        finished_at=datetime.now(UTC),
    )
    version_id = create_dataset_version(
        analytics_engine,
        version_label="manual-test-version",
        generation_run_id=run_id,
        observation_start_date=date(2023, 1, 1),
        observation_end_date=date(2023, 4, 30),
        manifest={"manual": True},
    )
    assert version_id > 0

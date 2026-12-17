"""Tests for the synthetic data generator and lifecycle invariants."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, date, datetime

from churnguard.config import GenerationConfig
from churnguard.db.catalog import CatalogConfig
from churnguard.generation.analysis import derive_churn_episodes
from churnguard.generation.generator import (
    acquisition_dates,
    generate_dataset,
    generate_dataset_chunk,
)
from churnguard.generation.records import (
    TABLE_ATTRIBUTES,
    GeneratedDataset,
    StreamingDatasetHasher,
)
from churnguard.validation import validate_dataset


def _scaled_config(config: GenerationConfig, **updates: object) -> GenerationConfig:
    return config.model_copy(update=updates)


def test_generation_is_deterministic_for_same_seed_and_config(
    prototype_config: GenerationConfig, catalog: CatalogConfig
) -> None:
    config = prototype_config.model_copy(
        deep=True,
        update={
            "account_count": 80,
            "history_months": 4,
            "observation_end_date": date(2023, 4, 30),
        },
    )

    first = generate_dataset(config, catalog)
    second = generate_dataset(config, catalog)

    assert first.row_counts() == second.row_counts()
    assert first.content_hash() == second.content_hash()
    assert first.config_hash == second.config_hash
    validate_dataset(first, config, catalog)


def test_different_seed_changes_content(
    prototype_config: GenerationConfig, catalog: CatalogConfig
) -> None:
    config = prototype_config.model_copy(
        deep=True,
        update={
            "account_count": 80,
            "history_months": 4,
            "observation_end_date": date(2023, 4, 30),
        },
    )
    other_seed = config.model_copy(deep=True, update={"seed": 43})

    first = generate_dataset(config, catalog)
    second = generate_dataset(other_seed, catalog)

    assert first.content_hash() != second.content_hash()
    assert first.config_hash != second.config_hash


def test_prototype_dataset_passes_all_validation_rules(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    validate_dataset(prototype_dataset, prototype_config, catalog)


def test_prototype_row_counts_and_ids(
    prototype_dataset: GeneratedDataset,
) -> None:
    counts = prototype_dataset.row_counts()

    assert counts["accounts"] == 500
    assert counts["account_users"] > 500
    assert counts["subscriptions"] >= 500
    assert counts["subscription_periods"] == counts["invoices"]
    assert counts["activity_events"] > 100_000
    assert counts["payment_attempts"] >= counts["invoices"]
    assert counts["support_tickets"] > 0
    assert [account.account_id for account in prototype_dataset.accounts] == list(range(1, 501))
    observation_dates = {account.created_at.date() for account in prototype_dataset.accounts}
    assert all(date(2023, 1, 1) <= day <= date(2023, 6, 30) for day in observation_dates)
    assert len(observation_dates) > 120  # staggered acquisition across the window


def test_prototype_contains_rich_lifecycle_signals(
    prototype_dataset: GeneratedDataset,
) -> None:
    episodes = derive_churn_episodes(prototype_dataset)
    voluntary = [e for e in episodes if e.churn_type == "voluntary"]
    involuntary = [e for e in episodes if e.churn_type == "involuntary"]
    event_types = [event.event_type for event in prototype_dataset.subscription_events]
    outcomes = [attempt.outcome for attempt in prototype_dataset.payment_attempts]

    assert len(voluntary) > 0
    assert len(involuntary) > 0
    assert event_types.count("cancellation_requested") > len(voluntary)
    assert event_types.count("cancellation_revoked") > 0
    assert event_types.count("upgraded") > 0
    assert event_types.count("downgraded") > 0
    assert outcomes.count("failed") > 0
    assert outcomes.count("succeeded") > outcomes.count("failed")
    assert {event.event_type for event in prototype_dataset.activity_events}.issubset(
        {
            "login",
            "dashboard_viewed",
            "dashboard_created",
            "report_generated",
            "report_exported",
            "kpi_viewed",
            "data_source_connected",
            "collaboration_action",
        }
    )
    assert len({event.event_type for event in prototype_dataset.activity_events}) >= 6
    ticket_priorities = {ticket.priority for ticket in prototype_dataset.support_tickets}
    assert {"low", "medium", "high"} <= ticket_priorities


def test_reactivation_creates_a_linked_new_subscription(
    prototype_config: GenerationConfig, catalog: CatalogConfig
) -> None:
    config = prototype_config.model_copy(deep=True)
    config.account_count = 250
    config.history_months = 6
    config.generation.reactivation.probability = 1.0
    config.generation.reactivation.min_gap_days = 1
    config.generation.reactivation.max_gap_days = 7
    # Make every account monthly so renewal decisions occur inside the window.
    config.business.billing_cycle_mix = {
        size: {"monthly": 1.0, "annual": 0.0} for size in config.business.billing_cycle_mix
    }
    config.generation.plan_changes.monthly.upgrade = 0.0
    config.generation.plan_changes.monthly.downgrade = 0.0

    dataset = generate_dataset(config, catalog)
    validate_dataset(dataset, config, catalog)

    reactivated = [
        subscription
        for subscription in dataset.subscriptions
        if subscription.reactivated_from_subscription_id is not None
    ]
    assert reactivated
    parent_ids = {s.reactivated_from_subscription_id for s in reactivated}
    assert parent_ids.issubset({s.subscription_id for s in dataset.subscriptions})
    # No subscription is reactivated more than once.
    assert len(parent_ids) == len(reactivated)


def test_chunked_generation_matches_full_generation_and_is_chunk_size_independent(
    prototype_config: GenerationConfig, catalog: CatalogConfig
) -> None:
    config = prototype_config.model_copy(
        deep=True,
        update={
            "seed": 7,
            "account_count": 37,
            "history_months": 4,
            "observation_end_date": date(2023, 4, 30),
        },
    )
    full = generate_dataset(config, catalog)
    dates = acquisition_dates(config)
    assert len(dates) == 37

    def run_chunks(chunk_size: int) -> tuple[list[GeneratedDataset], str]:
        start_ids = {
            "account": 1,
            "user": 1,
            "subscription": 1,
            "period": 1,
            "subscription_event": 1,
            "activity_event": 1,
            "ticket": 1,
            "invoice": 1,
            "payment_attempt": 1,
        }
        chunks: list[GeneratedDataset] = []
        hasher = StreamingDatasetHasher()
        for start in range(0, len(dates), chunk_size):
            slice_dates = dates[start : start + chunk_size]
            account_dates = [(start + offset + 1, day) for offset, day in enumerate(slice_dates)]
            chunk, start_ids = generate_dataset_chunk(config, catalog, account_dates, start_ids)
            validate_dataset(chunk, config, catalog)
            hasher.update(chunk)
            chunks.append(chunk)
        return chunks, hasher.hexdigest()

    chunks_13, hash_13 = run_chunks(13)
    chunks_9, hash_9 = run_chunks(9)
    assert hash_13 == hash_9

    for attribute in TABLE_ATTRIBUTES:
        full_rows = getattr(full, attribute)
        concatenated = [row for chunk in chunks_13 for row in getattr(chunk, attribute)]
        assert concatenated == full_rows, attribute
        assert [row for chunk in chunks_9 for row in getattr(chunk, attribute)] == full_rows
        assert len(concatenated) == full.row_counts()[attribute]


def test_prototype_generation_is_stable_across_repeat_calls(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    regenerated = generate_dataset(prototype_config, catalog)

    assert regenerated.content_hash() == prototype_dataset.content_hash()
    assert regenerated.row_counts() == prototype_dataset.row_counts()
    assert regenerated.seed == 42
    assert datetime(2023, 1, 1, tzinfo=UTC) <= prototype_dataset.accounts[0].created_at


def test_dataset_copy_helpers_do_not_mutate_original(
    prototype_dataset: GeneratedDataset,
) -> None:
    original_count = len(prototype_dataset.activity_events)
    modified = replace(
        prototype_dataset,
        activity_events=prototype_dataset.activity_events[:-1],
    )
    assert len(modified.activity_events) == original_count - 1
    assert len(prototype_dataset.activity_events) == original_count
    assert (
        _scaled_config(
            GenerationConfig.model_validate(prototype_dataset.config_snapshot), seed=1
        ).seed
        == 1
    )

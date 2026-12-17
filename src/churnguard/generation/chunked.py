"""Chunked, memory-bounded generation and load pipeline for full-scale datasets."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Engine

from churnguard import __version__
from churnguard.config.models import GenerationConfig
from churnguard.db.catalog import CatalogConfig
from churnguard.generation.generator import (
    _config_hash,
    acquisition_dates,
    generate_dataset_chunk,
)
from churnguard.generation.metrics import active_account_days, lifecycle_summary
from churnguard.generation.records import TABLE_ATTRIBUTES, StreamingDatasetHasher
from churnguard.ingestion.loader import (
    create_dataset_version,
    get_table_sizes,
    load_generated_dataset,
    record_generation_run,
)
from churnguard.validation.dataset import validate_dataset

logger = logging.getLogger(__name__)

_INITIAL_IDS: dict[str, int] = {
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


@dataclass(slots=True)
class ChunkedGenerationOutcome:
    """Result of a full-scale chunked generation and load run."""

    report: dict[str, Any]
    chunk_count: int
    timings_seconds: dict[str, float]


def _merge_lifecycle(total: dict[str, Any], part: dict[str, Any]) -> None:
    for key, value in part.items():
        if key in ("cancel_to_churn_ratio", "failed_payment_attempt_rate"):
            continue
        if isinstance(value, dict):
            nested = total.setdefault(key, {})
            for sub_key, sub_value in value.items():
                if isinstance(sub_value, dict):
                    sub_nested = nested.setdefault(sub_key, {})
                    for third_key, third_value in sub_value.items():
                        sub_nested[third_key] = sub_nested.get(third_key, 0) + third_value
                else:
                    nested[sub_key] = nested.get(sub_key, 0) + sub_value
        elif isinstance(value, int | float) and not isinstance(value, bool):
            total[key] = total.get(key, 0) + value


def _finalize_lifecycle(total: dict[str, Any]) -> dict[str, Any]:
    churned = total.get("churned_subscriptions", 0)
    events = total.get("subscription_events_by_type", {})
    total["cancel_to_churn_ratio"] = (
        round(events.get("cancellation_requested", 0) / churned, 4) if churned else None
    )
    attempts = total.get("payment_attempts", 0)
    outcomes = total.get("payment_attempts_by_outcome", {})
    total["failed_payment_attempt_rate"] = (
        round(outcomes.get("failed", 0) / attempts, 4) if attempts else 0.0
    )
    return total


def run_chunked_generation_pipeline(
    config: GenerationConfig,
    catalog: CatalogConfig,
    *,
    engine: Engine,
    chunk_size: int = 500,
    batch_size: int | None = None,
    code_commit: str | None = None,
    version_label: str | None = None,
    label_definition_version: str = "d1-d5-v1",
) -> ChunkedGenerationOutcome:
    """Generate, validate, and load accounts in deterministic chunks.

    Each chunk is generated with continuing deterministic IDs, validated with
    the same rule set as a full dataset, and loaded transactionally (the first
    chunk replaces prior generated core/analytics data; later chunks append).
    A chunk-size-independent streaming content hash is accumulated. One
    ``meta.generation_runs`` row and one ``meta.dataset_versions`` row are
    recorded after all chunks succeed.
    """
    if chunk_size < 1:
        raise ValueError("chunk_size must be >= 1")
    insert_batch_size = batch_size if batch_size is not None else config.generation.batch_size
    dates = acquisition_dates(config)
    label = version_label or (
        f"insightflow_{config.observation_start_date:%Y%m%d}_"
        f"{config.observation_end_date:%Y%m%d}_seed{config.seed}_"
        f"{_config_hash(config)[:8]}"
    )

    hasher = StreamingDatasetHasher()
    totals: dict[str, int] = {name: 0 for name in TABLE_ATTRIBUTES}
    lifecycle: dict[str, Any] = {}
    account_days_total = 0
    events_total = 0
    seed = config.seed
    config_hash = ""
    generator_version = __version__
    config_snapshot: dict[str, Any] = {}
    started_at = datetime.now(UTC)

    generation_seconds = 0.0
    validation_seconds = 0.0
    load_seconds = 0.0
    start_ids = dict(_INITIAL_IDS)
    chunk_count = 0

    for chunk_start in range(0, len(dates), chunk_size):
        chunk_dates = dates[chunk_start : chunk_start + chunk_size]
        account_dates = [(chunk_start + offset + 1, day) for offset, day in enumerate(chunk_dates)]
        clock = time.perf_counter()
        chunk_dataset, next_ids = generate_dataset_chunk(config, catalog, account_dates, start_ids)
        generation_seconds += time.perf_counter() - clock
        start_ids = next_ids
        config_hash = chunk_dataset.config_hash
        config_snapshot = chunk_dataset.config_snapshot
        generator_version = chunk_dataset.generator_version

        clock = time.perf_counter()
        validate_dataset(chunk_dataset, config, catalog)
        validation_seconds += time.perf_counter() - clock

        clock = time.perf_counter()
        load_generated_dataset(
            engine,
            chunk_dataset,
            batch_size=insert_batch_size,
            reset=chunk_count == 0,
            record_run=False,
            code_commit=code_commit,
            started_at=started_at,
        )
        load_seconds += time.perf_counter() - clock

        hasher.update(chunk_dataset)
        for name in TABLE_ATTRIBUTES:
            totals[name] += len(getattr(chunk_dataset, name))
        _merge_lifecycle(lifecycle, lifecycle_summary(chunk_dataset))
        account_days_total += active_account_days(chunk_dataset)
        events_total += len(chunk_dataset.activity_events)
        chunk_count += 1
        logger.info(
            "generated and loaded chunk %d (%d accounts, ids %d..%d, total activity events %d)",
            chunk_count,
            len(chunk_dates),
            account_dates[0][0],
            account_dates[-1][0],
            events_total,
        )

    finished_at = datetime.now(UTC)
    generation_run_id = record_generation_run(
        engine,
        seed=seed,
        config_hash=config_hash,
        generator_version=generator_version,
        row_counts=totals,
        config_snapshot=config_snapshot,
        started_at=started_at,
        finished_at=finished_at,
        code_commit=code_commit,
    )
    sizes = get_table_sizes(engine)
    content_hash = hasher.hexdigest()
    manifest = {
        "version_label": label,
        "seed": seed,
        "config_hash": config_hash,
        "content_hash": content_hash,
        "chunk_size": min(chunk_size, len(dates)),
        "row_counts": totals,
        "observation_start_date": config.observation_start_date.isoformat(),
        "observation_end_date": config.observation_end_date.isoformat(),
    }
    dataset_version_id = create_dataset_version(
        engine,
        version_label=label,
        generation_run_id=generation_run_id,
        observation_start_date=config.observation_start_date,
        observation_end_date=config.observation_end_date,
        schema_revision="0001_schema_v1",
        label_definition_version=label_definition_version,
        feature_schema_version=None,
        manifest=manifest,
    )

    account_count = len(dates)
    history_months = config.history_months
    window_days = (config.observation_end_date - config.observation_start_date).days + 1
    events_per_day = round(events_total / account_days_total, 4) if account_days_total else 0.0
    total_runtime = generation_seconds + validation_seconds + load_seconds
    report: dict[str, Any] = {
        "mode": "chunked_full",
        "seed": seed,
        "config_hash": config_hash,
        "generator_version": generator_version,
        "observation_start_date": config.observation_start_date.isoformat(),
        "observation_end_date": config.observation_end_date.isoformat(),
        "account_count": account_count,
        "history_months": history_months,
        "chunk_size": len(dates[:chunk_size]),
        "chunks": chunk_count,
        "row_counts": totals,
        "content_hash": content_hash,
        "content_hash_method": "streaming per-table digest (chunk-size independent)",
        "lifecycle": _finalize_lifecycle(lifecycle),
        "engagement": {
            "observation_window_days": window_days,
            "active_account_days": account_days_total,
            "average_active_accounts": round(account_days_total / window_days, 2),
            "events_per_active_account_day": events_per_day,
            "events_per_account": round(events_total / account_count, 2) if account_count else 0.0,
            "events_per_account_month": round(events_total / (account_count * history_months), 2)
            if account_count
            else 0.0,
        },
        "validation": {"passed": True, "errors": []},
        "load": {
            "generation_run_id": generation_run_id,
            "dataset_version_id": dataset_version_id,
            "version_label": label,
            "duration_seconds": round(load_seconds, 3),
            "table_sizes_bytes": sizes,
        },
        "timings_seconds": {
            "generation": round(generation_seconds, 3),
            "validation": round(validation_seconds, 3),
            "load": round(load_seconds, 3),
            "total": round(total_runtime, 3),
        },
    }
    return ChunkedGenerationOutcome(
        report=report,
        chunk_count=chunk_count,
        timings_seconds=report["timings_seconds"],
    )

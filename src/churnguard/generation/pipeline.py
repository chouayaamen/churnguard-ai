"""End-to-end prototype pipeline: generate, validate, measure, load."""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Engine

from churnguard.config.models import GenerationConfig
from churnguard.db.catalog import CatalogConfig
from churnguard.generation.generator import generate_dataset
from churnguard.generation.metrics import build_report
from churnguard.generation.records import GeneratedDataset
from churnguard.ingestion.loader import LoadSummary, load_generated_dataset
from churnguard.validation.dataset import validate_dataset


@dataclass(slots=True)
class GenerationOutcome:
    """Result of one generation pipeline run."""

    dataset: GeneratedDataset
    report: dict[str, Any]
    load_summary: LoadSummary | None
    timings_seconds: dict[str, float]


def run_generation_pipeline(
    config: GenerationConfig,
    catalog: CatalogConfig,
    *,
    load: bool = False,
    engine: Engine | None = None,
    batch_size: int | None = None,
    code_commit: str | None = None,
) -> GenerationOutcome:
    """Generate, validate, measure, and optionally load a synthetic dataset.

    Args:
        config: Validated generation configuration.
        catalog: Validated plan catalog/price book.
        load: When true, load the dataset into PostgreSQL (requires ``engine``).
        engine: SQLAlchemy engine used when ``load`` is true.
        batch_size: Optional override for insert batch size.
        code_commit: Optional git commit hash recorded in ``meta.generation_runs``.

    Returns:
        Generated dataset, report dictionary, optional load summary, and timings.
    """
    if load and engine is None:
        raise ValueError("engine is required when load=True")

    timings: dict[str, float] = {}
    started_at = datetime.now(UTC)

    clock = time.perf_counter()
    dataset = generate_dataset(config, catalog)
    timings["generation"] = round(time.perf_counter() - clock, 4)

    clock = time.perf_counter()
    validate_dataset(dataset, config, catalog)
    timings["validation"] = round(time.perf_counter() - clock, 4)

    clock = time.perf_counter()
    report = build_report(dataset, config)
    timings["metrics"] = round(time.perf_counter() - clock, 4)

    load_summary: LoadSummary | None = None
    if load:
        assert engine is not None  # guaranteed by the check above
        clock = time.perf_counter()
        load_summary = load_generated_dataset(
            engine,
            dataset,
            batch_size=batch_size if batch_size is not None else config.generation.batch_size,
            code_commit=code_commit,
            started_at=started_at,
        )
        timings["load"] = round(time.perf_counter() - clock, 4)
        report["load"] = {
            "generation_run_id": load_summary.generation_run_id,
            "row_counts": load_summary.row_counts,
            "duration_seconds": load_summary.duration_seconds,
            "table_sizes_bytes": load_summary.table_sizes_bytes,
        }

    report["validation"] = {"passed": True, "errors": []}
    report["timings_seconds"] = timings
    return GenerationOutcome(
        dataset=dataset,
        report=report,
        load_summary=load_summary,
        timings_seconds=timings,
    )

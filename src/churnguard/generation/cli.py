"""Command-line entry point for synthetic dataset generation.

Usage examples::

    uv run churnguard-generate --config config/generation.prototype.yaml \
        --report reports/prototype.json
    uv run churnguard-generate --config config/generation.prototype.yaml --no-load
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from churnguard.config import ConfigError, Settings, load_generation_config
from churnguard.db.catalog import CatalogConfig, CatalogConfigError, load_catalog_config
from churnguard.db.engine import create_db_engine
from churnguard.generation.chunked import run_chunked_generation_pipeline
from churnguard.generation.pipeline import run_generation_pipeline
from churnguard.ingestion.loader import LoaderError
from churnguard.validation.dataset import DatasetValidationError

DEFAULT_CONFIG_PATH = Path("config/generation.yaml")
DEFAULT_CATALOG_PATH = Path("config/catalog.yaml")


def _print_summary(report: dict[str, Any]) -> None:
    counts = report["row_counts"]
    engagement = report["engagement"]
    print(f"Seed: {report['seed']}  config hash: {report['config_hash'][:12]}...")
    window = f"{report['observation_start_date']} .. {report['observation_end_date']}"
    print(f"Observation window: {window}")
    if report.get("mode") == "chunked_full":
        print(
            f"Mode: chunked full run  chunks={report['chunks']}  chunk_size={report['chunk_size']}"
        )
    print("Rows: " + ", ".join(f"{name}={count}" for name, count in counts.items()))
    print(
        "Engagement: "
        f"active_account_days={engagement['active_account_days']}, "
        f"events_per_active_account_day={engagement['events_per_active_account_day']}, "
        f"events_per_account={engagement['events_per_account']}"
    )
    if "label_proxy" in report:
        prevalence = report["label_proxy"]
        print(
            "60-day churn proxy: "
            f"estimated_prevalence={prevalence['estimated_prevalence']} "
            f"(target {prevalence['target_60d_prevalence']}), "
            f"observations={prevalence['observations']}"
        )
    if "proxy_snapshot_overlap" in report:
        overlap = report["proxy_snapshot_overlap"]
        print(
            "Proxy overlap: "
            f"rows={overlap['rows']}, positives={overlap['positives']}, "
            f"max_abs_auc={overlap['max_abs_auc']}, min_abs_auc={overlap['min_abs_auc']}"
        )
    if "projection_to_full_scale" in report:
        projection = report["projection_to_full_scale"]
        print(
            "Projection to full scale: "
            f"scale_factor={projection['scale_factor']}, "
            f"activity_events={projection['row_counts']['activity_events']}, "
            f"active_account_days={projection['active_account_days']}"
        )
    if "content_hash" in report:
        print(f"Content hash: {report['content_hash'][:16]}...")
    load_info = report.get("load")
    if load_info:
        sizes = load_info["table_sizes_bytes"]
        print(
            "Loaded: "
            f"generation_run_id={load_info['generation_run_id']}, "
            f"dataset_version_id={load_info.get('dataset_version_id')}, "
            f"duration_seconds={load_info['duration_seconds']}, "
            f"activity_events_bytes={sizes.get('activity_events', 0)}"
        )
    print("Validation: passed")


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for ``churnguard-generate``."""
    parser = argparse.ArgumentParser(
        prog="churnguard-generate",
        description=(
            "Generate, validate, measure, and optionally load a synthetic InsightFlow dataset."
        ),
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=DEFAULT_CONFIG_PATH,
        help=f"Generation YAML config (default: {DEFAULT_CONFIG_PATH}).",
    )
    parser.add_argument(
        "--catalog",
        type=Path,
        default=DEFAULT_CATALOG_PATH,
        help=f"Catalog YAML config (default: {DEFAULT_CATALOG_PATH}).",
    )
    parser.add_argument(
        "--no-load",
        action="store_true",
        help="Skip loading into PostgreSQL (generate, validate, and report only).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=None,
        help="Override insert batch size for the PostgreSQL load.",
    )
    parser.add_argument(
        "--chunk-size",
        type=int,
        default=None,
        help=(
            "Generate and load in account chunks of this size (memory-bounded full runs; "
            "requires loading, not compatible with --no-load)."
        ),
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=None,
        help="Write the full JSON report to this path.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print the full JSON report to stdout instead of a text summary.",
    )
    args = parser.parse_args(argv)

    try:
        config = load_generation_config(args.config)
        catalog: CatalogConfig = load_catalog_config(args.catalog)
    except (ConfigError, CatalogConfigError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    engine = None
    if not args.no_load:
        try:
            settings = Settings()
        except ValidationError as exc:
            print(f"Invalid database configuration:\n{exc}", file=sys.stderr)
            return 2
        engine = create_db_engine(settings)

    if args.chunk_size is not None and args.no_load:
        print(
            "--chunk-size requires database loading; remove --no-load or omit --chunk-size",
            file=sys.stderr,
        )
        return 2

    try:
        if args.chunk_size is not None:
            assert engine is not None
            chunked_outcome = run_chunked_generation_pipeline(
                config,
                catalog,
                engine=engine,
                chunk_size=args.chunk_size,
                batch_size=args.batch_size,
            )
            report = chunked_outcome.report
        else:
            outcome = run_generation_pipeline(
                config,
                catalog,
                load=not args.no_load,
                engine=engine,
                batch_size=args.batch_size,
            )
            report = outcome.report
    except DatasetValidationError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except LoaderError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    finally:
        if engine is not None:
            engine.dispose()

    if args.report is not None:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2, sort_keys=False), encoding="utf-8")
    if args.json:
        print(json.dumps(report, indent=2, sort_keys=False))
    else:
        _print_summary(report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

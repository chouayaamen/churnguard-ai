"""CLI entry point for exporting the versioned modeling dataset."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from churnguard.config import Settings
from churnguard.db.engine import create_db_engine
from churnguard.features.export import DEFAULT_OUTPUT_DIR, ExportError, export_modeling_dataset


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for ``churnguard-export-dataset``."""
    parser = argparse.ArgumentParser(
        prog="churnguard-export-dataset",
        description="Export train/validation/test Parquet datasets, manifest, and EDA summary.",
    )
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    parser.add_argument("--dataset-version-id", type=int, default=None)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    try:
        settings = Settings()
    except ValidationError as exc:
        print(f"Invalid database configuration:\n{exc}", file=sys.stderr)
        return 2
    engine = create_db_engine(settings)
    try:
        summary = export_modeling_dataset(
            engine, output_dir=args.output_dir, dataset_version_id=args.dataset_version_id
        )
    except ExportError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except SQLAlchemyError as exc:
        cause = getattr(exc, "orig", None) or exc
        print(f"Dataset export failed: {cause}", file=sys.stderr)
        return 1
    finally:
        engine.dispose()

    if args.json:
        print(json.dumps(summary.to_dict(), indent=2, default=str))
    else:
        print(f"Dataset version: {summary.version_label} (id={summary.dataset_version_id})")
        print(f"Output directory: {summary.output_dir}")
        for name, counts in summary.split_counts.items():
            print(
                f"  {name}: rows={counts['rows']}, positives={counts['positives']}, "
                f"negatives={counts['negatives']}, churn_rate={counts['churn_rate']} "
                f"({counts['start_date']} .. {counts['end_date']})"
            )
        print(
            f"Total rows={summary.total_rows}, censored={summary.censored_rows}, "
            f"excluded={summary.excluded_rows}"
        )
        print(f"Dataset fingerprint: {summary.dataset_fingerprint}")
        print(f"Manifest: {summary.manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

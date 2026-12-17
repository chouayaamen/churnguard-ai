"""CLI entry point for rebuilding snapshots, churn episodes, and labels."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from churnguard.analytics.snapshots import AnalyticsError, build_analytics
from churnguard.config import Settings
from churnguard.db.engine import create_db_engine


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for ``churnguard-build-analytics``."""
    parser = argparse.ArgumentParser(
        prog="churnguard-build-analytics",
        description=(
            "Rebuild analytics.account_usage_daily, churn_episodes, monthly snapshots, "
            "and 60-day churn labels from the loaded core dataset."
        ),
    )
    parser.add_argument("--dataset-version-id", type=int, default=None)
    parser.add_argument("--json", action="store_true", help="Print the summary as JSON.")
    args = parser.parse_args(argv)

    try:
        settings = Settings()
    except ValidationError as exc:
        print(f"Invalid database configuration:\n{exc}", file=sys.stderr)
        return 2

    engine = create_db_engine(settings)
    try:
        summary = build_analytics(engine, dataset_version_id=args.dataset_version_id)
    except AnalyticsError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except SQLAlchemyError as exc:
        cause = getattr(exc, "orig", None) or exc
        print(f"Analytics build failed and was rolled back: {cause}", file=sys.stderr)
        return 1
    finally:
        engine.dispose()

    payload = summary.to_dict()
    if args.json:
        print(json.dumps(payload, indent=2, default=str))
    else:
        print(f"Dataset version: {summary.version_label} (id={summary.dataset_version_id})")
        print(
            f"Observation window: {summary.observation_start_date} .. "
            f"{summary.observation_end_date}"
        )
        print(f"Feature schema: {summary.feature_schema_version}")
        print(f"account_usage_daily rows: {summary.usage_daily_rows}")
        print(f"churn_episodes: {summary.churn_episodes}")
        print(f"snapshots: {summary.snapshots}")
        print(
            "labels: "
            f"positive={summary.labels_positive}, negative={summary.labels_negative}, "
            f"censored={summary.labels_censored}, total={summary.labels_total}"
        )
        print(f"positive rate among labeled: {summary.positive_rate}")
        print(f"duration_seconds: {summary.duration_seconds}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

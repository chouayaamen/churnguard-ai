"""CLI entry point for building the scored serving table."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from churnguard.features.export import ExportError
from churnguard.modeling.artifact import ArtifactError
from churnguard.modeling.serve_data import (
    DEFAULT_SCORED_PATH,
    ScoringError,
    build_scored_accounts,
)


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for ``churnguard-score``."""
    parser = argparse.ArgumentParser(
        prog="churnguard-score",
        description="Score each account's latest snapshot and write the API serving table.",
    )
    parser.add_argument("--dataset-dir", type=Path, default=Path("data/processed"))
    parser.add_argument("--artifact-dir", type=Path, default=Path("models"))
    parser.add_argument("--output", type=Path, default=DEFAULT_SCORED_PATH)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        outcome = build_scored_accounts(
            dataset_dir=args.dataset_dir,
            artifact_dir=args.artifact_dir,
            output_path=args.output,
        )
    except (ScoringError, ArtifactError, ExportError) as exc:
        print(str(exc), file=sys.stderr)
        return 1
    if args.json:
        print(json.dumps(outcome.to_dict(), indent=2))
    else:
        print(f"Scored accounts: {outcome.scored_accounts} at snapshot {outcome.snapshot_dates[0]}")
        print(
            f"Risk bands: high={outcome.high_risk_accounts}, "
            f"medium={outcome.medium_risk_accounts}, low={outcome.low_risk_accounts}"
        )
        print(f"Serving table: {outcome.output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""CLI entry point for model training."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from churnguard.features.export import ExportError
from churnguard.modeling.config import (
    DEFAULT_MODELING_CONFIG_PATH,
    ModelingConfigError,
    load_modeling_config,
)
from churnguard.modeling.train import TrainingError, train_and_evaluate


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for ``churnguard-train``."""
    parser = argparse.ArgumentParser(
        prog="churnguard-train",
        description=(
            "Train candidate churn models with chronological validation and save artifacts."
        ),
    )
    parser.add_argument("--config", type=Path, default=DEFAULT_MODELING_CONFIG_PATH)
    parser.add_argument("--dataset-dir", type=Path, default=None)
    parser.add_argument("--artifact-dir", type=Path, default=None)
    parser.add_argument("--report", type=Path, default=None)
    parser.add_argument("--markdown", type=Path, default=None)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    try:
        config = load_modeling_config(args.config)
        outcome = train_and_evaluate(
            config,
            dataset_dir=args.dataset_dir,
            artifact_dir=args.artifact_dir,
            report_path=args.report,
            markdown_path=args.markdown,
        )
    except (ModelingConfigError, ExportError, TrainingError) as exc:
        print(str(exc), file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(outcome.to_dict(), indent=2))
    else:
        print(f"Selected model: {outcome.model_name}")
        print(f"Decision threshold: {outcome.decision_threshold}")
        print(
            f"Validation PR-AUC: {outcome.validation_pr_auc}, "
            f"Test PR-AUC: {outcome.test_pr_auc}, Test ROC-AUC: {outcome.test_roc_auc}"
        )
        print(f"Artifact: {outcome.artifact_path}")
        print(f"Report: {outcome.report_path}")
        print(f"Markdown report: {outcome.markdown_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""CLI entry point for explainability and segmentation reports."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from churnguard.features.export import ExportError
from churnguard.modeling.artifact import ArtifactError
from churnguard.modeling.explain import (
    DEFAULT_EXPLAIN_MARKDOWN_PATH,
    DEFAULT_EXPLAIN_REPORT_PATH,
    ExplainError,
    run_explainability,
)


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point for ``churnguard-explain``."""
    parser = argparse.ArgumentParser(
        prog="churnguard-explain",
        description="Generate global/local explanations and optional behavioral segments.",
    )
    parser.add_argument("--dataset-dir", type=Path, default=Path("data/processed"))
    parser.add_argument("--artifact-dir", type=Path, default=Path("models"))
    parser.add_argument("--report", type=Path, default=DEFAULT_EXPLAIN_REPORT_PATH)
    parser.add_argument("--markdown", type=Path, default=DEFAULT_EXPLAIN_MARKDOWN_PATH)
    parser.add_argument("--sample-size", type=int, default=4000)
    parser.add_argument("--top-accounts", type=int, default=10)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    try:
        outcome = run_explainability(
            dataset_dir=args.dataset_dir,
            artifact_dir=args.artifact_dir,
            report_path=args.report,
            markdown_path=args.markdown,
            sample_size=args.sample_size,
            top_accounts=args.top_accounts,
        )
    except (ExplainError, ArtifactError, ExportError) as exc:
        print(str(exc), file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(outcome.to_dict(), indent=2))
    else:
        print(f"Model: {outcome.selected_model}")
        print("Top global features:")
        for row in outcome.top_global_features[:5]:
            print(f"  {row['feature']}: {row['importance_mean']:.5f}")
        print(
            f"Segmentation useful={outcome.segments_useful}, k={outcome.segment_count}, "
            f"duration={outcome.duration_seconds}s"
        )
        print(f"Report: {outcome.report_path}")
        print(f"Markdown: {outcome.markdown_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

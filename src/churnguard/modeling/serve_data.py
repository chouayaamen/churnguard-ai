"""Build the latest-snapshot scored account table used by the API and dashboard."""

from __future__ import annotations

import json
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pandas as pd

from churnguard.features.export import load_manifest
from churnguard.modeling.artifact import add_risk_columns, load_model_bundle

DEFAULT_SCORED_PATH = Path("data/processed/scored_accounts.parquet")
SERVING_COLUMNS: tuple[str, ...] = (
    "account_id",
    "snapshot_date",
    "plan_code",
    "billing_cycle",
    "company_size",
    "industry",
    "country_code",
    "mrr",
    "tenure_days",
    "days_to_renewal",
)


class ScoringError(ValueError):
    """Raised when scored serving data cannot be built."""


@dataclass(frozen=True)
class ScoreOutcome:
    scored_accounts: int
    snapshot_dates: list[str]
    high_risk_accounts: int
    medium_risk_accounts: int
    low_risk_accounts: int
    output_path: str
    duration_seconds: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def build_scored_accounts(
    *,
    dataset_dir: str | Path = "data/processed",
    artifact_dir: str | Path = "models",
    output_path: str | Path = DEFAULT_SCORED_PATH,
) -> ScoreOutcome:
    """Score each account's latest available snapshot and persist a serving table."""
    clock = time.perf_counter()
    dataset_path = Path(dataset_dir)
    manifest = load_manifest(dataset_path)
    bundle = load_model_bundle(Path(artifact_dir) / "model.joblib")
    dataset_all = pd.read_parquet(dataset_path / "dataset_all.parquet")
    dataset_all["snapshot_date"] = pd.to_datetime(dataset_all["snapshot_date"]).dt.date
    if dataset_all.empty:
        raise ScoringError("dataset_all.parquet has no rows")
    latest_date = max(dataset_all["snapshot_date"])
    latest = dataset_all[dataset_all["snapshot_date"] == latest_date].copy()
    latest = latest.drop_duplicates(subset=["account_id"], keep="last")
    scored = add_risk_columns(bundle, latest)
    scored = scored.sort_values(
        ["churn_probability", "mrr", "account_id"], ascending=[False, False, True]
    ).reset_index(drop=True)
    scored["risk_rank"] = range(1, len(scored) + 1)

    serving_columns = list(
        dict.fromkeys(
            [
                *SERVING_COLUMNS,
                *bundle.feature_names,
                "churn_probability",
                "risk_band",
                "above_decision_threshold",
                "risk_rank",
            ]
        )
    )
    serving = scored[serving_columns].copy()
    out_path = Path(output_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    serving.to_parquet(out_path, index=False)
    meta_path = out_path.with_name("scored_accounts_meta.json")
    bands = serving["risk_band"].value_counts()
    meta = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "snapshot_date": latest_date.isoformat(),
        "accounts_scored": int(len(serving)),
        "model_name": bundle.metadata["model_name"],
        "decision_threshold": bundle.decision_threshold,
        "risk_band_counts": {band: int(bands.get(band, 0)) for band in ("high", "medium", "low")},
        "dataset_version_id": manifest["dataset_version_id"],
        "version_label": manifest["version_label"],
        "dataset_fingerprint": manifest["dataset_fingerprint"],
        "serving_columns": serving_columns,
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return ScoreOutcome(
        scored_accounts=int(len(serving)),
        snapshot_dates=[latest_date.isoformat()],
        high_risk_accounts=int(bands.get("high", 0)),
        medium_risk_accounts=int(bands.get("medium", 0)),
        low_risk_accounts=int(bands.get("low", 0)),
        output_path=str(out_path),
        duration_seconds=round(time.perf_counter() - clock, 3),
    )

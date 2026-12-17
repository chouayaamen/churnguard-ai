"""Build scored account history and the latest-snapshot serving table for the API."""

from __future__ import annotations

import json
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from churnguard.features.export import load_manifest
from churnguard.modeling.artifact import load_model_bundle, score_frame
from churnguard.modeling.evaluation import assign_risk_band

DEFAULT_SCORED_PATH = Path("data/processed/scored_accounts.parquet")
DEFAULT_HISTORY_FILENAME = "scored_history.parquet"
HISTORY_COLUMNS: tuple[str, ...] = (
    "snapshot_id",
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
    "logins_30d",
    "logins_60d",
    "logins_90d",
    "active_days_30d",
    "active_days_60d",
    "active_days_90d",
    "active_users_30d",
    "events_30d",
    "feature_adoption_count",
    "support_tickets_30d",
    "high_priority_tickets_30d",
    "unresolved_tickets_at_snapshot",
    "avg_resolution_hours_90d",
    "failed_payments_90d",
    "days_since_last_successful_payment",
    "mrr_change_30d",
    "plan_changes_90d",
    "churn_probability",
    "risk_band",
    "above_decision_threshold",
    "risk_delta_30d",
    "label_status",
    "churn_within_horizon",
    "target_churn_date",
)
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

# Transparent heuristic used only to order the leadership/CS work queue.
PRIORITY_WEIGHTS: dict[str, float] = {"risk": 0.60, "value": 0.25, "urgency": 0.15}
PRIORITY_DESCRIPTION = (
    "priority_score = 100 * (0.60 * churn_probability + 0.25 * mrr / max_mrr + "
    "0.15 * (1 - min(days_to_renewal, 365) / 365)); rounded to 2 decimals"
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
    history_rows: int
    history_snapshot_dates: int
    output_path: str
    history_path: str
    duration_seconds: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _top_drivers(
    bundle: Any, latest: pd.DataFrame, features: list[str], probabilities: np.ndarray
) -> tuple[list[str], np.ndarray]:
    """Return the largest positive baseline-replacement driver per account."""
    baseline = bundle.metadata["features"]["feature_baseline"]
    raw = latest[features].reset_index(drop=True)
    contribution_matrix = np.empty((len(latest), len(features)), dtype=float)
    for index, feature in enumerate(features):
        modified = raw.copy()
        modified[feature] = baseline[feature]
        modified_probability = score_frame(bundle, modified)
        contribution_matrix[:, index] = probabilities - modified_probability
    best_index = np.argmax(contribution_matrix, axis=1)
    top_features = [features[int(i)] for i in best_index]
    top_contributions = contribution_matrix[np.arange(len(latest)), best_index]
    return top_features, top_contributions


def build_scored_accounts(
    *,
    dataset_dir: str | Path = "data/processed",
    artifact_dir: str | Path = "models",
    output_path: str | Path = DEFAULT_SCORED_PATH,
) -> ScoreOutcome:
    """Score every snapshot for history and build the latest-snapshot serving table.

    Outputs:
      - ``scored_history.parquet``: all snapshots with probability, risk band,
        risk delta vs previous monthly snapshot, labels, and timeline features.
      - ``scored_accounts.parquet``: latest snapshot per account with priority
        score, renewal date, risk delta, and top risk driver.
      - ``scored_accounts_meta.json``: serving metadata and scoring definitions.
      - ``threshold_scores.parquet``: precomputed validation/test labels and probabilities (when
        both splits exist) so the Threshold Lab endpoint does not have to load feature frames
        and re-score at request time.
    """
    clock = time.perf_counter()
    dataset_path = Path(dataset_dir)
    manifest = load_manifest(dataset_path)
    bundle = load_model_bundle(Path(artifact_dir) / "model.joblib")
    dataset_all = pd.read_parquet(dataset_path / "dataset_all.parquet")
    dataset_all["snapshot_date"] = pd.to_datetime(dataset_all["snapshot_date"]).dt.date
    if dataset_all.empty:
        raise ScoringError("dataset_all.parquet has no rows")
    features = bundle.feature_names

    # Score all snapshots once.
    history_base = dataset_all.sort_values(["snapshot_date", "account_id"]).reset_index(drop=True)
    probabilities = score_frame(bundle, history_base)
    policy = bundle.metadata["threshold_policy"]
    history = pd.DataFrame(index=history_base.index)
    for column in HISTORY_COLUMNS:
        if column in history_base.columns:
            history[column] = history_base[column]
    if "risk_delta_30d" not in history_base.columns:
        history["risk_delta_30d"] = np.nan
    history["churn_probability"] = np.round(probabilities, 6)
    history["risk_band"] = assign_risk_band(probabilities, policy)
    history["above_decision_threshold"] = probabilities >= bundle.decision_threshold
    history = history.sort_values(["account_id", "snapshot_date"]).reset_index(drop=True)
    previous_probability = history.groupby("account_id")["churn_probability"].shift(1)
    previous_date = history.groupby("account_id")["snapshot_date"].shift(1)
    current_date = pd.to_datetime(history["snapshot_date"])
    previous_dates = pd.to_datetime(previous_date)
    gap_days = (current_date - previous_dates).dt.days
    delta = history["churn_probability"] - previous_probability
    history["risk_delta_30d"] = delta.where((gap_days > 0) & (gap_days <= 45)).round(6)
    history = history.sort_values(["snapshot_date", "account_id"]).reset_index(drop=True)

    out_path = Path(output_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    history_path = out_path.with_name(DEFAULT_HISTORY_FILENAME)
    history.to_parquet(history_path, index=False)

    # Precompute validation/test probabilities for the Threshold Lab. This keeps the serving
    # API's memory footprint small: the endpoint reads a tiny label/probability table instead of
    # loading full feature frames and re-running the pipeline on every cold start.
    threshold_scores_path = out_path.with_name("threshold_scores.parquet")
    threshold_frames: list[pd.DataFrame] = []
    for split_name in ("validation", "test"):
        split_path = dataset_path / f"{split_name}.parquet"
        if not split_path.exists():
            continue
        split_frame = pd.read_parquet(split_path)
        split_probabilities = score_frame(bundle, split_frame)
        threshold_frames.append(
            pd.DataFrame(
                {
                    "split": split_name,
                    "label": (split_frame["label_status"] == "positive").astype(int).to_numpy(),
                    "probability": split_probabilities.astype(float),
                }
            )
        )
        del split_frame
    if len(threshold_frames) == 2:
        pd.concat(threshold_frames, ignore_index=True).to_parquet(
            threshold_scores_path, index=False
        )

    # Latest snapshot per account for serving.
    latest_date = max(history["snapshot_date"])
    latest = history[history["snapshot_date"] == latest_date].copy()
    latest = latest.drop_duplicates(subset=["account_id"], keep="last").reset_index(drop=True)
    latest = latest.sort_values(
        ["churn_probability", "mrr", "account_id"], ascending=[False, False, True]
    ).reset_index(drop=True)
    latest["risk_rank"] = range(1, len(latest) + 1)

    max_mrr = float(latest["mrr"].max()) if len(latest) and latest["mrr"].max() > 0 else 1.0
    risk_component = latest["churn_probability"].astype(float) * 100.0
    value_component = latest["mrr"].astype(float) / max_mrr * 100.0
    urgency_component = (
        1.0 - np.minimum(latest["days_to_renewal"].astype(float), 365.0) / 365.0
    ) * 100.0
    latest["priority_score"] = np.round(
        PRIORITY_WEIGHTS["risk"] * risk_component
        + PRIORITY_WEIGHTS["value"] * value_component
        + PRIORITY_WEIGHTS["urgency"] * urgency_component,
        2,
    )
    latest["renewal_date"] = [
        snapshot + pd.Timedelta(days=int(days))
        for snapshot, days in zip(
            pd.to_datetime(latest["snapshot_date"]), latest["days_to_renewal"], strict=True
        )
    ]
    latest["renewal_date"] = pd.to_datetime(latest["renewal_date"]).dt.date

    latest_probabilities = latest["churn_probability"].to_numpy(dtype=float)
    top_features, top_contributions = _top_drivers(bundle, latest, features, latest_probabilities)
    latest["top_driver"] = top_features
    latest["top_driver_contribution"] = np.round(top_contributions, 5)

    serving_columns = list(
        dict.fromkeys(
            [
                *SERVING_COLUMNS,
                "renewal_date",
                "priority_score",
                "risk_delta_30d",
                "top_driver",
                "top_driver_contribution",
                *bundle.feature_names,
                "churn_probability",
                "risk_band",
                "above_decision_threshold",
                "risk_rank",
                "label_status",
            ]
        )
    )
    serving_columns = [column for column in serving_columns if column in latest.columns]
    serving = latest[serving_columns].copy()
    serving.to_parquet(out_path, index=False)

    bands = serving["risk_band"].value_counts()
    meta = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "snapshot_date": latest_date.isoformat(),
        "latest_snapshot_date": latest_date.isoformat(),
        "accounts_scored": int(len(serving)),
        "history_rows": int(len(history)),
        "history_snapshot_dates": int(history["snapshot_date"].nunique()),
        "history_start_date": min(history["snapshot_date"]).isoformat(),
        "history_end_date": max(history["snapshot_date"]).isoformat(),
        "model_name": bundle.metadata["model_name"],
        "decision_threshold": bundle.decision_threshold,
        "risk_band_counts": {band: int(bands.get(band, 0)) for band in ("high", "medium", "low")},
        "dataset_version_id": manifest["dataset_version_id"],
        "version_label": manifest["version_label"],
        "dataset_fingerprint": manifest["dataset_fingerprint"],
        "serving_columns": serving_columns,
        "history_columns": list(history.columns),
        "priority_score": {
            "formula": PRIORITY_DESCRIPTION,
            "weights": PRIORITY_WEIGHTS,
            "description": (
                "Transparent heuristic for ordering accounts by risk, value, and renewal "
                "urgency. Not a model output or causal estimate."
            ),
        },
        "serving_path": str(out_path),
        "history_path": str(history_path),
    }
    meta_path = out_path.with_name("scored_accounts_meta.json")
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return ScoreOutcome(
        scored_accounts=int(len(serving)),
        snapshot_dates=[latest_date.isoformat()],
        high_risk_accounts=int(bands.get("high", 0)),
        medium_risk_accounts=int(bands.get("medium", 0)),
        low_risk_accounts=int(bands.get("low", 0)),
        history_rows=int(len(history)),
        history_snapshot_dates=int(history["snapshot_date"].nunique()),
        output_path=str(out_path),
        history_path=str(history_path),
        duration_seconds=round(time.perf_counter() - clock, 3),
    )

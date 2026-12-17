"""Export a versioned, leakage-safe modeling dataset from analytics tables."""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pandas as pd
from sqlalchemy import Engine, text
from sqlalchemy.engine import Connection

from churnguard.features.schema import (
    CATEGORICAL_FEATURES,
    DEFAULT_SPLIT_POLICY,
    EXCLUDED_SPLIT,
    ID_COLUMNS,
    LABEL_COLUMNS,
    MODEL_FEATURES,
    NON_FEATURE_COLUMNS,
    NUMERIC_FEATURES,
    SPLIT_ORDER,
    SplitWindow,
    validate_split_policy,
)

DEFAULT_OUTPUT_DIR = Path("data/processed")

SNAPSHOT_EXPORT_SQL = """
SELECT
    s.snapshot_id,
    s.dataset_version_id,
    s.account_id,
    s.subscription_id,
    s.plan_id,
    s.snapshot_date,
    s.billing_cycle,
    s.mrr,
    s.tenure_days,
    s.days_to_renewal,
    s.active_users_30d,
    s.logins_30d,
    s.logins_60d,
    s.logins_90d,
    s.active_days_30d,
    s.active_days_60d,
    s.active_days_90d,
    s.events_30d,
    s.feature_adoption_count,
    s.support_tickets_30d,
    s.high_priority_tickets_30d,
    s.unresolved_tickets_at_snapshot,
    s.avg_resolution_hours_90d,
    s.failed_payments_90d,
    s.days_since_last_successful_payment,
    s.mrr_change_30d,
    s.plan_changes_90d,
    s.last_activity_date,
    s.feature_schema_version,
    s.computed_at,
    a.industry,
    a.company_size,
    a.country_code,
    p.plan_code,
    l.label_id,
    l.horizon_days,
    l.label_status,
    l.churn_within_horizon,
    l.target_churn_date,
    l.label_schema_version
FROM analytics.account_monthly_snapshots AS s
JOIN analytics.churn_labels AS l
  ON l.snapshot_id = s.snapshot_id AND l.horizon_days = :horizon_days
JOIN core.accounts AS a ON a.account_id = s.account_id
JOIN core.plans AS p ON p.plan_id = s.plan_id
WHERE s.dataset_version_id = :version_id
ORDER BY s.snapshot_date, s.account_id
"""


class ExportError(ValueError):
    """Raised when the modeling dataset cannot be exported."""


@dataclass(frozen=True)
class DatasetExportSummary:
    dataset_version_id: int
    version_label: str
    output_dir: str
    manifest_path: str
    total_rows: int
    censored_rows: int
    excluded_rows: int
    split_counts: dict[str, dict[str, Any]]
    dataset_fingerprint: str
    files: dict[str, dict[str, Any]]
    duration_seconds: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def assign_splits(
    snapshot_dates: pd.Series, policy: tuple[SplitWindow, ...] = DEFAULT_SPLIT_POLICY
) -> pd.Series:
    """Assign each snapshot date to train/validation/test or excluded."""
    result = pd.Series(EXCLUDED_SPLIT, index=snapshot_dates.index, dtype="object")
    for window in policy:
        mask = (snapshot_dates >= window.start_date) & (snapshot_dates <= window.end_date)
        result.loc[mask] = window.name
    return result


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _resolve_version(connection: Connection, dataset_version_id: int | None) -> dict[str, Any]:
    base_sql = """
        SELECT v.dataset_version_id, v.version_label, v.observation_start_date,
               v.observation_end_date, v.feature_schema_version, v.label_definition_version,
               v.manifest, r.seed, r.config_hash, r.generator_version
        FROM meta.dataset_versions AS v
        JOIN meta.generation_runs AS r USING (generation_run_id)
    """
    if dataset_version_id is None:
        row = (
            connection.execute(
                text(base_sql + " ORDER BY v.created_at DESC, v.dataset_version_id DESC LIMIT 1")
            )
            .mappings()
            .one_or_none()
        )
        if row is None:
            raise ExportError(
                "No dataset version found. Load a full dataset (churnguard-generate ... "
                "--chunk-size 500) and build analytics (churnguard-build-analytics) first."
            )
    else:
        row = (
            connection.execute(
                text(base_sql + " WHERE v.dataset_version_id = :version_id"),
                {"version_id": dataset_version_id},
            )
            .mappings()
            .one_or_none()
        )
        if row is None:
            raise ExportError(f"Dataset version {dataset_version_id} does not exist")
    return dict(row)


def _eda_summary(dataset: pd.DataFrame, manifest: dict[str, Any]) -> dict[str, Any]:
    observed = dataset[dataset["label_status"].isin(["positive", "negative"])].copy()
    observed["label"] = (observed["label_status"] == "positive").astype(int)

    def _rate_block(frame: pd.DataFrame, column: str) -> dict[str, Any]:
        grouped = frame.groupby(column, observed=True)["label"].agg(["count", "mean"])
        return {
            str(index): {"rows": int(row["count"]), "churn_rate": round(float(row["mean"]), 4)}
            for index, row in grouped.iterrows()
        }

    feature_summary: dict[str, dict[str, float | None]] = {}
    for column in NUMERIC_FEATURES:
        series = observed[column]
        positives = series[observed["label"] == 1]
        negatives = series[observed["label"] == 0]
        feature_summary[column] = {
            "missing_rate": round(float(series.isna().mean()), 4),
            "mean": round(float(series.mean()), 4),
            "median": round(float(series.median()), 4),
            "positive_mean": round(float(positives.mean()), 4),
            "negative_mean": round(float(negatives.mean()), 4),
            "p05": round(float(series.quantile(0.05)), 4),
            "p95": round(float(series.quantile(0.95)), 4),
        }

    return {
        "dataset_version_id": manifest["dataset_version_id"],
        "version_label": manifest["version_label"],
        "total_snapshot_rows": manifest["total_rows"],
        "observed_label_rows": int(len(observed)),
        "censored_rows": manifest["censored_rows"],
        "excluded_rows": manifest["excluded_rows"],
        "overall_observed_churn_rate": round(float(observed["label"].mean()), 4),
        "split_counts": manifest["split_counts"],
        "churn_rate_by_plan": _rate_block(observed, "plan_code"),
        "churn_rate_by_company_size": _rate_block(observed, "company_size"),
        "churn_rate_by_billing_cycle": _rate_block(observed, "billing_cycle"),
        "churn_rate_by_industry": _rate_block(observed, "industry"),
        "churn_by_split": {
            name: round(float(observed.loc[observed["split"] == name, "label"].mean()), 4)
            for name in SPLIT_ORDER
            if (observed["split"] == name).any()
        },
        "numeric_feature_summary": feature_summary,
        "missing_values_by_feature": {
            column: int(observed[column].isna().sum())
            for column in MODEL_FEATURES
            if observed[column].isna().any()
        },
    }


def export_modeling_dataset(
    engine: Engine,
    *,
    output_dir: str | Path = DEFAULT_OUTPUT_DIR,
    dataset_version_id: int | None = None,
    policy: tuple[SplitWindow, ...] = DEFAULT_SPLIT_POLICY,
    horizon_days: int = 60,
) -> DatasetExportSummary:
    """Export Parquet datasets, manifest, and EDA summary for modeling.

    Only rows with observed labels (positive/negative) inside a split window are
    written to train/validation/test files; censored rows are never included in
    modeling splits.
    """
    clock = time.perf_counter()
    validate_split_policy(policy, horizon_days)
    if horizon_days != 60:
        raise ExportError("Only the approved 60-day label horizon is supported")
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)

    with engine.connect() as connection:
        version = _resolve_version(connection, dataset_version_id)
        frame = pd.read_sql(
            text(SNAPSHOT_EXPORT_SQL),
            connection,
            params={"version_id": version["dataset_version_id"], "horizon_days": horizon_days},
        )
    if frame.empty:
        raise ExportError(
            "No snapshot rows found for this dataset version. Run churnguard-build-analytics first."
        )
    frame["snapshot_date"] = pd.to_datetime(frame["snapshot_date"]).dt.date
    frame["target_churn_date"] = pd.to_datetime(frame["target_churn_date"]).dt.date
    frame["churn_within_horizon"] = frame["churn_within_horizon"].astype("boolean")
    for column in NUMERIC_FEATURES:
        frame[column] = pd.to_numeric(frame[column], errors="coerce").astype("float64")
    frame["split"] = assign_splits(frame["snapshot_date"], policy)
    frame["is_observed_label"] = frame["label_status"].isin(["positive", "negative"])
    frame = frame.sort_values(["snapshot_date", "account_id"]).reset_index(drop=True)

    split_windows = {window.name: window for window in policy}
    split_counts: dict[str, dict[str, Any]] = {}
    files: dict[str, dict[str, Any]] = {}
    split_frames: dict[str, pd.DataFrame] = {}
    for name in SPLIT_ORDER:
        window = split_windows[name]
        subset = frame[(frame["split"] == name) & frame["is_observed_label"]].copy()
        unobserved_in_window = frame[
            (frame["snapshot_date"] >= window.start_date)
            & (frame["snapshot_date"] <= window.end_date)
            & ~frame["is_observed_label"]
        ]
        if not unobserved_in_window.empty:
            raise ExportError(
                f"Split {name!r} contains {len(unobserved_in_window)} censored/unobserved labels; "
                "adjust the split policy or rebuild labels"
            )
        positives = int((subset["label_status"] == "positive").sum())
        negatives = int((subset["label_status"] == "negative").sum())
        if positives == 0 or negatives == 0:
            raise ExportError(f"Split {name!r} must contain both classes")
        split_frames[name] = subset
        split_counts[name] = {
            "start_date": window.start_date.isoformat(),
            "end_date": window.end_date.isoformat(),
            "rows": int(len(subset)),
            "positives": positives,
            "negatives": negatives,
            "churn_rate": round(positives / len(subset), 4),
        }

    # Write Parquet files.
    all_path = out / "dataset_all.parquet"
    frame.to_parquet(all_path, index=False)
    files["dataset_all"] = {
        "file": all_path.name,
        "rows": int(len(frame)),
        "sha256": _sha256_file(all_path),
        "bytes": all_path.stat().st_size,
    }
    for name in SPLIT_ORDER:
        split_path = out / f"{name}.parquet"
        split_frames[name].to_parquet(split_path, index=False)
        files[name] = {
            "file": split_path.name,
            "rows": int(len(split_frames[name])),
            "sha256": _sha256_file(split_path),
            "bytes": split_path.stat().st_size,
        }

    censored_rows = int((frame["label_status"] == "censored").sum())
    excluded_rows = int(len(frame) - sum(count["rows"] for count in split_counts.values()))
    feature_columns = sorted(
        column
        for column in frame.columns
        if column not in NON_FEATURE_COLUMNS and column != "is_observed_label"
    )
    fingerprint_digest = hashlib.sha256()
    for name in SPLIT_ORDER:
        fingerprint_digest.update(files[name]["sha256"].encode("ascii"))
    fingerprint = fingerprint_digest.hexdigest()

    manifest: dict[str, Any] = {
        "dataset_version_id": int(version["dataset_version_id"]),
        "version_label": str(version["version_label"]),
        "observation_start_date": version["observation_start_date"].isoformat(),
        "observation_end_date": version["observation_end_date"].isoformat(),
        "seed": int(version["seed"]),
        "config_hash": str(version["config_hash"]),
        "generator_version": str(version["generator_version"]),
        "generation_manifest": version["manifest"],
        "feature_schema_version": str(version["feature_schema_version"]),
        "label_definition_version": str(version["label_definition_version"]),
        "horizon_days": horizon_days,
        "model_features": list(MODEL_FEATURES),
        "numeric_features": list(NUMERIC_FEATURES),
        "categorical_features": list(CATEGORICAL_FEATURES),
        "id_columns": list(ID_COLUMNS),
        "label_columns": list(LABEL_COLUMNS),
        "non_feature_columns": sorted(NON_FEATURE_COLUMNS),
        "feature_columns_in_export": feature_columns,
        "split_policy": [
            {
                "name": window.name,
                "start_date": window.start_date.isoformat(),
                "end_date": window.end_date.isoformat(),
            }
            for window in policy
        ],
        "split_counts": split_counts,
        "total_rows": int(len(frame)),
        "censored_rows": censored_rows,
        "excluded_rows": excluded_rows,
        "dataset_fingerprint": fingerprint,
        "files": files,
    }
    manifest_path = out / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, default=str), encoding="utf-8")

    eda = _eda_summary(frame, manifest)
    eda["exported_at_utc"] = datetime.now(UTC).isoformat()
    eda_path = out / "eda_summary.json"
    eda_path.write_text(json.dumps(eda, indent=2, default=str), encoding="utf-8")
    manifest["eda_summary_file"] = eda_path.name
    manifest_path.write_text(json.dumps(manifest, indent=2, default=str), encoding="utf-8")

    return DatasetExportSummary(
        dataset_version_id=int(version["dataset_version_id"]),
        version_label=str(version["version_label"]),
        output_dir=str(out),
        manifest_path=str(manifest_path),
        total_rows=int(len(frame)),
        censored_rows=censored_rows,
        excluded_rows=excluded_rows,
        split_counts=split_counts,
        dataset_fingerprint=fingerprint,
        files=files,
        duration_seconds=round(time.perf_counter() - clock, 4),
    )


def load_manifest(output_dir: str | Path = DEFAULT_OUTPUT_DIR) -> dict[str, Any]:
    """Load a previously exported dataset manifest."""
    path = Path(output_dir) / "manifest.json"
    if not path.exists():
        raise ExportError(f"Dataset manifest not found at {path}")
    payload: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return payload

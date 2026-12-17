"""Explainability (global + local) and optional behavioral segmentation."""

from __future__ import annotations

import json
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.inspection import permutation_importance
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from churnguard.features.export import load_manifest
from churnguard.features.schema import CATEGORICAL_FEATURES, MODEL_FEATURES
from churnguard.modeling.artifact import (
    ModelBundle,
    add_risk_columns,
    load_model_bundle,
    score_frame,
)
from churnguard.modeling.config import DEFAULT_MODELING_CONFIG_PATH, load_modeling_config

SEGMENT_FEATURES: tuple[str, ...] = (
    "logins_30d",
    "active_days_30d",
    "active_users_30d",
    "feature_adoption_count",
    "support_tickets_30d",
    "failed_payments_90d",
    "tenure_days",
)

DEFAULT_EXPLAIN_REPORT_PATH = Path("reports/explainability_report.json")
DEFAULT_EXPLAIN_MARKDOWN_PATH = Path("docs/PHASE8_EXPLAINABILITY_REPORT.md")


class ExplainError(ValueError):
    """Raised when explainability analysis cannot run."""


@dataclass(frozen=True)
class ExplainOutcome:
    selected_model: str
    top_global_features: list[dict[str, Any]]
    segments_useful: bool
    segment_count: int | None
    report_path: str
    markdown_path: str
    duration_seconds: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _load_split(dataset_dir: Path, name: str) -> pd.DataFrame:
    path = dataset_dir / f"{name}.parquet"
    if not path.exists():
        raise ExplainError(f"Missing split file {path}")
    frame = pd.read_parquet(path)
    frame["snapshot_date"] = pd.to_datetime(frame["snapshot_date"]).dt.date
    return frame


def _global_permutation_importance(
    bundle: ModelBundle, frame: pd.DataFrame, *, sample_size: int, seed: int
) -> list[dict[str, Any]]:
    features = bundle.feature_names
    sample = frame.sample(n=min(sample_size, len(frame)), random_state=seed)
    x_sample = sample[features]
    y_sample = (sample["label_status"] == "positive").astype(int).to_numpy()
    if len(np.unique(y_sample)) < 2:
        return []
    result = permutation_importance(
        bundle.pipeline,
        x_sample,
        y_sample,
        scoring="roc_auc",
        n_repeats=5,
        random_state=seed,
        n_jobs=1,
    )
    rows: list[dict[str, Any]] = [
        {
            "feature": feature,
            "importance_mean": round(float(mean), 5),
            "importance_std": round(float(std), 5),
        }
        for feature, mean, std in zip(
            features, result.importances_mean, result.importances_std, strict=True
        )
    ]
    rows.sort(key=lambda row: row["importance_mean"], reverse=True)
    return rows


def _logistic_coefficients(bundle: ModelBundle) -> list[dict[str, Any]]:
    if bundle.metadata["model_name"] != "logistic_regression":
        return []
    preprocess = bundle.pipeline.named_steps["preprocess"]
    classifier = bundle.pipeline.named_steps["classifier"]
    names = [str(name) for name in preprocess.get_feature_names_out()]
    coefficients = np.asarray(classifier.coef_[0], dtype=float)
    rows: list[dict[str, Any]] = [
        {"transformed_feature": name, "coefficient_log_odds": round(float(value), 5)}
        for name, value in zip(names, coefficients, strict=True)
    ]
    rows.sort(key=lambda row: abs(row["coefficient_log_odds"]), reverse=True)
    return rows


def _baseline_row(train_frame: pd.DataFrame, features: list[str]) -> pd.Series:
    baseline: dict[str, Any] = {}
    for feature in features:
        column = train_frame[feature]
        if pd.api.types.is_numeric_dtype(column):
            baseline[feature] = float(column.median())
        else:
            modes = column.mode()
            baseline[feature] = modes.iloc[0] if len(modes) else ""
    return pd.Series(baseline)


def _local_occlusion_explanations(
    bundle: ModelBundle,
    test_frame: pd.DataFrame,
    train_frame: pd.DataFrame,
    *,
    top_accounts: int = 10,
    top_reasons: int = 6,
) -> list[dict[str, Any]]:
    scored = add_risk_columns(bundle, test_frame)
    latest_date = max(scored["snapshot_date"])
    latest = scored[scored["snapshot_date"] == latest_date].sort_values(
        "churn_probability", ascending=False
    )
    selected = latest.head(top_accounts)
    if selected.empty:
        return []
    features = bundle.feature_names
    baseline = _baseline_row(train_frame, features)
    base_frame = pd.DataFrame([baseline.reindex(features)], columns=features)
    base_probability = float(score_frame(bundle, base_frame)[0])

    explanations: list[dict[str, Any]] = []
    for _, account in selected.iterrows():
        actual_row = account[features].to_frame().T.reset_index(drop=True)
        actual_probability = float(score_frame(bundle, actual_row)[0])
        contributions: list[dict[str, Any]] = []
        for feature in features:
            modified = actual_row.copy()
            modified[feature] = baseline[feature]
            changed_probability = float(score_frame(bundle, modified)[0])
            contributions.append(
                {
                    "feature": feature,
                    "value": _json_safe(account[feature]),
                    "baseline_value": _json_safe(baseline[feature]),
                    "probability_if_baseline": round(changed_probability, 5),
                    "contribution": round(actual_probability - changed_probability, 5),
                }
            )
        contributions.sort(key=lambda item: abs(float(item["contribution"])), reverse=True)
        explanations.append(
            {
                "account_id": int(account["account_id"]),
                "snapshot_date": str(account["snapshot_date"]),
                "churn_probability": round(actual_probability, 5),
                "risk_band": str(account["risk_band"]),
                "plan_code": str(account["plan_code"]),
                "company_size": str(account["company_size"]),
                "mrr": round(float(account["mrr"]), 2),
                "baseline_probability": round(base_probability, 5),
                "top_reasons": contributions[:top_reasons],
                "method": "model-agnostic baseline-replacement contribution (not causal, not SHAP)",
            }
        )
    return explanations


def _json_safe(value: Any) -> Any:
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return round(float(value), 4)
    if isinstance(value, float):
        return round(value, 4)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    return value


def _segmentation(
    observed: pd.DataFrame, *, seed: int, sample_limit: int = 25000
) -> dict[str, Any]:
    sample = observed.sample(n=min(sample_limit, len(observed)), random_state=seed)
    x = StandardScaler().fit_transform(sample[list(SEGMENT_FEATURES)].astype(float).fillna(0.0))
    silhouette_sample_n = min(5000, len(x))
    if len(observed) < 200:
        return {"useful": False, "reason": "not enough rows for meaningful segmentation", "k": None}
    candidate_scores: dict[int, float] = {}
    for k in (2, 3, 4, 5):
        labels = KMeans(n_clusters=k, random_state=seed, n_init=10).fit_predict(x)
        silhouette_input_x = x[:silhouette_sample_n]
        silhouette_input_labels = labels[:silhouette_sample_n]
        if len(np.unique(silhouette_input_labels)) < 2:
            continue
        candidate_scores[k] = round(
            float(silhouette_score(silhouette_input_x, silhouette_input_labels)), 4
        )
    best_k = max(candidate_scores, key=lambda k: candidate_scores[k])
    best_silhouette = candidate_scores[best_k]

    scaler = StandardScaler().fit(observed[list(SEGMENT_FEATURES)].astype(float).fillna(0.0))
    full_x = scaler.transform(observed[list(SEGMENT_FEATURES)].astype(float).fillna(0.0))
    full_labels = KMeans(n_clusters=best_k, random_state=seed, n_init=10).fit_predict(full_x)
    working = observed.copy()
    working["segment"] = [f"segment_{label}" for label in full_labels]
    counts = working["segment"].value_counts(normalize=True)
    smallest_share = float(counts.min())
    useful = bool(best_silhouette >= 0.20 and smallest_share >= 0.03)
    segments: list[dict[str, Any]] = []
    for segment_name, group in working.groupby("segment", sort=True):
        segments.append(
            {
                "segment": str(segment_name),
                "rows": int(len(group)),
                "share_of_rows": round(float(len(group) / len(working)), 4),
                "churn_rate": round(float((group["label_status"] == "positive").mean()), 4),
                "mean_mrr": round(float(group["mrr"].mean()), 2),
                "feature_means": {
                    feature: round(float(group[feature].astype(float).mean()), 3)
                    for feature in SEGMENT_FEATURES
                },
            }
        )
    return {
        "useful": useful,
        "k": best_k,
        "silhouette_score": best_silhouette,
        "candidate_silhouette_scores": {str(k): v for k, v in candidate_scores.items()},
        "smallest_segment_share": round(smallest_share, 4),
        "decision_rule": "useful when silhouette >= 0.20 and smallest segment share >= 3%",
        "features_used": list(SEGMENT_FEATURES),
        "segments": segments,
    }


def _group_shap_values(
    feature_names: list[str], shap_values: np.ndarray
) -> tuple[list[str], np.ndarray]:
    """Group transformed-feature SHAP values back to original model features."""
    original_features = list(MODEL_FEATURES)
    original_set = set(original_features)
    groups: dict[str, list[int]] = {}
    for index, name in enumerate(feature_names):
        matched: str | None = None
        if name in original_set:
            matched = name
        elif name.startswith("missingindicator_"):
            candidate = name[len("missingindicator_") :]
            if candidate in original_set:
                matched = candidate
        else:
            for feature in CATEGORICAL_FEATURES:
                if name.startswith(f"{feature}_"):
                    matched = feature
                    break
        if matched is not None:
            groups.setdefault(matched, []).append(index)
    grouped_names = list(groups)
    grouped_values = np.zeros((shap_values.shape[0], len(grouped_names)), dtype=float)
    for column_index, feature in enumerate(grouped_names):
        grouped_values[:, column_index] = shap_values[:, groups[feature]].sum(axis=1)
    return grouped_names, grouped_values


def _compute_shap_explanations(
    bundle: ModelBundle,
    test_frame: pd.DataFrame,
    train_frame: pd.DataFrame,
    *,
    top_accounts: int,
    top_reasons: int,
    seed: int,
) -> dict[str, Any]:
    """Compute SHAP explanations for the selected model, with graceful fallback."""
    method = ""
    model_name = str(bundle.metadata["model_name"])
    features = bundle.feature_names
    try:
        import shap
    except Exception as exc:  # pragma: no cover - optional dependency fallback
        return {"available": False, "reason": f"shap import failed: {exc}"}

    try:
        preprocess = bundle.pipeline.named_steps["preprocess"]
        classifier = bundle.pipeline.named_steps["classifier"]
        transformed_names = [str(name) for name in preprocess.get_feature_names_out()]

        scored = add_risk_columns(bundle, test_frame)
        latest_date = max(scored["snapshot_date"])
        latest = scored[scored["snapshot_date"] == latest_date].sort_values(
            "churn_probability", ascending=False
        )
        selected = latest.head(top_accounts)
        selected_raw = selected[features]
        sample = test_frame.sample(n=min(500, len(test_frame)), random_state=seed)
        sample_raw = sample[features]

        def transform(frame: pd.DataFrame) -> np.ndarray:
            matrix = preprocess.transform(frame)
            if hasattr(matrix, "toarray"):
                matrix = matrix.toarray()
            return np.asarray(matrix, dtype=float)

        if model_name == "hist_gradient_boosting":
            selected_matrix = transform(selected_raw)
            sample_matrix = transform(sample_raw)
            explainer = shap.TreeExplainer(classifier)
            local_result = explainer(selected_matrix, check_additivity=False)
            sample_result = explainer(sample_matrix, check_additivity=False)
            local_values = np.asarray(local_result.values, dtype=float)
            sample_values = np.asarray(sample_result.values, dtype=float)
            if local_values.ndim == 3:
                local_values = local_values[:, :, -1]
                sample_values = sample_values[:, :, -1]
            if local_values.ndim == 1:
                local_values = local_values.reshape(1, -1)
                sample_values = sample_values.reshape(1, -1)
            method = (
                "shap.TreeExplainer on HistGradientBoostingClassifier (log-odds SHAP values; "
                "one-hot and missing-indicator contributions grouped back to original features)"
            )
        elif model_name == "logistic_regression":
            baseline = bundle.metadata["features"]["feature_baseline"]
            baseline_frame = pd.DataFrame([baseline]).reindex(columns=features)
            baseline_matrix = transform(baseline_frame)
            selected_matrix = transform(selected_raw)
            sample_matrix = transform(sample_raw)
            coef = np.asarray(classifier.coef_[0], dtype=float)
            local_values = (selected_matrix - baseline_matrix) * coef
            sample_values = (sample_matrix - baseline_matrix) * coef
            method = (
                "Exact linear SHAP for LogisticRegression: coefficient * (transformed value - "
                "baseline) in log-odds; one-hot and missing-indicator contributions grouped back "
                "to original features"
            )
        else:
            return {"available": False, "reason": f"model {model_name!r} has no SHAP explainer"}

        grouped_names, local_grouped = _group_shap_values(transformed_names, local_values)
        _, sample_grouped = _group_shap_values(transformed_names, sample_values)
        mean_abs = np.mean(np.abs(sample_grouped), axis=0)
        global_rows: list[dict[str, Any]] = [
            {"feature": feature, "mean_abs_shap_log_odds": round(float(value), 5)}
            for feature, value in zip(grouped_names, mean_abs, strict=True)
        ]
        global_rows.sort(key=lambda item: float(item["mean_abs_shap_log_odds"]), reverse=True)

        local_explanations: list[dict[str, Any]] = []
        for row_index, (_, account) in enumerate(selected.iterrows()):
            reasons: list[dict[str, Any]] = [
                {
                    "feature": feature,
                    "value": _json_safe(account[feature]),
                    "shap_value_log_odds": round(float(local_grouped[row_index, col]), 5),
                }
                for col, feature in enumerate(grouped_names)
            ]
            reasons.sort(key=lambda item: abs(float(item["shap_value_log_odds"])), reverse=True)
            local_explanations.append(
                {
                    "account_id": int(account["account_id"]),
                    "snapshot_date": str(account["snapshot_date"]),
                    "churn_probability": round(float(account["churn_probability"]), 5),
                    "risk_band": str(account["risk_band"]),
                    "top_reasons": reasons[:top_reasons],
                }
            )
        return {
            "available": True,
            "method": method,
            "units": "model log-odds (positive values increase predicted churn risk)",
            "sample_rows_for_global": len(sample_raw),
            "global_mean_abs_shap": global_rows,
            "local_explanations": local_explanations,
            "note": (
                "SHAP values describe model contributions for this synthetic dataset; they are "
                "not causal effects."
            ),
        }
    except Exception as exc:  # pragma: no cover - defensive fallback for library quirks
        return {"available": False, "reason": f"SHAP computation failed: {exc}"}


def run_explainability(
    *,
    dataset_dir: str | Path = "data/processed",
    artifact_dir: str | Path = "models",
    report_path: str | Path = DEFAULT_EXPLAIN_REPORT_PATH,
    markdown_path: str | Path = DEFAULT_EXPLAIN_MARKDOWN_PATH,
    sample_size: int = 4000,
    top_accounts: int = 10,
) -> ExplainOutcome:
    """Compute global/local explanations and segmentation from saved artifacts."""
    clock = time.perf_counter()
    modeling_config = load_modeling_config(DEFAULT_MODELING_CONFIG_PATH)
    seed = modeling_config.random_seed
    dataset_path = Path(dataset_dir)
    manifest = load_manifest(dataset_path)
    bundle = load_model_bundle(Path(artifact_dir) / "model.joblib")
    train = _load_split(dataset_path, "train")
    test = _load_split(dataset_path, "test")

    global_importance = _global_permutation_importance(
        bundle, test, sample_size=sample_size, seed=seed
    )
    coefficients = _logistic_coefficients(bundle)
    local_explanations = _local_occlusion_explanations(
        bundle, test, train, top_accounts=top_accounts
    )
    shap_report = _compute_shap_explanations(
        bundle,
        test,
        train,
        top_accounts=top_accounts,
        top_reasons=6,
        seed=seed,
    )

    observed = pd.concat([train, test], ignore_index=True)
    observed = observed[observed["label_status"].isin(["positive", "negative"])]
    segmentation = _segmentation(observed, seed=seed)

    report: dict[str, Any] = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "model": {
            "name": bundle.metadata["model_name"],
            "decision_threshold": bundle.decision_threshold,
            "risk_bands": bundle.metadata["risk_bands"],
            "artifact": bundle.path,
            "dataset_fingerprint": bundle.metadata["dataset"]["dataset_fingerprint"],
            "version_label": manifest["version_label"],
        },
        "global_permutation_importance": {
            "method": "sklearn permutation_importance (ROC-AUC drop), test split sample",
            "sample_rows": min(sample_size, len(test)),
            "n_repeats": 5,
            "features": global_importance,
        },
        "logistic_coefficients": coefficients,
        "local_explanations": local_explanations,
        "shap": shap_report,
        "segmentation": segmentation,
        "wording_and_limitations": [
            "Feature contributions describe model behavior, not causal effects.",
            "Intervention scenario revenue estimates are not causal proof of retention impact.",
            "All data is synthetic; explanations validate the pipeline rather than describe "
            "real customers.",
        ],
    }
    report_file = Path(report_path)
    report_file.parent.mkdir(parents=True, exist_ok=True)
    report_file.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")

    markdown_file = Path(markdown_path)
    markdown_file.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "# Phase 8 - Explainability and Segmentation Report",
        "",
        f"**Generated:** {report['generated_at_utc']}  ",
        f"**Model:** `{bundle.metadata['model_name']}` (decision threshold "
        f"{bundle.decision_threshold})  ",
        f"**Dataset:** {manifest['version_label']} (fingerprint "
        f"`{manifest['dataset_fingerprint'][:16]}...`)",
        "",
        "## Global feature importance (permutation, test sample ROC-AUC drop)",
        "",
        "| Rank | Feature | Mean ROC-AUC drop | Std |",
        "|---|---|---|---|",
    ]
    for rank, row in enumerate(global_importance[:15], start=1):
        lines.append(
            f"| {rank} | `{row['feature']}` | {row['importance_mean']:.5f} | "
            f"{row['importance_std']:.5f} |"
        )
    if coefficients:
        lines.extend(
            [
                "",
                "## Logistic regression standardized coefficients (log-odds)",
                "",
                "| Transformed feature | Coefficient |",
                "|---|---|",
            ]
        )
        for row in coefficients[:15]:
            lines.append(f"| `{row['transformed_feature']}` | {row['coefficient_log_odds']:.5f} |")
    shap_section: list[str] = []
    if shap_report.get("available"):
        shap_section = [
            "",
            "## SHAP explanations",
            "",
            f"Method: {shap_report['method']}. Units: {shap_report['units']}.",
            "",
            "### Global mean |SHAP| (log-odds, top 15)",
            "",
            "| Rank | Feature | Mean abs SHAP |",
            "|---|---|---|",
        ]
        for rank, row in enumerate(shap_report["global_mean_abs_shap"][:15], start=1):
            shap_section.append(
                f"| {rank} | `{row['feature']}` | {row['mean_abs_shap_log_odds']:.5f} |"
            )
        shap_section.extend(
            [
                "",
                "### Local SHAP explanations (latest test snapshot, highest risk)",
                "",
            ]
        )
        for explanation in shap_report["local_explanations"][:5]:
            shap_section.append(
                f"#### Account {explanation['account_id']} ? probability "
                f"{explanation['churn_probability']:.3f} ({explanation['risk_band']} risk)"
            )
            shap_section.append("")
            for reason in explanation["top_reasons"][:5]:
                shap_section.append(
                    f"- `{reason['feature']}` = {reason['value']}: SHAP "
                    f"{float(reason['shap_value_log_odds']):+.4f} log-odds"
                )
            shap_section.append("")
        shap_section.append(shap_report["note"])
    else:
        shap_section = [
            "",
            "## SHAP explanations",
            "",
            f"SHAP was not available for this run: {shap_report.get('reason', 'unknown')}.",
        ]
    lines.extend(shap_section)
    lines.extend(
        [
            "",
            "## Local account explanations (model-agnostic occlusion cross-check)",
            "",
            "Method: baseline-replacement contribution. The contribution of a feature is the "
            "drop in predicted churn probability when that feature is replaced by its training "
            "baseline (median/mode), holding other features fixed. This complements SHAP in "
            "probability units and is not causal.",
            "",
        ]
    )
    for explanation in local_explanations[:5]:
        lines.append(
            f"### Account {explanation['account_id']} - probability "
            f"{explanation['churn_probability']:.3f} ({explanation['risk_band']} risk)"
        )
        lines.append("")
        lines.append(
            f"- Context: plan `{explanation['plan_code']}`, size "
            f"`{explanation['company_size']}`, MRR ${explanation['mrr']:.2f}, snapshot "
            f"{explanation['snapshot_date']}"
        )
        for reason in explanation["top_reasons"][:5]:
            lines.append(
                f"- `{reason['feature']}` = {reason['value']} (baseline "
                f"{reason['baseline_value']}): contribution "
                f"{float(reason['contribution']):+.3f} probability points"
            )
        lines.append("")
    lines.extend(
        [
            "## Optional behavioral segmentation",
            "",
            f"- Useful: **{segmentation['useful']}** "
            f"(k={segmentation.get('k')}, silhouette={segmentation.get('silhouette_score')})",
            f"- Decision rule: {segmentation.get('decision_rule', 'n/a')}",
            f"- Features: {', '.join('`' + f + '`' for f in SEGMENT_FEATURES)}",
            "",
        ]
    )
    if segmentation.get("segments"):
        lines.extend(
            [
                "| Segment | Rows | Share | Churn rate | Mean MRR |",
                "|---|---|---|---|---|",
            ]
        )
        for segment in segmentation["segments"]:
            lines.append(
                f"| {segment['segment']} | {segment['rows']} | "
                f"{segment['share_of_rows']:.1%} | {segment['churn_rate']:.1%} | "
                f"${segment['mean_mrr']:.2f} |"
            )
        lines.append("")
    lines.extend(
        [
            "## Wording and limitations",
            "",
            "- Feature importance and local contributions describe model associations for this "
            "synthetic dataset; they are not causal proof that changing a feature prevents churn.",
            "- No retention impact is estimated here; any future revenue scenario must be labelled "
            "as an illustrative simulation.",
            "- Clustering is kept only if the configured usefulness rule passes; otherwise it is "
            "reported as not useful and should not be forced into the product.",
            "",
        ]
    )
    markdown_file.write_text("\n".join(lines), encoding="utf-8")

    return ExplainOutcome(
        selected_model=str(bundle.metadata["model_name"]),
        top_global_features=global_importance[:15],
        segments_useful=bool(segmentation["useful"]),
        segment_count=segmentation.get("k"),
        report_path=str(report_file),
        markdown_path=str(markdown_file),
        duration_seconds=round(time.perf_counter() - clock, 3),
    )

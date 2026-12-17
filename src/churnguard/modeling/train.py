"""Train, select, and evaluate churn models with chronological splits."""

from __future__ import annotations

import json
import platform
import time
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from churnguard.features.export import load_manifest
from churnguard.features.schema import CATEGORICAL_FEATURES, MODEL_FEATURES, NUMERIC_FEATURES
from churnguard.modeling.config import (
    DEFAULT_MODELING_CONFIG_PATH,
    ModelingConfig,
    load_modeling_config,
)
from churnguard.modeling.evaluation import (
    assign_risk_band,
    binary_metrics,
    build_threshold_and_band_policy,
    monthly_metrics,
)


class TrainingError(ValueError):
    """Raised when training cannot proceed from the current dataset artifacts."""


@dataclass(frozen=True)
class TrainOutcome:
    model_name: str
    decision_threshold: float
    artifact_path: str
    metadata_path: str
    report_path: str
    markdown_path: str
    validation_pr_auc: float | None
    test_pr_auc: float | None
    test_roc_auc: float | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _load_split(dataset_dir: Path, name: str) -> pd.DataFrame:
    path = dataset_dir / f"{name}.parquet"
    if not path.exists():
        raise TrainingError(
            f"Missing '{path}'. Export the dataset with churnguard-export-dataset first."
        )
    frame = pd.read_parquet(path)
    frame["snapshot_date"] = pd.to_datetime(frame["snapshot_date"]).dt.date
    return frame


def _labels(frame: pd.DataFrame) -> np.ndarray:
    return (frame["label_status"] == "positive").astype(int).to_numpy()


def _build_preprocessor(scale_numeric: bool) -> ColumnTransformer:
    numeric_steps: list[tuple[str, Any]] = [
        ("imputer", SimpleImputer(strategy="median", add_indicator=True))
    ]
    if scale_numeric:
        numeric_steps.append(("scaler", StandardScaler()))
    return ColumnTransformer(
        transformers=[
            ("numeric", Pipeline(numeric_steps), list(NUMERIC_FEATURES)),
            (
                "categorical",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                    ]
                ),
                list(CATEGORICAL_FEATURES),
            ),
        ],
        verbose_feature_names_out=False,
    )


def _build_models(config: ModelingConfig) -> dict[str, Pipeline]:
    return {
        "dummy_prior": Pipeline([("classifier", DummyClassifier(strategy="prior"))]),
        "logistic_regression": Pipeline(
            [
                ("preprocess", _build_preprocessor(scale_numeric=True)),
                (
                    "classifier",
                    LogisticRegression(
                        alpha=1.0 / config.logistic.C,
                        max_iter=config.logistic.max_iter,
                        solver="lbfgs",
                    ),
                ),
            ]
        ),
        "hist_gradient_boosting": Pipeline(
            [
                ("preprocess", _build_preprocessor(scale_numeric=False)),
                (
                    "classifier",
                    HistGradientBoostingClassifier(
                        max_iter=config.hist_gradient_boosting.max_iter,
                        learning_rate=config.hist_gradient_boosting.learning_rate,
                        max_leaf_nodes=config.hist_gradient_boosting.max_leaf_nodes,
                        min_samples_leaf=config.hist_gradient_boosting.min_samples_leaf,
                        l2_regularization=config.hist_gradient_boosting.l2_regularization,
                        random_state=config.random_seed,
                    ),
                ),
            ]
        ),
    }


def _positive_proba(pipeline: Pipeline, features: pd.DataFrame) -> np.ndarray:
    probabilities = pipeline.predict_proba(features)
    classes = list(pipeline.classes_)
    if 1 not in classes:
        return np.zeros(len(features), dtype=float)
    return np.asarray(probabilities[:, classes.index(1)], dtype=float)


def _md_table(headers: list[str], rows: list[list[Any]]) -> str:
    lines = ["| " + " | ".join(headers) + " |", "|" + "|".join(["---"] * len(headers)) + "|"]
    for row in rows:
        lines.append("| " + " | ".join(str(cell) for cell in row) + " |")
    return "\n".join(lines)


def _rolling_origin_backtest(
    config: ModelingConfig,
    dataset_dir: Path,
    model_name: str,
    split_policy: list[dict[str, Any]],
    decision_threshold: float,
) -> dict[str, Any]:
    """Walk-forward retraining on expanding history with a 61-day embargo per fold.

    For each observed test-period month-end ``t``:
      - train on observed snapshots with ``snapshot_date <= t - 61 days`` so the
        previous labels' 60-day windows end before ``t``;
      - fit a fresh clone of the selected model pipeline;
      - evaluate on observed snapshots at ``t`` using the fixed deployment threshold.
    """
    dataset_all_path = dataset_dir / "dataset_all.parquet"
    if not dataset_all_path.exists():
        return {"folds": [], "summary": None, "note": "dataset_all.parquet not found"}
    frame = pd.read_parquet(dataset_all_path)
    frame["snapshot_date"] = pd.to_datetime(frame["snapshot_date"]).dt.date
    observed = frame[frame["label_status"].isin(["positive", "negative"])].copy()
    test_policy = next((item for item in split_policy if item.get("name") == "test"), None)
    if test_policy is None or observed.empty:
        return {"folds": [], "summary": None, "note": "No test split policy for backtest"}
    test_start = date.fromisoformat(str(test_policy["start_date"]))
    test_end = date.fromisoformat(str(test_policy["end_date"]))
    fold_dates = sorted(
        day for day in observed["snapshot_date"].unique() if test_start <= day <= test_end
    )
    folds: list[dict[str, Any]] = []
    features = list(MODEL_FEATURES)
    for fold_date in fold_dates:
        cutoff = fold_date - timedelta(days=61)
        train_rows = observed[observed["snapshot_date"] <= cutoff]
        test_rows = observed[observed["snapshot_date"] == fold_date]
        if len(train_rows) < 50 or len(test_rows) == 0:
            continue
        y_train = (train_rows["label_status"] == "positive").astype(int).to_numpy()
        y_test = (test_rows["label_status"] == "positive").astype(int).to_numpy()
        if len(set(y_train)) < 2 or len(set(y_test)) < 2:
            continue
        pipeline = _build_models(config)[model_name]
        pipeline.fit(train_rows[features], y_train)
        probabilities = _positive_proba(pipeline, test_rows[features])
        metrics = binary_metrics(y_test, probabilities, decision_threshold)
        folds.append(
            {
                "snapshot_date": fold_date.isoformat(),
                "train_cutoff_date": cutoff.isoformat(),
                "train_rows": int(len(train_rows)),
                "train_positives": int(y_train.sum()),
                "test_rows": metrics["rows"],
                "test_positives": metrics["positives"],
                "test_churn_rate": metrics["churn_rate"],
                "roc_auc": metrics["roc_auc"],
                "pr_auc": metrics["pr_auc"],
                "brier_score": metrics["brier_score"],
                "precision": metrics["precision"],
                "recall": metrics["recall"],
                "f1": metrics["f1"],
                "predicted_positive_rate": metrics["predicted_positive_rate"],
            }
        )
    if not folds:
        return {
            "folds": [],
            "summary": None,
            "note": (
                "No evaluable rolling-origin folds (insufficient history or single-class folds)"
            ),
        }

    def _mean(key: str) -> float | None:
        values = [float(fold[key]) for fold in folds if fold[key] is not None]
        return round(sum(values) / len(values), 4) if values else None

    summary = {
        "n_folds": len(folds),
        "mean_roc_auc": _mean("roc_auc"),
        "mean_pr_auc": _mean("pr_auc"),
        "mean_brier_score": _mean("brier_score"),
        "mean_precision": _mean("precision"),
        "mean_recall": _mean("recall"),
        "mean_f1": _mean("f1"),
        "method": (
            "Walk-forward retraining on expanding observed history with a 61-day embargo before "
            "each test month; each fold uses a fresh clone of the selected pipeline and the "
            "fixed validation-derived decision threshold."
        ),
    }
    return {"folds": folds, "summary": summary, "note": "Rolling-origin backtest completed"}


def _write_markdown(report: dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    comparison_rows = []
    for name, metrics in report["model_comparison"].items():
        train_m = metrics["train"]
        val_m = metrics["validation"]
        comparison_rows.append(
            [
                name,
                f"{train_m['roc_auc']:.4f}",
                f"{train_m['pr_auc']:.4f}",
                f"{val_m['roc_auc']:.4f}",
                f"{val_m['pr_auc']:.4f}",
                f"{val_m['brier_score']:.4f}",
            ]
        )
    selected = report["selected_model"]
    test_metrics = report["test_metrics"]
    threshold_metrics = report["threshold_metrics"]
    capacity_fraction = report["threshold_policy"]["capacity_fraction"]
    cost_optimal = threshold_metrics["cost_optimal"]
    risk_bands = threshold_metrics["risk_bands"]
    backtest = report.get("rolling_origin_backtest", {"folds": [], "summary": None})
    selection_rows = [
        [
            "validation",
            report["dataset"]["split_counts"]["validation"]["rows"],
            report["validation_metrics"]["churn_rate"],
            report["validation_metrics"]["roc_auc"],
            report["validation_metrics"]["pr_auc"],
            report["validation_metrics"]["precision"],
            report["validation_metrics"]["recall"],
            report["validation_metrics"]["f1"],
        ],
        [
            "test (evaluated once)",
            report["dataset"]["split_counts"]["test"]["rows"],
            test_metrics["churn_rate"],
            test_metrics["roc_auc"],
            test_metrics["pr_auc"],
            test_metrics["precision"],
            test_metrics["recall"],
            test_metrics["f1"],
        ],
    ]
    monthly_rows = [
        [
            row["snapshot_date"],
            row["rows"],
            row["positives"],
            row["churn_rate"],
            row["roc_auc"],
            row["pr_auc"],
            row["precision"],
            row["recall"],
        ]
        for row in report["temporal_stability"]["test_by_month"]
    ]
    report_lines = [
        "# Phase 7 - Churn Model Training and Evaluation Report",
        "",
        f"**Generated:** {report['trained_at_utc']}  ",
        f"**Selected model:** `{selected['name']}` (selected on validation PR-AUC)  ",
        f"**Dataset:** {report['dataset']['version_label']} "
        f"(id={report['dataset']['dataset_version_id']}, fingerprint "
        f"`{report['dataset']['dataset_fingerprint'][:16]}...`)  ",
        f"**Decision threshold (validation, cost-optimal):** "
        f"{threshold_metrics['decision_threshold']}",
        "",
        "## Setup",
        "",
        "- Unit: account at a calendar month-end snapshot.",
        "- Features: 20 numeric + 4 categorical snapshot features (feature schema v2); "
        "IDs, snapshot date, and labels are excluded.",
        "- Chronological splits with >60-day embargo between splits: "
        f"train {report['dataset']['split_counts']['train']['start_date']}.."
        f"{report['dataset']['split_counts']['train']['end_date']}, "
        f"validation {report['dataset']['split_counts']['validation']['start_date']}.."
        f"{report['dataset']['split_counts']['validation']['end_date']}, "
        f"test {report['dataset']['split_counts']['test']['start_date']}.."
        f"{report['dataset']['split_counts']['test']['end_date']}.",
        "- Model selection used train + validation only; the test split was evaluated once "
        "for the selected model.",
        "- Illustrative business cost assumptions (not causal impact estimates): "
        f"C_FN=${report['threshold_policy']['cost_assumptions']['cost_false_negative']:.0f}, "
        f"C_FP=${report['threshold_policy']['cost_assumptions']['cost_false_positive']:.0f}. "
        f"CS capacity reference: top {capacity_fraction:.0%} of accounts.",
        "",
        "## Candidate comparison (validation, default 0.5 display threshold)",
        "",
        _md_table(
            ["Model", "Train ROC-AUC", "Train PR-AUC", "Val ROC-AUC", "Val PR-AUC", "Val Brier"],
            comparison_rows,
        ),
        "",
        "## Selected model at the validation-derived decision threshold",
        "",
        _md_table(
            ["Split", "Rows", "Churn rate", "ROC-AUC", "PR-AUC", "Precision", "Recall", "F1"],
            selection_rows,
        ),
        "",
        f"Validation confusion matrix at threshold {threshold_metrics['decision_threshold']}: "
        f"`{json.dumps(report['validation_metrics']['confusion_matrix'])}`  ",
        f"Test confusion matrix at the same threshold: "
        f"`{json.dumps(test_metrics['confusion_matrix'])}`  ",
        f"Test Brier score: {test_metrics['brier_score']}",
        "",
        "### Threshold policy (validation-derived)",
        "",
        f"- Decision threshold (minimizes C_FN x FN + C_FP x FP): "
        f"**{threshold_metrics['decision_threshold']}**",
        f"- Cost-optimal validation expected cost: ${cost_optimal['expected_cost']:,.0f}, "
        f"precision {cost_optimal['precision']}, recall {cost_optimal['recall']}, "
        f"contact rate {cost_optimal['contact_rate']:.1%}",
        f"- Capacity reference threshold (top {capacity_fraction:.0%} on validation): "
        f"{threshold_metrics['capacity_threshold']}",
        f"- Risk bands: low < {risk_bands['medium']['min_probability_inclusive']} "
        f"<= medium < {risk_bands['high']['min_probability_inclusive']} <= high",
        "",
        "## Temporal stability on test months (threshold applied)",
        "",
        _md_table(
            [
                "Snapshot",
                "Rows",
                "Positives",
                "Churn rate",
                "ROC-AUC",
                "PR-AUC",
                "Precision",
                "Recall",
            ],
            monthly_rows,
        ),
        "",
        "## Rolling-origin walk-forward backtest (test-period months)",
        "",
        *(
            [
                f"- Folds: {backtest['summary']['n_folds']}; mean ROC-AUC "
                f"{backtest['summary']['mean_roc_auc']}; mean PR-AUC "
                f"{backtest['summary']['mean_pr_auc']}; mean Brier "
                f"{backtest['summary']['mean_brier_score']}; mean precision "
                f"{backtest['summary']['mean_precision']}; mean recall "
                f"{backtest['summary']['mean_recall']}",
                f"- Method: {backtest['summary']['method']}",
                "",
                _md_table(
                    [
                        "Fold snapshot",
                        "Train rows",
                        "Test rows",
                        "ROC-AUC",
                        "PR-AUC",
                        "Brier",
                        "Precision",
                        "Recall",
                    ],
                    [
                        [
                            fold["snapshot_date"],
                            fold["train_rows"],
                            fold["test_rows"],
                            fold["roc_auc"],
                            fold["pr_auc"],
                            fold["brier_score"],
                            fold["precision"],
                            fold["recall"],
                        ]
                        for fold in backtest["folds"]
                    ],
                ),
            ]
            if backtest.get("summary")
            else ["- " + str(backtest.get("note", "No evaluable folds"))]
        ),
        "",
        "## Calibration (test, quantile bins)",
        "",
        _md_table(
            ["Mean predicted", "Observed churn rate"],
            [
                [point["mean_predicted"], point["observed_rate"]]
                for point in test_metrics["calibration_curve"]
            ],
        ),
        "",
        "## Reproducibility",
        "",
        f"- Random seed: {report['random_seed']}; library versions: "
        f"`{json.dumps(report['library_versions'])}`",
        f"- Artifacts: `{report['artifact_path']}` and `{report['metadata_path']}` "
        "(git-ignored generated files).",
        f"- Dataset fingerprint: `{report['dataset']['dataset_fingerprint']}`",
        "",
        "## Limitations",
        "",
        "- All data is synthetic; metrics show the pipeline can recover the simulated signal "
        "and are not evidence of real-world performance.",
        "- Monthly test metrics are based on a limited number of snapshot dates and "
        "overlapping 60-day label windows; they show direction, not statistical certainty.",
        "- Threshold costs are illustrative assumptions; replace them with real Customer "
        "Success capacity and cost data.",
        "- Predictions are decision support, not causal estimates; retention outreach impact "
        "is not estimated here.",
        "",
    ]
    path.write_text("\n".join(report_lines), encoding="utf-8")


def train_and_evaluate(
    config: ModelingConfig | None = None,
    *,
    dataset_dir: str | Path | None = None,
    artifact_dir: str | Path | None = None,
    report_path: str | Path | None = None,
    markdown_path: str | Path | None = None,
) -> TrainOutcome:
    """Train candidate models, select on validation, evaluate once on test, and save artifacts."""
    resolved_config = (
        config if config is not None else load_modeling_config(DEFAULT_MODELING_CONFIG_PATH)
    )
    dataset_path = Path(dataset_dir or resolved_config.output_dataset_dir)
    artifacts = Path(artifact_dir or resolved_config.artifact_dir)
    report_file = Path(report_path or resolved_config.report_path)
    markdown_file = Path(markdown_path or resolved_config.report_markdown_path)
    clock = time.perf_counter()

    manifest = load_manifest(dataset_path)
    train = _load_split(dataset_path, "train")
    validation = _load_split(dataset_path, "validation")
    test = _load_split(dataset_path, "test")
    features = list(MODEL_FEATURES)
    x_train, y_train = train[features], _labels(train)
    x_validation, y_validation = validation[features], _labels(validation)
    x_test, y_test = test[features], _labels(test)
    if min(len(train), len(validation), len(test)) == 0:
        raise TrainingError("train/validation/test splits must all be non-empty")

    models = _build_models(resolved_config)
    fitted: dict[str, Pipeline] = {}
    validation_probabilities: dict[str, np.ndarray] = {}
    comparison: dict[str, dict[str, Any]] = {}
    for name, pipeline in models.items():
        pipeline.fit(x_train, y_train)
        p_train = _positive_proba(pipeline, x_train)
        p_validation = _positive_proba(pipeline, x_validation)
        fitted[name] = pipeline
        validation_probabilities[name] = p_validation
        comparison[name] = {
            "train": binary_metrics(y_train, p_train, 0.5),
            "validation": binary_metrics(y_validation, p_validation, 0.5),
        }

    def _selection_key(name: str) -> tuple[float, float, float]:
        metrics = comparison[name]["validation"]
        return (
            float(metrics["pr_auc"] or 0.0),
            float(metrics["roc_auc"] or 0.0),
            -float(metrics["brier_score"] or 1.0),
        )

    best_name = max(comparison, key=_selection_key)
    best_pipeline = fitted[best_name]
    best_validation_probs = validation_probabilities[best_name]
    policy_cfg = resolved_config.threshold_policy
    threshold_policy = build_threshold_and_band_policy(
        y_validation,
        best_validation_probs,
        cost_false_negative=policy_cfg.cost_false_negative,
        cost_false_positive=policy_cfg.cost_false_positive,
        capacity_fraction=policy_cfg.contact_capacity_fraction,
        medium_band_quantile=policy_cfg.medium_band_quantile,
    )
    decision_threshold = float(threshold_policy["decision_threshold"])
    validation_metrics = binary_metrics(y_validation, best_validation_probs, decision_threshold)
    capacity_cutoff = float(threshold_policy["capacity_threshold"])
    validation_capacity_metrics = binary_metrics(
        y_validation, best_validation_probs, capacity_cutoff
    )

    # Test split: evaluated once, for the selected model only.
    test_probs = _positive_proba(best_pipeline, x_test)
    test_metrics = binary_metrics(y_test, test_probs, decision_threshold)
    test_capacity_metrics = binary_metrics(y_test, test_probs, capacity_cutoff)
    test_bands = assign_risk_band(test_probs, threshold_policy)
    band_summary = {
        band: {
            "predicted_accounts": int(np.sum(test_bands == band)),
            "actual_churn_rate": round(float(y_test[test_bands == band].mean()), 4)
            if np.any(test_bands == band)
            else None,
        }
        for band in ("low", "medium", "high")
    }
    top_k_count = max(1, int(round(len(y_test) * resolved_config.top_k_fraction)))
    order = np.argsort(-test_probs)
    top_k_labels = y_test[order[:top_k_count]]
    top_k_summary = {
        "k_fraction": resolved_config.top_k_fraction,
        "k": top_k_count,
        "positives_captured": int(top_k_labels.sum()),
        "total_positives": int(y_test.sum()),
        "recall_at_k": round(float(top_k_labels.sum() / max(1, y_test.sum())), 4),
        "precision_at_k": round(float(top_k_labels.mean()), 4),
        "lift_vs_base_rate": round(float(top_k_labels.mean() / max(1e-9, float(y_test.mean()))), 2),
    }

    feature_baseline: dict[str, Any] = {}
    for feature in features:
        column = train[feature]
        if feature in NUMERIC_FEATURES:
            value = float(column.median())
            feature_baseline[feature] = value if np.isfinite(value) else 0.0
        else:
            modes = column.mode()
            feature_baseline[feature] = str(modes.iloc[0]) if len(modes) else ""

    trained_at = datetime.now(UTC).isoformat()
    metadata: dict[str, Any] = {
        "model_name": best_name,
        "decision_threshold": decision_threshold,
        "risk_bands": threshold_policy["risk_bands"],
        "threshold_policy": threshold_policy,
        "trained_at_utc": trained_at,
        "random_seed": resolved_config.random_seed,
        "features": {
            "model_features": features,
            "numeric_features": list(NUMERIC_FEATURES),
            "categorical_features": list(CATEGORICAL_FEATURES),
            "feature_baseline": feature_baseline,
        },
        "hyperparameters": {
            "logistic_regression": resolved_config.logistic.model_dump(),
            "hist_gradient_boosting": resolved_config.hist_gradient_boosting.model_dump(),
        },
        "dataset": {
            "dataset_version_id": manifest["dataset_version_id"],
            "version_label": manifest["version_label"],
            "dataset_fingerprint": manifest["dataset_fingerprint"],
            "feature_schema_version": manifest["feature_schema_version"],
            "seed": manifest["seed"],
            "config_hash": manifest["config_hash"],
            "split_counts": manifest["split_counts"],
            "split_policy": manifest["split_policy"],
        },
        "validation_metrics": validation_metrics,
        "test_metrics": test_metrics,
        "library_versions": {
            "python": platform.python_version(),
            "scikit_learn": sklearn.__version__,
            "numpy": np.__version__,
            "pandas": pd.__version__,
        },
    }

    artifacts.mkdir(parents=True, exist_ok=True)
    artifact_path = artifacts / "model.joblib"
    joblib.dump({"pipeline": best_pipeline, "metadata": metadata}, artifact_path)
    metadata_path = artifacts / "metadata.json"
    metadata_path.write_text(json.dumps(metadata, indent=2, default=str), encoding="utf-8")

    backtest = _rolling_origin_backtest(
        resolved_config,
        dataset_path,
        best_name,
        list(manifest.get("split_policy", [])),
        decision_threshold,
    )
    metadata["rolling_origin_backtest_summary"] = backtest.get("summary")

    report: dict[str, Any] = {
        "trained_at_utc": trained_at,
        "duration_seconds": round(time.perf_counter() - clock, 3),
        "random_seed": resolved_config.random_seed,
        "dataset": metadata["dataset"],
        "model_comparison": comparison,
        "rolling_origin_backtest": backtest,
        "selected_model": {
            "name": best_name,
            "selection_metric": "validation_pr_auc",
            "hyperparameters": metadata["hyperparameters"],
        },
        "validation_metrics": validation_metrics,
        "test_metrics": test_metrics,
        "threshold_policy": threshold_policy,
        "threshold_metrics": {**threshold_policy, **{}},
        "validation_capacity_threshold_metrics": validation_capacity_metrics,
        "test_capacity_threshold_metrics": test_capacity_metrics,
        "test_risk_band_summary": band_summary,
        "test_top_k_summary": top_k_summary,
        "temporal_stability": {
            "validation_by_month": monthly_metrics(
                validation, best_validation_probs, decision_threshold
            ),
            "test_by_month": monthly_metrics(test, test_probs, decision_threshold),
        },
        "library_versions": metadata["library_versions"],
        "artifact_path": str(artifact_path),
        "metadata_path": str(metadata_path),
    }
    report_file.parent.mkdir(parents=True, exist_ok=True)
    report_file.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    _write_markdown(report, markdown_file)

    return TrainOutcome(
        model_name=best_name,
        decision_threshold=decision_threshold,
        artifact_path=str(artifact_path),
        metadata_path=str(metadata_path),
        report_path=str(report_file),
        markdown_path=str(markdown_file),
        validation_pr_auc=validation_metrics["pr_auc"],
        test_pr_auc=test_metrics["pr_auc"],
        test_roc_auc=test_metrics["roc_auc"],
    )

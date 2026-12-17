"""Evaluation metrics, cost-based thresholding, and risk bands."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)


def binary_metrics(
    labels: np.ndarray | pd.Series,
    probabilities: np.ndarray,
    threshold: float,
) -> dict[str, Any]:
    """Compute discrimination, threshold, confusion, and calibration metrics."""
    y_true = np.asarray(labels, dtype=int)
    probs = np.clip(np.asarray(probabilities, dtype=float), 0.0, 1.0)
    predicted = (probs >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, predicted, labels=[0, 1]).ravel()
    has_both_classes = len(np.unique(y_true)) == 2
    precision = precision_score(y_true, predicted, zero_division=0)
    recall = recall_score(y_true, predicted, zero_division=0)
    f1 = f1_score(y_true, predicted, zero_division=0)
    result: dict[str, Any] = {
        "rows": int(len(y_true)),
        "positives": int(y_true.sum()),
        "churn_rate": round(float(y_true.mean()), 4) if len(y_true) else None,
        "threshold": round(float(threshold), 6),
        "predicted_positive_rate": round(float(predicted.mean()), 4) if len(predicted) else 0.0,
        "roc_auc": round(float(roc_auc_score(y_true, probs)), 4) if has_both_classes else None,
        "pr_auc": round(float(average_precision_score(y_true, probs)), 4)
        if has_both_classes
        else None,
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1": round(float(f1), 4),
        "brier_score": round(float(brier_score_loss(y_true, probs)), 4) if len(y_true) else None,
        "confusion_matrix": {
            "true_negative": int(tn),
            "false_positive": int(fp),
            "false_negative": int(fn),
            "true_positive": int(tp),
        },
    }
    if has_both_classes:
        try:
            prob_true, prob_pred = calibration_curve(y_true, probs, n_bins=8, strategy="quantile")
            result["calibration_curve"] = [
                {"mean_predicted": round(float(pred), 4), "observed_rate": round(float(obs), 4)}
                for pred, obs in zip(prob_pred, prob_true, strict=True)
            ]
        except ValueError:
            result["calibration_curve"] = []
    else:
        result["calibration_curve"] = []
    return result


def select_cost_threshold(
    labels: np.ndarray | pd.Series,
    probabilities: np.ndarray,
    *,
    cost_false_negative: float,
    cost_false_positive: float,
) -> dict[str, Any]:
    """Pick the validation probability threshold minimizing expected business cost."""
    y_true = np.asarray(labels, dtype=int)
    probs = np.asarray(probabilities, dtype=float)
    positives = int(y_true.sum())
    negatives = int(len(y_true) - positives)
    grid = np.unique(np.quantile(probs, np.linspace(0.01, 0.99, 197)))
    best: dict[str, Any] | None = None
    for threshold in grid:
        predicted = probs >= threshold
        tp = int(np.sum(predicted & (y_true == 1)))
        fp = int(np.sum(predicted & (y_true == 0)))
        fn = positives - tp
        expected_cost = cost_false_negative * fn + cost_false_positive * fp
        false_positive_rate = fp / negatives if negatives else 0.0
        row = {
            "threshold": round(float(threshold), 6),
            "expected_cost": round(float(expected_cost), 2),
            "true_positives": tp,
            "false_positives": fp,
            "false_negatives": fn,
            "precision": round(tp / (tp + fp), 4) if (tp + fp) else 0.0,
            "recall": round(tp / positives, 4) if positives else 0.0,
            "contact_rate": round(float(predicted.mean()), 4),
            "false_positive_rate": round(float(false_positive_rate), 4),
        }
        if best is None or (row["expected_cost"], -row["threshold"]) < (
            best["expected_cost"],
            -best["threshold"],
        ):
            best = row
    assert best is not None
    return best


def capacity_threshold(validation_probabilities: np.ndarray, capacity_fraction: float) -> float:
    """Probability cutoff that contacts roughly ``capacity_fraction`` of accounts."""
    probs = np.asarray(validation_probabilities, dtype=float)
    return float(np.quantile(probs, 1.0 - capacity_fraction, method="higher"))


def build_threshold_and_band_policy(
    validation_labels: np.ndarray | pd.Series,
    validation_probabilities: np.ndarray,
    *,
    cost_false_negative: float,
    cost_false_positive: float,
    capacity_fraction: float,
    medium_band_quantile: float,
) -> dict[str, Any]:
    """Build validation-derived contact threshold and low/medium/high risk bands."""
    cost_result = select_cost_threshold(
        validation_labels,
        validation_probabilities,
        cost_false_negative=cost_false_negative,
        cost_false_positive=cost_false_positive,
    )
    cost_threshold = float(cost_result["threshold"])
    capacity_cutoff = capacity_threshold(validation_probabilities, capacity_fraction)
    medium_lower = min(
        cost_threshold,
        float(np.quantile(validation_probabilities, medium_band_quantile, method="higher")),
    )
    risk_bands = {
        "high": {"min_probability_inclusive": round(cost_threshold, 6)},
        "medium": {
            "min_probability_inclusive": round(medium_lower, 6),
            "max_probability_exclusive": round(cost_threshold, 6),
        },
        "low": {"max_probability_exclusive": round(medium_lower, 6)},
    }
    return {
        "decision_threshold": round(cost_threshold, 6),
        "cost_optimal": cost_result,
        "capacity_threshold": round(capacity_cutoff, 6),
        "capacity_fraction": capacity_fraction,
        "medium_band_lower_threshold": round(medium_lower, 6),
        "risk_bands": risk_bands,
        "cost_assumptions": {
            "cost_false_negative": cost_false_negative,
            "cost_false_positive": cost_false_positive,
        },
    }


def assign_risk_band(probabilities: np.ndarray, policy: dict[str, Any]) -> np.ndarray:
    """Return risk band labels ('low', 'medium', 'high') for probabilities."""
    probs = np.asarray(probabilities, dtype=float)
    high = float(policy["risk_bands"]["high"]["min_probability_inclusive"])
    medium = float(policy["risk_bands"]["medium"]["min_probability_inclusive"])
    bands = np.where(probs >= high, "high", np.where(probs >= medium, "medium", "low"))
    return bands


def monthly_metrics(
    frame: pd.DataFrame,
    probabilities: np.ndarray,
    threshold: float,
) -> list[dict[str, Any]]:
    """Compute per-snapshot-month discrimination and threshold metrics."""
    working = frame[["snapshot_date", "label_status"]].copy()
    working["y_true"] = (working["label_status"] == "positive").astype(int)
    working["probability"] = probabilities
    rows: list[dict[str, Any]] = []
    for snapshot_date, group in working.groupby("snapshot_date", sort=True):
        labels = group["y_true"].to_numpy()
        probs = group["probability"].to_numpy()
        metrics = binary_metrics(labels, probs, threshold)
        rows.append(
            {
                "snapshot_date": str(snapshot_date),
                "rows": metrics["rows"],
                "positives": metrics["positives"],
                "churn_rate": metrics["churn_rate"],
                "roc_auc": metrics["roc_auc"],
                "pr_auc": metrics["pr_auc"],
                "precision": metrics["precision"],
                "recall": metrics["recall"],
                "predicted_positive_rate": metrics["predicted_positive_rate"],
            }
        )
    return rows

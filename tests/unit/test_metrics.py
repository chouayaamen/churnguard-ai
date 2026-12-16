"""Tests for the Phase 3 measurement and overlap report."""

from __future__ import annotations

from typing import Any

import pytest

from churnguard.generation.metrics import (
    FULL_SCALE_ACCOUNT_COUNT,
    PROXY_FEATURES,
    roc_auc,
)
from churnguard.generation.records import GeneratedDataset


def test_roc_auc_handles_perfect_reversed_and_tied_scores() -> None:
    assert roc_auc([0, 0, 1, 1], [0.1, 0.2, 0.8, 0.9]) == pytest.approx(1.0)
    assert roc_auc([0, 0, 1, 1], [0.9, 0.8, 0.2, 0.1]) == pytest.approx(0.0)
    assert roc_auc([0, 1, 0, 1], [0.5, 0.5, 0.5, 0.5]) == pytest.approx(0.5)
    assert roc_auc([0, 0, 0], [0.1, 0.2, 0.3]) is None
    assert roc_auc([1, 1], [0.1, 0.2]) is None


def test_report_sections_and_row_counts(
    prototype_report: dict[str, Any], prototype_dataset: GeneratedDataset
) -> None:
    assert set(prototype_report["row_counts"]) == set(prototype_dataset.row_counts())
    assert prototype_report["row_counts"] == prototype_dataset.row_counts()
    assert prototype_report["seed"] == 42
    assert prototype_report["account_count"] == 500
    assert prototype_report["history_months"] == 6
    assert prototype_report["content_hash"] == prototype_dataset.content_hash()
    assert len(prototype_report["config_hash"]) == 64

    lifecycle = prototype_report["lifecycle"]
    assert lifecycle["subscriptions"] == prototype_report["row_counts"]["subscriptions"]
    assert lifecycle["churned_subscriptions"] == (
        lifecycle["voluntary_churn_episodes"] + lifecycle["involuntary_churn_episodes"]
    )
    assert (
        lifecycle["periods"] == lifecycle["invoices"] == prototype_report["row_counts"]["invoices"]
    )

    engagement = prototype_report["engagement"]
    assert engagement["active_account_days"] > 0
    assert engagement["events_per_active_account_day"] == pytest.approx(
        prototype_report["row_counts"]["activity_events"] / engagement["active_account_days"],
        abs=1e-4,
    )
    assert 3.0 <= engagement["events_per_active_account_day"] <= 10.0


def test_prevalence_proxy_and_target_are_reported(prototype_report: dict[str, Any]) -> None:
    proxy = prototype_report["label_proxy"]

    assert proxy["target_60d_prevalence"] == 0.045
    assert proxy["observations"] > 0
    assert proxy["positives"] > 0
    assert proxy["estimated_prevalence"] == pytest.approx(
        proxy["positives"] / proxy["observations"], abs=1e-4
    )
    assert 0.01 < proxy["estimated_prevalence"] < 0.10


def test_overlap_metrics_show_learnable_but_not_deterministic_churn(
    prototype_report: dict[str, Any],
) -> None:
    overlap = prototype_report["proxy_snapshot_overlap"]
    features = overlap["features"]

    assert overlap["snapshot_dates"] > 0
    assert overlap["positives"] > 0
    assert overlap["negatives"] > overlap["positives"]
    assert set(features) == set(PROXY_FEATURES)
    assert overlap["max_abs_auc"] is not None
    assert 0.55 <= overlap["max_abs_auc"] < 0.85
    for feature, values in features.items():
        assert values["auc"] is not None
        assert values["abs_auc"] is not None
        assert values["abs_auc"] < 0.90, f"{feature} nearly separates churn deterministically"
    # More product engagement should be associated with lower churn risk.
    assert features["logins_30d"]["auc"] < 0.5
    assert features["logins_30d"]["positive_mean"] < features["logins_30d"]["negative_mean"]
    # Support tickets and failed payments should point toward higher risk.
    assert features["support_tickets_30d"]["auc"] > 0.5
    assert features["failed_payments_90d"]["auc"] > 0.5


def test_projection_to_full_scale_uses_stock_and_flow_scaling(
    prototype_report: dict[str, Any],
) -> None:
    projection = prototype_report["projection_to_full_scale"]
    counts = prototype_report["row_counts"]
    engagement = prototype_report["engagement"]

    assert projection["target_accounts"] == FULL_SCALE_ACCOUNT_COUNT == 15_000
    assert projection["target_history_months"] == 24
    assert projection["scale_factor"] == pytest.approx(120.0)
    projected = projection["row_counts"]
    assert projected["accounts"] == 15_000
    assert projected["account_users"] == round(counts["account_users"] * 30)
    assert projected["subscriptions"] == round(counts["subscriptions"] * 30)
    assert projected["activity_events"] == round(
        engagement["events_per_active_account_day"] * projection["active_account_days"]
    )
    assert 20_000_000 <= projected["activity_events"] <= 40_000_000
    assert 4_000_000 <= projection["active_account_days"] <= 6_500_000

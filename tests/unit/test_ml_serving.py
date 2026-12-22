"""End-to-end tests for training, explainability, scoring, API, and dashboard helpers."""

from __future__ import annotations

import csv
import io
import json
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from churnguard.api import assistant
from churnguard.api.main import create_app
from churnguard.dashboard.app import format_currency, risk_badge, risk_table
from churnguard.features.schema import (
    DEFAULT_SPLIT_POLICY,
    MODEL_FEATURES,
)
from churnguard.modeling.config import ModelingConfig
from churnguard.modeling.explain import run_explainability
from churnguard.modeling.serve_data import build_scored_accounts
from churnguard.modeling.train import train_and_evaluate


def _synthetic_frame(n: int, rng: np.random.Generator, start_id: int) -> pd.DataFrame:
    frame = pd.DataFrame(index=range(n))
    frame["account_id"] = np.arange(start_id, start_id + n)
    frame["snapshot_date"] = date(2024, 10, 31)
    frame["country_code"] = "US"
    frame["dataset_version_id"] = 1
    frame["subscription_id"] = frame["account_id"]
    frame["plan_id"] = 1
    frame["tenure_days"] = rng.integers(15, 720, size=n)
    frame["days_to_renewal"] = rng.integers(1, 366, size=n)
    frame["mrr"] = rng.choice([49.0, 199.0, 799.0], size=n)
    frame["mrr_change_30d"] = rng.choice([None, 0.0, 50.0, -50.0], size=n)
    frame["active_users_30d"] = rng.integers(0, 25, size=n)
    frame["logins_30d"] = rng.poisson(28, size=n)
    frame["logins_60d"] = frame["logins_30d"] + rng.poisson(25, size=n)
    frame["logins_90d"] = frame["logins_60d"] + rng.poisson(25, size=n)
    frame["active_days_30d"] = np.minimum(frame["logins_30d"], rng.integers(0, 31, size=n))
    frame["active_days_60d"] = frame["active_days_30d"] + rng.integers(0, 25, size=n)
    frame["active_days_90d"] = frame["active_days_60d"] + rng.integers(0, 25, size=n)
    frame["events_30d"] = frame["logins_30d"] * rng.integers(3, 7, size=n)
    frame["feature_adoption_count"] = rng.integers(0, 9, size=n)
    frame["support_tickets_30d"] = rng.poisson(0.3, size=n)
    frame["high_priority_tickets_30d"] = rng.poisson(0.08, size=n)
    frame["unresolved_tickets_at_snapshot"] = rng.poisson(0.2, size=n)
    frame["avg_resolution_hours_90d"] = rng.choice([None, 4.0, 12.0, 30.0], size=n)
    frame["failed_payments_90d"] = rng.poisson(0.15, size=n)
    frame["days_since_last_successful_payment"] = rng.choice([None, 5, 20, 45], size=n)
    frame["plan_changes_90d"] = rng.poisson(0.1, size=n)
    frame["plan_code"] = rng.choice(
        ["starter", "professional", "enterprise"], size=n, p=[0.4, 0.4, 0.2]
    )
    frame["billing_cycle"] = rng.choice(["monthly", "annual"], size=n, p=[0.65, 0.35])
    frame["company_size"] = rng.choice(
        ["startup", "small_business", "medium_business", "large_enterprise"],
        size=n,
        p=[0.35, 0.35, 0.2, 0.1],
    )
    frame["industry"] = rng.choice(
        ["technology", "retail", "healthcare", "financial_services"], size=n
    )
    logit = (
        -1.4
        - 0.05 * (frame["logins_30d"] - 28)
        - 0.08 * (frame["active_days_30d"] - 16)
        - 0.25 * (frame["feature_adoption_count"] - 4)
        + 1.2 * frame["failed_payments_90d"]
        + 0.6 * frame["high_priority_tickets_30d"]
        + 0.6 * (frame["support_tickets_30d"] >= 1)
        + 0.5 * (frame["plan_code"] == "starter")
        - 0.4 * (frame["company_size"] == "large_enterprise")
        + rng.normal(0, 0.5, size=n)
    )
    probability = 1.0 / (1.0 + np.exp(-logit))
    churned = rng.random(n) < probability
    frame["label_status"] = np.where(churned, "positive", "negative")
    frame["churn_within_horizon"] = churned
    frame["target_churn_date"] = [date(2024, 12, 15) if flag else None for flag in churned]
    return frame


def _build_synthetic_dataset(base: Path) -> Path:
    rng = np.random.default_rng(42)
    data_dir = base / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    frames: dict[str, pd.DataFrame] = {}
    next_id = 1
    for name, rows in (("train", 1400), ("validation", 600), ("test", 700)):
        frames[name] = _synthetic_frame(rows, rng, next_id)
        next_id += rows + 1000
        frames[name]["split"] = name
        frames[name]["is_observed_label"] = True
    all_frame = pd.concat(frames.values(), ignore_index=True)
    for name, frame in frames.items():
        frame.to_parquet(data_dir / f"{name}.parquet", index=False)
    all_frame.to_parquet(data_dir / "dataset_all.parquet", index=False)
    windows = {window.name: window for window in DEFAULT_SPLIT_POLICY}
    split_counts = {}
    for name, frame in frames.items():
        positives = int((frame["label_status"] == "positive").sum())
        split_counts[name] = {
            "start_date": windows[name].start_date.isoformat(),
            "end_date": windows[name].end_date.isoformat(),
            "rows": int(len(frame)),
            "positives": positives,
            "negatives": int(len(frame) - positives),
            "churn_rate": round(positives / len(frame), 4),
        }
    manifest: dict[str, Any] = {
        "dataset_version_id": 1,
        "version_label": "synthetic-unit-test",
        "observation_start_date": "2023-01-01",
        "observation_end_date": "2024-12-31",
        "seed": 42,
        "config_hash": "f" * 64,
        "generator_version": "test",
        "feature_schema_version": "v2",
        "label_definition_version": "d1-d5-v1",
        "split_policy": [
            {
                "name": window.name,
                "start_date": window.start_date.isoformat(),
                "end_date": window.end_date.isoformat(),
            }
            for window in DEFAULT_SPLIT_POLICY
        ],
        "split_counts": split_counts,
        "dataset_fingerprint": "e" * 64,
        "files": {},
    }
    (data_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return data_dir


def _modeling_config(base: Path) -> ModelingConfig:
    return ModelingConfig.model_validate(
        {
            "random_seed": 42,
            "output_dataset_dir": str(base / "data"),
            "artifact_dir": str(base / "models"),
            "report_path": str(base / "reports" / "modeling_report.json"),
            "report_markdown_path": str(base / "reports" / "modeling_report.md"),
            "threshold_policy": {
                "cost_false_negative": 2400.0,
                "cost_false_positive": 150.0,
                "contact_capacity_fraction": 0.05,
                "medium_band_quantile": 0.75,
            },
            "logistic": {"C": 1.0, "max_iter": 500},
            "hist_gradient_boosting": {
                "max_iter": 80,
                "learning_rate": 0.08,
                "max_leaf_nodes": 15,
                "min_samples_leaf": 20,
                "l2_regularization": 1.0,
            },
            "top_k_fraction": 0.05,
        }
    )


@pytest.fixture(scope="module")
def trained_pipeline(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    base = tmp_path_factory.mktemp("ml_pipeline")
    data_dir = _build_synthetic_dataset(base)
    config = _modeling_config(base)
    train_outcome = train_and_evaluate(config)
    explain_outcome = run_explainability(
        dataset_dir=data_dir,
        artifact_dir=base / "models",
        report_path=base / "reports" / "explainability_report.json",
        markdown_path=base / "reports" / "explain.md",
        sample_size=300,
        top_accounts=4,
    )
    score_outcome = build_scored_accounts(
        dataset_dir=data_dir,
        artifact_dir=base / "models",
        output_path=data_dir / "scored_accounts.parquet",
    )
    app = create_app(
        data_dir / "scored_accounts.parquet",
        base / "models" / "model.joblib",
        dataset_dir=data_dir,
        modeling_report_path=base / "reports" / "modeling_report.json",
        explainability_report_path=base / "reports" / "explainability_report.json",
    )
    return {
        "base": base,
        "data_dir": data_dir,
        "config": config,
        "train": train_outcome,
        "explain": explain_outcome,
        "score": score_outcome,
        "app": app,
    }


def test_training_selects_model_saves_artifact_and_reports(
    trained_pipeline: dict[str, Any],
) -> None:
    outcome = trained_pipeline["train"]
    base: Path = trained_pipeline["base"]
    assert outcome.model_name in {"logistic_regression", "hist_gradient_boosting"}
    assert outcome.validation_pr_auc is not None and outcome.validation_pr_auc > 0.20
    assert outcome.test_pr_auc is not None and outcome.test_pr_auc > 0.15
    assert outcome.test_roc_auc is not None and outcome.test_roc_auc > 0.65
    assert Path(outcome.artifact_path).exists()
    assert Path(outcome.metadata_path).exists()
    metadata = json.loads(Path(outcome.metadata_path).read_text(encoding="utf-8"))
    assert metadata["features"]["model_features"] == list(MODEL_FEATURES)
    assert set(metadata["features"]["feature_baseline"]) == set(MODEL_FEATURES)
    assert metadata["threshold_policy"]["decision_threshold"] == outcome.decision_threshold
    assert set(metadata["risk_bands"]) == {"low", "medium", "high"}

    report = json.loads((base / "reports" / "modeling_report.json").read_text(encoding="utf-8"))
    assert set(report["model_comparison"]) == {
        "dummy_prior",
        "logistic_regression",
        "hist_gradient_boosting",
    }
    assert report["selected_model"]["name"] == outcome.model_name
    assert report["test_metrics"]["confusion_matrix"].keys() == {
        "true_negative",
        "false_positive",
        "false_negative",
        "true_positive",
    }
    assert report["test_metrics"]["calibration_curve"]
    assert report["test_top_k_summary"]["k"] >= 1
    assert len(report["temporal_stability"]["test_by_month"]) >= 1
    markdown = (base / "reports" / "modeling_report.md").read_text(encoding="utf-8")
    assert "Candidate comparison" in markdown
    assert "Limitations" in markdown


def test_explainability_and_scoring_outputs(trained_pipeline: dict[str, Any]) -> None:
    outcome = trained_pipeline["explain"]
    base: Path = trained_pipeline["base"]
    assert outcome.selected_model in {"logistic_regression", "hist_gradient_boosting"}
    assert 1 <= len(outcome.top_global_features) <= 15
    report = json.loads(
        (base / "reports" / "explainability_report.json").read_text(encoding="utf-8")
    )
    assert len(report["global_permutation_importance"]["features"]) == 24
    assert len(report["local_explanations"]) == 4
    for explanation in report["local_explanations"]:
        assert 0.0 <= explanation["churn_probability"] <= 1.0
        assert len(explanation["top_reasons"]) == 6
        contributions = [abs(reason["contribution"]) for reason in explanation["top_reasons"]]
        assert contributions == sorted(contributions, reverse=True)
        assert "not causal" in explanation["method"]
    assert "segmentation" in report
    assert "segments" in report["segmentation"] or report["segmentation"]["useful"] is False
    markdown = (base / "reports" / "explain.md").read_text(encoding="utf-8")
    assert "Global feature importance" in markdown

    score = trained_pipeline["score"]
    assert score.scored_accounts == 1400 + 600 + 700
    assert (
        score.high_risk_accounts + score.medium_risk_accounts + score.low_risk_accounts
        == score.scored_accounts
    )
    threshold_scores_path = trained_pipeline["data_dir"] / "threshold_scores.parquet"
    assert threshold_scores_path.exists()
    threshold_scores = pd.read_parquet(threshold_scores_path)
    assert set(threshold_scores["split"]) == {"validation", "test"}
    assert set(threshold_scores["label"]).issubset({0, 1})
    assert len(threshold_scores) == 600 + 700
    scored_path = trained_pipeline["data_dir"] / "scored_accounts.parquet"
    scored = pd.read_parquet(scored_path)
    assert scored["churn_probability"].is_monotonic_decreasing
    assert list(scored["risk_rank"]) == list(range(1, len(scored) + 1))


def test_api_endpoints_with_scored_accounts(trained_pipeline: dict[str, Any]) -> None:
    app = trained_pipeline["app"]
    with TestClient(app) as client:
        health_response = client.get("/health")
        assert health_response.status_code == 200, health_response.text
        health = health_response.json()
        assert health["status"] == "ok"
        assert health["scored_accounts"] == 2700
        assert health["snapshot_date"] == "2024-10-31"

        info = client.get("/model/info").json()
        assert info["features"]["model_features"] == list(MODEL_FEATURES)
        assert info["serving_snapshot_date"] == "2024-10-31"
        assert "test_metrics" in info

        listed = client.get("/accounts", params={"limit": 10}).json()
        assert listed["total"] == 2700
        assert len(listed["items"]) == 10
        probabilities = [item["churn_probability"] for item in listed["items"]]
        assert probabilities == sorted(probabilities, reverse=True)
        top_account_id = listed["items"][0]["account_id"]

        high = client.get("/accounts", params={"risk_band": "high", "limit": 200}).json()
        assert all(item["risk_band"] == "high" for item in high["items"])
        assert high["total"] >= 1
        starter = client.get("/accounts", params={"plan": "starter", "limit": 200}).json()
        assert all(item["plan_code"] == "starter" for item in starter["items"])
        filtered = client.get("/accounts", params={"min_probability": 0.5, "limit": 200}).json()
        assert all(item["churn_probability"] >= 0.5 for item in filtered["items"])
        assert client.get("/accounts", params={"limit": 500}).status_code == 422

        detail = client.get(f"/accounts/{top_account_id}").json()
        assert detail["account_id"] == top_account_id
        assert set(detail["features"]) == set(MODEL_FEATURES)
        assert client.get("/accounts/99999999").status_code == 404

        explanation = client.get(f"/accounts/{top_account_id}/explanation").json()
        assert explanation["account_id"] == top_account_id
        assert len(explanation["top_reasons"]) == 6
        assert "not causal" in explanation["disclaimer"].lower()
        assert client.get("/accounts/99999999/explanation").status_code == 404

        summary = client.get("/analytics/summary").json()
        assert summary["total_accounts"] == 2700
        band_total = sum(summary["risk_bands"][b]["accounts"] for b in ("high", "medium", "low"))
        assert band_total == 2700
        assert (
            abs(
                sum(summary["risk_bands"][b]["mrr"] for b in ("high", "medium", "low"))
                - summary["total_mrr"]
            )
            < 0.1
        )
        assert set(summary["by_plan"]) <= {"starter", "professional", "enterprise"}
        assert "exposure_note" in summary

        scenario = client.get(
            "/analytics/retention-scenario",
            params={
                "risk_band": "high",
                "contact_coverage_fraction": 0.5,
                "hypothetical_success_rate": 0.2,
            },
        ).json()
        assert scenario["risk_band"] == "high"
        assert scenario["contacted_accounts"] == round(scenario["accounts_in_band"] * 0.5)
        assert scenario["simulated_monthly_mrr_preserved"] == pytest.approx(
            scenario["contacted_mrr"] * 0.2, abs=0.01
        )
        assert "not a causal estimate" in scenario["disclaimer"].lower()
        assert (
            client.get("/analytics/retention-scenario", params={"risk_band": "extreme"}).status_code
            == 422
        )
        assert (
            client.get(
                "/analytics/retention-scenario", params={"hypothetical_success_rate": 1.5}
            ).status_code
            == 422
        )


def test_extended_analytics_history_model_lab_and_threshold_endpoints(
    trained_pipeline: dict[str, Any],
) -> None:
    app = trained_pipeline["app"]
    data_dir: Path = trained_pipeline["data_dir"]
    scored = pd.read_parquet(data_dir / "scored_history.parquet")
    assert len(scored) == 2700
    assert "churn_probability" in scored.columns

    with TestClient(app) as client:
        priority = client.get("/accounts", params={"sort": "priority_desc", "limit": 200}).json()
        assert len(priority["items"]) == 200
        scores = [item["priority_score"] for item in priority["items"]]
        assert scores == sorted(scores, reverse=True)
        top = priority["items"][0]
        assert {"priority_score", "renewal_date", "top_driver", "top_driver_contribution"} <= set(
            top
        )
        assert -1.0 <= top["top_driver_contribution"] <= 1.0
        search_payload = client.get(
            "/accounts", params={"search": str(top["account_id"]), "limit": 200}
        ).json()
        assert search_payload["total"] >= 1
        assert any(item["account_id"] == top["account_id"] for item in search_payload["items"])
        annual = client.get("/accounts", params={"billing_cycle": "annual", "limit": 200}).json()
        assert all(item["billing_cycle"] == "annual" for item in annual["items"])
        renewal_sorted = client.get(
            "/accounts", params={"sort": "renewal_asc", "limit": 200}
        ).json()["items"]
        days = [item["days_to_renewal"] for item in renewal_sorted]
        assert days == sorted(days)

        history = client.get(f"/accounts/{top['account_id']}/history").json()
        assert len(history["snapshots"]) == 1
        assert history["snapshots"][0]["snapshot_date"] == "2024-10-31"
        assert "churn_probability" in history["snapshots"][0]

        explanation = client.get(f"/accounts/{top['account_id']}/explanation").json()
        assert explanation["summary_sentences"]
        assert "Predicted 60-day churn probability" in explanation["summary_sentences"][0]
        assert explanation["playbook_suggestions"]
        assert "not causal" in explanation["playbook_disclaimer"].lower()
        assert {"title", "urgency", "rationale", "suggested_action"} <= set(
            explanation["playbook_suggestions"][0]
        )

        summary = client.get("/analytics/summary").json()
        mrr_history = client.get("/analytics/mrr-at-risk-history").json()
        assert len(mrr_history["months"]) == 1
        month = mrr_history["months"][0]
        assert month["accounts"] == 2700
        assert month["mrr"] == pytest.approx(summary["total_mrr"], abs=0.1)
        assert month["high_mrr"] + month["medium_mrr"] + month["low_mrr"] == pytest.approx(
            summary["total_mrr"], abs=0.1
        )
        assert month["observed_churn_rate"] is not None

        renewals = client.get("/analytics/renewals").json()
        assert len(renewals["months"]) == 12
        assert renewals["months"][0]["month"] == "2024-11"
        assert renewals["total_accounts"] == 2700
        assert renewals["total_mrr"] == pytest.approx(summary["total_mrr"], abs=0.1)
        assert (
            client.get("/analytics/renewals", params={"plan": "starter"}).json()["total_accounts"]
            <= 2700
        )

        segments = client.get("/analytics/segments").json()
        assert set(segments["dimensions"]) == {"plan", "company_size", "billing_cycle", "industry"}
        assert sum(row["accounts"] for row in segments["dimensions"]["plan"]) == 2700
        assert all(row["observed_churn_rate"] is not None for row in segments["dimensions"]["plan"])

        matrix = client.get("/analytics/risk-value-matrix").json()
        assert sum(cell["accounts"] for cell in matrix["cells"]) == 2700
        assert matrix["total_accounts"] == 2700
        assert len(matrix["matrix"]) == len(matrix["probability_bins"]) == 5
        assert all(len(row) == len(matrix["mrr_tiers"]) == 3 for row in matrix["matrix"])

        report = client.get("/model/report").json()
        assert report["selected_model"]["name"] == trained_pipeline["train"].model_name
        explain = client.get("/model/explain").json()
        assert "shap" in explain and "segmentation" in explain
        dataset = client.get("/model/dataset").json()
        assert dataset["manifest"]["version_label"] == "synthetic-unit-test"
        assert dataset["documentation"]["github"].startswith("https://github.com/")

        threshold = client.get(
            "/model/threshold-analysis",
            params={
                "cost_false_negative": 2400,
                "cost_false_positive": 150,
                "capacity_fraction": 0.05,
            },
        ).json()
        assert len(threshold["grid"]) > 5
        assert 0 < threshold["optimal"]["threshold"] <= 1
        assert threshold["optimal"]["validation"]["rows"] == 600
        assert threshold["optimal"]["test"]["rows"] == 700
        assert threshold["capacity"]["validation"]["predicted_positive_rate"] > 0
        assert threshold["optimal"]["validation"]["confusion_matrix"].keys() == {
            "true_negative",
            "false_positive",
            "false_negative",
            "true_positive",
        }
        changed = client.get(
            "/model/threshold-analysis",
            params={
                "cost_false_negative": 100,
                "cost_false_positive": 1000,
                "capacity_fraction": 0.10,
            },
        ).json()
        assert changed["cost_false_negative"] == 100
        assert changed["cost_false_positive"] == 1000
        assert changed["capacity_fraction"] == 0.10
        assert len(changed["grid"]) > 5
        assert (
            client.get("/model/threshold-analysis", params={"cost_false_negative": 0}).status_code
            == 422
        )

        movers = client.get("/analytics/risk-movers", params={"direction": "up", "limit": 5})
        assert movers.status_code == 200, movers.text
        movers_payload = movers.json()
        assert movers_payload["direction"] == "up"
        assert len(movers_payload["items"]) <= 5
        assert "note" in movers_payload
        assert (
            client.get("/analytics/risk-movers", params={"direction": "sideways"}).status_code
            == 422
        )

        cohorts = client.get("/analytics/cohorts", params={"max_months": 12})
        assert cohorts.status_code == 200, cohorts.text
        cohorts_payload = cohorts.json()
        assert cohorts_payload["min_cell_rows"] == 25
        assert cohorts_payload["cohorts"]
        for cohort_row in cohorts_payload["cohorts"]:
            assert len(cohort_row["cells"]) == cohorts_payload["max_month_index"] + 1
            for cell in cohort_row["cells"]:
                if cell["churn_rate"] is not None:
                    assert cell["observed_rows"] >= cohorts_payload["min_cell_rows"]
                    assert 0.0 <= cell["churn_rate"] <= 1.0
        assert client.get("/analytics/cohorts", params={"max_months": 1}).status_code == 422

        drift = client.get("/model/drift")
        assert drift.status_code == 200, drift.text
        drift_payload = drift.json()
        assert drift_payload["features"]
        assert all(feature["psi"] >= 0.0 for feature in drift_payload["features"])
        assert all(
            feature["drift_level"] in {"low", "moderate", "high"}
            for feature in drift_payload["features"]
        )
        assert drift_payload["score_drift"]["drift_level"] in {"low", "moderate", "high"}
        assert drift_payload["months"]
        assert "reference_period" in drift_payload and "current_period" in drift_payload
        assert "rolling_origin_backtest" in report

        cors = client.options(
            "/health",
            headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
        )
        assert cors.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_same_origin_frontend_static_serving(
    trained_pipeline: dict[str, Any], tmp_path: Path
) -> None:
    static_dir = tmp_path / "dist"
    (static_dir / "assets").mkdir(parents=True)
    shell = (
        "<!doctype html><html><head><title>Averta</title></head>"
        "<body><div id='root'></div></body></html>"
    )
    (static_dir / "index.html").write_text(shell, encoding="utf-8")
    (static_dir / "assets" / "app.js").write_text("console.log('ok');", encoding="utf-8")
    (static_dir / "favicon.svg").write_text(
        "<svg xmlns='http://www.w3.org/2000/svg'></svg>", encoding="utf-8"
    )
    base: Path = trained_pipeline["base"]
    data_dir: Path = trained_pipeline["data_dir"]
    app = create_app(
        data_dir / "scored_accounts.parquet",
        base / "models" / "model.joblib",
        dataset_dir=data_dir,
        modeling_report_path=base / "reports" / "modeling_report.json",
        explainability_report_path=base / "reports" / "explainability_report.json",
        static_dir=static_dir,
    )
    html_headers = {"Accept": "text/html,application/xhtml+xml"}
    json_headers = {"Accept": "application/json"}
    with TestClient(app) as client:
        # Marketing routes and the /app workspace return the SPA shell; HTML is never cached.
        for spa_path in (
            "/",
            "/product",
            "/model-and-data",
            "/about",
            "/updates",
            "/app",
            "/app/accounts",
            "/app/accounts/123",
            "/app/cohorts",
            "/app/model",
            "/app/assistant",
        ):
            page = client.get(spa_path, headers=html_headers)
            assert page.status_code == 200, spa_path
            assert "<title>Averta</title>" in page.text
            assert page.headers["content-type"].startswith("text/html")
            assert page.headers["cache-control"] == "no-store", spa_path
            assert "accept" in page.headers["vary"].lower(), spa_path

        # Legacy app URLs redirect only for HTML navigations, preserving query strings.
        legacy = (
            ("/accounts", "/app/accounts"),
            (
                "/accounts?risk_band=high&sort=priority_desc",
                "/app/accounts?risk_band=high&sort=priority_desc",
            ),
            ("/accounts/123", "/app/accounts/123"),
            ("/cohorts?months=6", "/app/cohorts?months=6"),
            ("/model?tab=threshold", "/app/model?tab=threshold"),
            ("/assistant", "/app/assistant"),
            ("/demo", "/app"),
        )
        for source, target in legacy:
            redirect = client.get(source, headers=html_headers, follow_redirects=False)
            assert redirect.status_code == 302, source
            assert redirect.headers["location"] == target, source

        # API fetches keep hitting JSON endpoints; they are never redirected to the SPA.
        accounts = client.get("/accounts", params={"limit": 5}, headers=json_headers)
        assert accounts.status_code == 200
        assert accounts.json()["total"] == 2700
        assert "aggregates" in accounts.json()
        detail = client.get("/accounts/1", headers=json_headers)
        assert detail.status_code == 200
        assert detail.json()["account_id"] == 1
        assert not client.get(
            "/accounts/1", headers=json_headers, follow_redirects=False
        ).is_redirect
        health = client.get("/health", headers=html_headers)
        assert health.status_code == 200
        assert health.json()["status"] == "ok"
        model_info = client.get("/model/info", headers=json_headers)
        assert model_info.status_code == 200
        assert "model_name" in model_info.json()

        # Export is an API route even for browser navigations (not redirected).
        export = client.get("/accounts/export.csv?limit=ignore", headers=html_headers)
        assert export.status_code == 200
        assert export.headers["content-type"].startswith("text/csv")
        assert "attachment" in export.headers["content-disposition"]
        lines = export.text.strip().splitlines()
        assert lines[0].startswith("risk_rank,account_id,plan_code")
        assert len(lines) == 2701  # header + all frozen test accounts

        # Static files and hashed assets are served; unknown client routes fall back to the shell.
        assert client.get("/assets/app.js").text == "console.log('ok');"
        favicon = client.get("/favicon.svg")
        assert favicon.status_code == 200 and "<svg" in favicon.text
        fallback = client.get("/some/client/route", headers=html_headers)
        assert fallback.status_code == 200 and "<title>Averta</title>" in fallback.text
        assert fallback.headers["cache-control"] == "no-store"
        assert "accept" in fallback.headers["vary"].lower()


def test_accounts_aggregates_and_filtered_csv_export(
    trained_pipeline: dict[str, Any], tmp_path: Path
) -> None:
    base: Path = trained_pipeline["base"]
    data_dir: Path = trained_pipeline["data_dir"]
    app = create_app(
        data_dir / "scored_accounts.parquet",
        base / "models" / "model.joblib",
        dataset_dir=data_dir,
        modeling_report_path=base / "reports" / "modeling_report.json",
        explainability_report_path=base / "reports" / "explainability_report.json",
        static_dir=tmp_path / "no-static",
    )
    json_headers = {"Accept": "application/json"}
    with TestClient(app) as client:
        page = client.get(
            "/accounts",
            params={"risk_band": "high", "plan": "enterprise", "sort": "mrr_desc", "limit": 5},
            headers=json_headers,
        ).json()
        assert page["total"] > 5
        aggregates = page["aggregates"]
        assert set(aggregates) == {
            "total_mrr",
            "mean_churn_probability",
            "high_risk_accounts",
            "medium_risk_accounts",
            "low_risk_accounts",
            "high_risk_mrr",
        }
        # High-band filter: every filtered account is high risk and band counts sum to total.
        assert aggregates["high_risk_accounts"] == page["total"]
        assert (
            aggregates["high_risk_accounts"]
            + aggregates["medium_risk_accounts"]
            + aggregates["low_risk_accounts"]
            == page["total"]
        )
        assert aggregates["high_risk_mrr"] == aggregates["total_mrr"]
        assert aggregates["total_mrr"] > 0
        assert 0 <= aggregates["mean_churn_probability"] <= 1
        assert aggregates["medium_risk_accounts"] == 0

        # Wide aggregate check: paginate the whole filtered set and compare sums to the aggregate.
        full = client.get(
            "/accounts",
            params={"plan": "starter", "limit": 200, "offset": 0},
            headers=json_headers,
        ).json()
        total_rows = 0
        total_mrr = 0.0
        high_count = 0
        offset = 0
        while offset < full["total"]:
            batch = client.get(
                "/accounts",
                params={"plan": "starter", "limit": 200, "offset": offset},
                headers=json_headers,
            ).json()
            for item in batch["items"]:
                total_rows += 1
                total_mrr += float(item["mrr"])
                high_count += int(item["risk_band"] == "high")
            offset += 200
        assert total_rows == full["total"]
        assert abs(full["aggregates"]["total_mrr"] - total_mrr) < 0.02
        assert full["aggregates"]["high_risk_accounts"] == high_count

        # Empty filter result -> zeroed aggregates and header-only CSV.
        empty = client.get(
            "/accounts", params={"search": "does-not-exist"}, headers=json_headers
        ).json()
        assert empty["total"] == 0
        assert empty["aggregates"] == {
            "total_mrr": 0.0,
            "mean_churn_probability": None,
            "high_risk_accounts": 0,
            "medium_risk_accounts": 0,
            "low_risk_accounts": 0,
            "high_risk_mrr": 0.0,
        }

        export = client.get(
            "/accounts/export.csv",
            params={"risk_band": "high", "plan": "enterprise", "sort": "mrr_desc"},
        )
        assert export.status_code == 200
        assert export.headers["content-type"].startswith("text/csv")
        assert "averta_accounts_" in export.headers["content-disposition"]
        rows = list(csv.reader(io.StringIO(export.text)))
        assert rows[0][0] == "risk_rank"
        assert len(rows) == page["total"] + 1
        first_data = dict(zip(rows[0], rows[1], strict=True))
        assert first_data["account_id"] == str(page["items"][0]["account_id"])
        assert first_data["plan_code"] == "enterprise"
        assert first_data["risk_band"] == "high"

        empty_export = client.get("/accounts/export.csv", params={"search": "does-not-exist"})
        assert empty_export.status_code == 200
        empty_rows = list(csv.reader(io.StringIO(empty_export.text)))
        assert len(empty_rows) == 1


def _sse_events(body: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for block in body.replace("\r\n", "\n").split("\n\n"):
        for line in block.splitlines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:].strip()))
    return events


def test_assistant_status_and_demo_answers(
    trained_pipeline: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    no_key = assistant.LLMConfig(
        api_key=None,
        base_url=assistant.DEFAULT_GATEWAY_BASE_URL,
        model=None,
        provider="none",
        is_gateway=True,
    )
    monkeypatch.setattr(assistant, "resolve_llm_config", lambda: no_key)
    monkeypatch.setattr(assistant, "_RATE_LIMITER", assistant.RateLimiter(max_requests=100))

    app = trained_pipeline["app"]
    with TestClient(app) as client:
        status = client.get("/assistant/status")
        assert status.status_code == 200, status.text
        payload = status.json()
        assert payload["configured"] is False
        assert payload["provider"] == "none"
        assert payload["demo_available"] is True
        assert payload["suggested_questions"]
        assert "THESYS_API_KEY" in payload["setup_hint"]

        # Without a key or demo flag the route explains that live AI is not configured.
        missing = client.post("/assistant/ask", json={"question": "Show high-risk MRR"})
        assert missing.status_code == 503
        assert "not configured" in missing.json()["detail"].lower()
        streaming_missing = client.post(
            "/assistant/ask/stream", json={"question": "Show high-risk MRR"}
        )
        assert streaming_missing.status_code == 503

        # Demo answers are deterministic OpenUI Lang built from the real analytics service.
        demo = client.post(
            "/assistant/ask",
            json={"question": "Which segments carry the most high-risk MRR?", "demo": True},
        )
        assert demo.status_code == 200, demo.text
        demo_payload = demo.json()
        assert demo_payload["demo"] is True
        assert demo_payload["model"] == "demo-template"
        assert demo_payload["answer"].startswith("root = Stack([")
        assert "KpiRow(" in demo_payload["answer"]
        assert "DataTable(" in demo_payload["answer"]
        assert "no model call" in demo_payload["disclaimer"].lower()

        model_demo = client.post(
            "/assistant/ask",
            json={"question": "Summarize model performance and its main limitations", "demo": True},
            headers={"Accept": "application/json"},
        ).json()
        assert model_demo["demo"] is True
        assert (
            "Rolling-origin" in model_demo["answer"] or "backtest" in model_demo["answer"].lower()
        )
        assert "Callout(" in model_demo["answer"]

        account_demo = client.post(
            "/assistant/ask",
            json={"question": "Explain account 1", "demo": True},
        ).json()
        assert "Account #1" in account_demo["answer"]
        assert "DataTable(" in account_demo["answer"]

        # Streaming demo path returns a single delta plus done event over SSE.
        with client.stream(
            "POST",
            "/assistant/ask/stream",
            json={"question": "Which segments carry the most high-risk MRR?", "demo": True},
        ) as streamed:
            assert streamed.status_code == 200
            assert streamed.headers["content-type"].startswith("text/event-stream")
            stream_body = "".join(streamed.iter_text())
        events = _sse_events(stream_body)
        assert events[0]["type"] == "delta" and "KpiRow(" in events[0]["text"]
        assert events[-1]["type"] == "done" and events[-1]["demo"] is True
        assert events[-1]["disclaimer"]

        # Input validation.
        assert client.post("/assistant/ask", json={"question": "x"}).status_code == 422
        assert client.post("/assistant/ask", json={"question": "x" * 601}).status_code == 422
        too_much_history = [{"role": "user", "content": "hello"}] * 7
        assert (
            client.post(
                "/assistant/ask",
                json={"question": "Hello there", "demo": True, "history": too_much_history},
            ).status_code
            == 422
        )


def test_assistant_live_call_is_grounded_and_mocked(
    trained_pipeline: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    config = assistant.LLMConfig(
        api_key="test-key",
        base_url="https://llm.example.test/v1",
        model="test-model",
        provider="openai-compatible",
        is_gateway=False,
    )
    monkeypatch.setattr(assistant, "resolve_llm_config", lambda: config)
    monkeypatch.setattr(assistant, "_RATE_LIMITER", assistant.RateLimiter(max_requests=100))
    captured: dict[str, Any] = {}

    def fake_call_llm(
        config_arg: Any,
        question: str,
        context: dict[str, Any],
        history: list[dict[str, Any]] | None = None,
    ) -> str:
        captured["config"] = config_arg
        captured["question"] = question
        captured["context"] = context
        captured["history"] = history
        return (
            "root = Stack([heading, note])\n"
            'heading = Heading("Test answer", "Mocked OpenUI Lang")\n'
            'note = TextBlock("Grounded answer from the analytics context.")'
        )

    monkeypatch.setattr(assistant, "_call_llm", fake_call_llm)
    prior_history = [
        {"role": "user", "content": "Earlier question"},
        {"role": "assistant", "content": 'root = Stack([note])\nnote = TextBlock("Earlier")'},
    ]
    app = trained_pipeline["app"]
    with TestClient(app) as client:
        status = client.get("/assistant/status").json()
        assert status["configured"] is True
        assert status["provider"] == "openai-compatible"
        assert status["model"] == "test-model"

        response = client.post(
            "/assistant/ask",
            json={
                "question": "Explain account 1 and its risk drivers",
                "history": prior_history,
            },
        )
        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["demo"] is False
        assert payload["provider"] == "openai-compatible"
        assert payload["model"] == "test-model"
        assert "root = Stack(" in payload["answer"]

        # The model received grounded analytics context (including the referenced account).
        context = captured["context"]
        assert "portfolio" in context and "risk_bands" in context["portfolio"]
        assert "model" in context and "threshold_lab" in context
        assert "accounts" in context
        assert context["accounts"][0]["account_id"] == 1
        assert captured["question"] == "Explain account 1 and its risk drivers"
        assert captured["config"].api_key == "test-key"
        assert captured["history"] == prior_history


def test_gateway_cloud_prompt_and_history_messages() -> None:
    gateway = assistant.LLMConfig(
        api_key="key",
        base_url=assistant.DEFAULT_GATEWAY_BASE_URL,
        model=assistant.DEFAULT_OPENUI_MODEL,
        provider="openui-gateway",
        is_gateway=True,
    )
    history = [
        {"role": "user", "content": "Earlier question"},
        {"role": "assistant", "content": 'root = Stack([note])\nnote = TextBlock("Earlier")'},
    ]
    messages = assistant._build_messages(gateway, "Question?", {"portfolio": {}}, history)
    assert messages[0]["role"] == "system"
    assert messages[0]["content"].startswith("]]>openui:config\n")
    config_line = messages[0]["content"].splitlines()[1]
    parsed = json.loads(config_line)
    assert parsed["chatLibrary"]["root"] == "Stack"
    assert "schema" in parsed["chatLibrary"]
    assert parsed["systemPromptOptions"]["examples"]
    assert parsed["systemPromptOptions"]["additionalRules"]
    assert "Ask Averta" in messages[0]["content"]
    # Prior turns are forwarded as-is (assistant turns stay OpenUI Lang), then the new user turn.
    assert messages[1] == history[0]
    assert messages[2] == history[1]
    assert messages[3]["role"] == "user"
    assert "Averta analytics context" in messages[3]["content"]
    assert assistant._normalize_history([{"role": "system", "content": "bad"}]) == []
    assert len(assistant._normalize_history(history * 10)) == 6


def test_gateway_error_keeps_provider_message_and_advice() -> None:
    fake_response: Any = type("FakeResponse", (), {"status_code": 429})()
    body = json.dumps(
        {
            "error": {
                "type": "promotion_blocked",
                "message": "Free allowance exhausted until 12:00 UTC.",
            }
        }
    ).encode()
    error = assistant._gateway_error(fake_response, body)
    assert "Free allowance exhausted until 12:00 UTC." in str(error)
    assert "free-model allowance" in str(error)
    assert error.status_code == 429

    auth_response: Any = type("FakeResponse", (), {"status_code": 401})()
    auth_error = assistant._gateway_error(
        auth_response,
        json.dumps({"error": {"type": "invalid_api_key", "message": "Invalid key."}}).encode(),
    )
    assert "Invalid key." in str(auth_error)
    assert "keys/create" in str(auth_error)
    assert auth_error.status_code == 502


def test_clean_openui_response_handles_fences_and_prose() -> None:
    fenced = (
        'Here is the answer:\n```openui\nroot = Stack([note])\nnote = TextBlock("Hello")\n```\n'
    )
    cleaned = assistant._clean_openui_response(fenced)
    assert cleaned == 'root = Stack([note])\nnote = TextBlock("Hello")'
    with pytest.raises(assistant.AssistantError):
        assistant._clean_openui_response("I cannot render that.")
    with pytest.raises(assistant.AssistantError):
        assistant._clean_openui_response('note = TextBlock("Missing root")')


def test_dashboard_helper_functions() -> None:
    assert format_currency(12345.67) == "$12,346"
    assert risk_badge("high") == "HIGH"
    assert risk_badge("low") == "LOW"
    accounts = [
        {
            "risk_rank": 1,
            "account_id": 5,
            "churn_probability": 0.8,
            "risk_band": "high",
            "plan_code": "starter",
            "billing_cycle": "monthly",
            "company_size": "startup",
            "mrr": 49.0,
            "tenure_days": 100,
            "days_to_renewal": 10,
            "industry": "technology",
        }
    ]
    table = risk_table(accounts)
    assert list(table.columns)[:3] == ["risk_rank", "account_id", "churn_probability"]
    assert risk_table([]).empty

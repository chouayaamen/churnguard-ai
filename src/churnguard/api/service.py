"""Risk scoring service backing the FastAPI application."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pandas as pd

from churnguard.modeling.artifact import ArtifactError, ModelBundle, load_model_bundle, score_frame

SortOption = Literal["probability_desc", "probability_asc", "mrr_desc"]
RiskBand = Literal["low", "medium", "high"]

SCENARIO_DISCLAIMER = (
    "Hypothetical scenario only: simulated MRR is exposure * coverage * assumed success "
    "rate. It is not a causal estimate or guaranteed saved revenue; it assumes the stated "
    "contact coverage and success rate and that contacted accounts would otherwise churn."
)


class ServiceError(ValueError):
    """Raised when the serving data is missing or invalid."""


def _json_value(value: Any) -> Any:
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        number = float(value)
        return None if math.isnan(number) else round(number, 6)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


class RiskService:
    """Holds the latest scored accounts and the model bundle used to explain them."""

    def __init__(self, scored_path: str | Path, model_path: str | Path) -> None:
        self.scored_path = Path(scored_path)
        self.model_path = Path(model_path)
        if not self.scored_path.exists():
            raise ServiceError(
                f"Scored accounts file not found at {self.scored_path}. Run churnguard-score first."
            )
        self.bundle: ModelBundle = load_model_bundle(self.model_path)
        frame = pd.read_parquet(self.scored_path)
        required = {
            "account_id",
            "snapshot_date",
            "plan_code",
            "billing_cycle",
            "company_size",
            "industry",
            "mrr",
            "churn_probability",
            "risk_band",
            "above_decision_threshold",
        }
        missing = sorted(required - set(frame.columns))
        if missing:
            raise ServiceError(f"Scored accounts file is missing columns: {missing}")
        frame["snapshot_date"] = pd.to_datetime(frame["snapshot_date"]).dt.date
        self.frame = frame
        self._by_account: dict[int, pd.Series] = {
            int(row["account_id"]): row for _, row in frame.iterrows()
        }

    @property
    def snapshot_date(self) -> str:
        return max(self.frame["snapshot_date"]).isoformat()

    def account_summary(self, row: pd.Series) -> dict[str, Any]:
        keys = (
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
            "churn_probability",
            "risk_band",
            "above_decision_threshold",
        )
        return {key: _json_value(row[key]) for key in keys if key in row.index}

    def list_accounts(
        self,
        *,
        risk_band: str | None = None,
        plan: str | None = None,
        company_size: str | None = None,
        min_probability: float | None = None,
        limit: int = 25,
        offset: int = 0,
        sort: SortOption = "probability_desc",
    ) -> dict[str, Any]:
        frame = self.frame
        if risk_band:
            frame = frame[frame["risk_band"] == risk_band]
        if plan:
            frame = frame[frame["plan_code"] == plan]
        if company_size:
            frame = frame[frame["company_size"] == company_size]
        if min_probability is not None:
            frame = frame[frame["churn_probability"] >= min_probability]
        ascending = {"probability_desc": False, "probability_asc": True, "mrr_desc": False}
        sort_column = "mrr" if sort == "mrr_desc" else "churn_probability"
        ordered = frame.sort_values([sort_column, "account_id"], ascending=[ascending[sort], True])
        page = ordered.iloc[offset : offset + limit]
        return {
            "total": int(len(frame)),
            "limit": limit,
            "offset": offset,
            "snapshot_date": self.snapshot_date,
            "items": [self.account_summary(row) for _, row in page.iterrows()],
        }

    def get_account(self, account_id: int) -> dict[str, Any] | None:
        row = self._by_account.get(account_id)
        if row is None:
            return None
        payload = self.account_summary(row)
        payload["features"] = {
            feature: _json_value(row[feature]) for feature in self.bundle.feature_names
        }
        payload["decision_threshold"] = self.bundle.decision_threshold
        payload["risk_bands"] = self.bundle.metadata["risk_bands"]
        return payload

    def explain_account(self, account_id: int, *, top_n: int = 6) -> dict[str, Any] | None:
        row = self._by_account.get(account_id)
        if row is None:
            return None
        features = self.bundle.feature_names
        baseline = self.bundle.metadata["features"]["feature_baseline"]
        actual_probability = float(row["churn_probability"])
        account_features = {feature: row[feature] for feature in features}
        modified_rows = []
        for feature in features:
            candidate = dict(account_features)
            candidate[feature] = baseline[feature]
            modified_rows.append(candidate)
        modified_frame = pd.DataFrame(modified_rows)[features]
        modified_probabilities = score_frame(self.bundle, modified_frame)
        reasons = [
            {
                "feature": feature,
                "value": _json_value(account_features[feature]),
                "baseline_value": _json_value(baseline[feature]),
                "probability_if_baseline": round(float(modified), 5),
                "contribution": round(actual_probability - float(modified), 5),
            }
            for feature, modified in zip(features, modified_probabilities, strict=True)
        ]
        reasons.sort(key=lambda item: abs(float(item["contribution"])), reverse=True)
        return {
            "account_id": account_id,
            "snapshot_date": _json_value(row["snapshot_date"]),
            "churn_probability": round(actual_probability, 5),
            "risk_band": str(row["risk_band"]),
            "decision_threshold": self.bundle.decision_threshold,
            "risk_bands": self.bundle.metadata["risk_bands"],
            "top_reasons": reasons[:top_n],
            "method": "model-agnostic baseline-replacement contribution",
            "disclaimer": (
                "Feature contributions describe model associations for this account, not "
                "causal effects. Changing a feature does not guarantee a change in churn risk."
            ),
        }

    def model_info(self) -> dict[str, Any]:
        metadata = self.bundle.metadata
        return {
            "model_name": metadata["model_name"],
            "model_class": type(self.bundle.pipeline.named_steps["classifier"]).__name__,
            "decision_threshold": metadata["decision_threshold"],
            "risk_bands": metadata["risk_bands"],
            "threshold_policy": metadata["threshold_policy"],
            "trained_at_utc": metadata["trained_at_utc"],
            "random_seed": metadata["random_seed"],
            "features": metadata["features"],
            "dataset": metadata["dataset"],
            "validation_metrics": metadata["validation_metrics"],
            "test_metrics": metadata["test_metrics"],
            "library_versions": metadata["library_versions"],
            "serving_snapshot_date": self.snapshot_date,
            "scored_accounts": int(len(self.frame)),
        }

    def analytics_summary(self) -> dict[str, Any]:
        frame = self.frame
        total_accounts = int(len(frame))
        total_mrr = float(frame["mrr"].sum())
        bands: dict[str, Any] = {}
        for band in ("high", "medium", "low"):
            subset = frame[frame["risk_band"] == band]
            mrr = float(subset["mrr"].sum())
            bands[band] = {
                "accounts": int(len(subset)),
                "share_of_accounts": round(len(subset) / total_accounts, 4)
                if total_accounts
                else 0.0,
                "mrr": round(mrr, 2),
                "share_of_mrr": round(mrr / total_mrr, 4) if total_mrr else 0.0,
                "mean_probability": round(float(subset["churn_probability"].mean()), 4)
                if len(subset)
                else None,
            }

        def _breakdown(column: str) -> dict[str, Any]:
            result: dict[str, Any] = {}
            for value, group in frame.groupby(column, sort=True):
                result[str(value)] = {
                    "accounts": int(len(group)),
                    "mrr": round(float(group["mrr"].sum()), 2),
                    "mean_probability": round(float(group["churn_probability"].mean()), 4),
                    "high_risk_accounts": int((group["risk_band"] == "high").sum()),
                }
            return result

        return {
            "snapshot_date": self.snapshot_date,
            "total_accounts": total_accounts,
            "total_mrr": round(total_mrr, 2),
            "mean_churn_probability": round(float(frame["churn_probability"].mean()), 4),
            "above_decision_threshold_accounts": int(frame["above_decision_threshold"].sum()),
            "decision_threshold": self.bundle.decision_threshold,
            "risk_bands": bands,
            "by_plan": _breakdown("plan_code"),
            "by_company_size": _breakdown("company_size"),
            "by_billing_cycle": _breakdown("billing_cycle"),
            "exposure_note": (
                "MRR by risk band is an exposure summary based on predicted risk; it is not a "
                "forecast of guaranteed loss or saved revenue."
            ),
        }

    def retention_scenario(
        self,
        *,
        risk_band: RiskBand = "high",
        contact_coverage_fraction: float = 1.0,
        hypothetical_success_rate: float = 0.20,
    ) -> dict[str, Any]:
        if not 0.0 <= contact_coverage_fraction <= 1.0:
            raise ServiceError("contact_coverage_fraction must be between 0 and 1")
        if not 0.0 <= hypothetical_success_rate <= 1.0:
            raise ServiceError("hypothetical_success_rate must be between 0 and 1")
        subset = self.frame[self.frame["risk_band"] == risk_band].sort_values(
            "churn_probability", ascending=False
        )
        contacted_count = int(round(len(subset) * contact_coverage_fraction))
        contacted = subset.iloc[:contacted_count]
        exposed_mrr = float(contacted["mrr"].sum())
        preserved_mrr = exposed_mrr * hypothetical_success_rate
        return {
            "snapshot_date": self.snapshot_date,
            "risk_band": risk_band,
            "accounts_in_band": int(len(subset)),
            "contact_coverage_fraction": contact_coverage_fraction,
            "contacted_accounts": contacted_count,
            "contacted_mrr": round(exposed_mrr, 2),
            "hypothetical_success_rate": hypothetical_success_rate,
            "simulated_monthly_mrr_preserved": round(preserved_mrr, 2),
            "simulated_annualized_mrr_preserved": round(preserved_mrr * 12, 2),
            "disclaimer": SCENARIO_DISCLAIMER,
        }


__all__ = ["ArtifactError", "RiskService", "SCENARIO_DISCLAIMER", "ServiceError"]

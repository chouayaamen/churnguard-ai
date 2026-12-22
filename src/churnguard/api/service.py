"""Risk scoring service backing the FastAPI application."""

from __future__ import annotations

import functools
import gc
import json
import math
import threading
from collections.abc import Callable, Iterator
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pandas as pd

from churnguard.features.schema import CATEGORICAL_FEATURES, NUMERIC_FEATURES
from churnguard.modeling.artifact import ArtifactError, ModelBundle, load_model_bundle, score_frame
from churnguard.modeling.evaluation import (
    binary_metrics,
    capacity_threshold,
    select_cost_threshold,
)

SortOption = Literal[
    "probability_desc",
    "probability_asc",
    "mrr_desc",
    "priority_desc",
    "renewal_asc",
    "risk_rank_asc",
]
RiskBand = Literal["low", "medium", "high"]

SCENARIO_DISCLAIMER = (
    "Hypothetical scenario only: simulated MRR is exposure * coverage * assumed success "
    "rate. It is not a causal estimate or guaranteed saved revenue; it assumes the stated "
    "contact coverage and success rate and that contacted accounts would otherwise churn."
)
PLAYBOOK_DISCLAIMER = (
    "Heuristic playbook suggestions derived from account risk drivers and context. They are "
    "not causal treatment effects; no intervention-effect data exists in this synthetic project."
)
HISTORY_ACCOUNT_COLUMNS: tuple[str, ...] = (
    "snapshot_date",
    "churn_probability",
    "risk_band",
    "risk_delta_30d",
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
    "plan_code",
    "billing_cycle",
    "company_size",
    "industry",
    "label_status",
    "churn_within_horizon",
    "target_churn_date",
)

_PLAIN_REASON_LABELS: dict[str, str] = {
    "days_to_renewal": "renewal timing",
    "days_since_last_successful_payment": "time since last successful payment",
    "failed_payments_90d": "failed payment attempts",
    "events_30d": "recent product activity",
    "logins_30d": "recent logins",
    "logins_60d": "login activity",
    "active_days_30d": "active days",
    "active_users_30d": "active users",
    "feature_adoption_count": "feature adoption",
    "support_tickets_30d": "support tickets",
    "high_priority_tickets_30d": "high-priority tickets",
    "unresolved_tickets_at_snapshot": "unresolved tickets",
    "tenure_days": "account tenure",
    "mrr_change_30d": "MRR change",
    "mrr": "plan value",
    "plan_changes_90d": "plan changes",
}


def _is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, (list, tuple, dict, set)):
        return False
    try:
        result = pd.isna(value)
    except (TypeError, ValueError):
        return False
    return bool(result) if isinstance(result, (bool, np.bool_)) else False


def _json_value(value: Any) -> Any:
    if _is_missing(value):
        return None
    if isinstance(value, (np.bool_, bool)):
        return bool(value)
    if isinstance(value, (np.integer, int)):
        return int(value)
    if isinstance(value, (np.floating, float)):
        number = float(value)
        return None if math.isnan(number) else round(number, 6)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _load_json_if_exists(path: Path | None) -> dict[str, Any] | None:
    if path is None or not path.exists():
        return None
    try:
        payload: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        return payload
    except (OSError, json.JSONDecodeError):
        return None


class ServiceError(ValueError):
    """Raised when the serving data is missing or invalid."""


def release_unused_memory() -> None:
    """Return unused allocator pages to the OS (pyarrow/mimalloc and glibc).

    Parquet reads temporarily allocate Arrow buffers through mimalloc, which keeps freed pages
    cached in-process; pandas/numpy aggregations can similarly leave glibc arenas resident.
    Releasing them after loading and heavy analytics requests keeps resident memory low enough
    for 512 MB free hosting instances.
    """
    gc.collect()
    try:
        import pyarrow as pa

        pa.default_memory_pool().release_unused()
    except Exception:  # pragma: no cover - defensive allocator hygiene
        pass
    try:
        import ctypes

        ctypes.CDLL("libc.so.6").malloc_trim(0)
    except Exception:  # pragma: no cover - non-Linux or libc without malloc_trim
        pass


_HEAVY_ANALYTICS_LOCK = threading.RLock()
_ANALYTICS_CACHE_LIMIT = 48


def _cached_analytics[**P, R](fn: Callable[P, R]) -> Callable[P, R]:
    """Per-instance LRU-style cache plus serialization for deterministic analytics methods.

    FastAPI executes sync endpoints in a thread pool, so a single page load can trigger several
    analytics queries simultaneously. Computing them one-at-a-time under a lock, releasing unused
    allocator pages afterwards, and caching the JSON-ready result per service instance keeps both
    memory and CPU low on free hosting tiers (512 MB / 0.1 CPU).
    """

    @functools.wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        instance: Any = args[0]
        cache: dict[tuple[Any, ...], Any] = instance._analytics_cache
        key = (fn.__name__, repr(args[1:]), repr(sorted(kwargs.items())))
        if key in cache:
            return cache[key]
        with _HEAVY_ANALYTICS_LOCK:
            if key in cache:
                return cache[key]
            try:
                result = fn(*args, **kwargs)
            finally:
                release_unused_memory()
            if len(cache) >= _ANALYTICS_CACHE_LIMIT:
                cache.pop(next(iter(cache)))
            cache[key] = result
            return result

    return wrapper


def _psi_from_proportions(reference: np.ndarray, current: np.ndarray) -> float:
    epsilon = 1e-6
    ref = np.clip(reference, epsilon, None)
    cur = np.clip(current, epsilon, None)
    ref = ref / ref.sum()
    cur = cur / cur.sum()
    return float(np.sum((cur - ref) * np.log(cur / ref)))


def _psi_numeric(reference: pd.Series, current: pd.Series, bins: int = 10) -> float:
    ref_values = pd.to_numeric(reference, errors="coerce").dropna().to_numpy(dtype=float)
    cur_values = pd.to_numeric(current, errors="coerce").dropna().to_numpy(dtype=float)
    if len(ref_values) == 0 or len(cur_values) == 0:
        return 0.0
    edges = np.unique(np.quantile(ref_values, np.linspace(0.0, 1.0, bins + 1)))
    if len(edges) < 2:
        return 0.0
    edges[0] = -np.inf
    edges[-1] = np.inf
    ref_counts, _ = np.histogram(ref_values, bins=edges)
    cur_counts, _ = np.histogram(cur_values, bins=edges)
    return _psi_from_proportions(ref_counts.astype(float), cur_counts.astype(float))


def _psi_categorical(reference: pd.Series, current: pd.Series) -> float:
    ref = reference.dropna().astype(str)
    cur = current.dropna().astype(str)
    if len(ref) == 0 or len(cur) == 0:
        return 0.0
    categories = sorted(set(ref.unique()) | set(cur.unique()))
    ref_counts = ref.value_counts().reindex(categories, fill_value=0).to_numpy(dtype=float)
    cur_counts = cur.value_counts().reindex(categories, fill_value=0).to_numpy(dtype=float)
    return _psi_from_proportions(ref_counts, cur_counts)


def _drift_level(psi: float) -> str:
    if psi < 0.10:
        return "low"
    if psi < 0.25:
        return "moderate"
    return "high"


def _observed_label_mask(
    history: pd.DataFrame,
    observation_end: str | date | None,
    horizon_days: int = 60,
) -> pd.Series:
    """Mask positive/negative labels from snapshot months whose 60-day window fully closed.

    In the final, partially observed snapshot month(s), early churners can already have a
    positive label while everyone else is still censored. Dividing positives by observed
    labels for such a month would be biased upward (for example 100% with zero negatives), so
    observed-rate analytics restrict themselves to months whose month-end plus the label
    horizon falls on or before the end of the observation window.
    """
    false_mask = pd.Series(False, index=history.index)
    if "label_status" not in history.columns or history.empty:
        return false_mask
    snapshot = pd.to_datetime(history["snapshot_date"])
    end = pd.Timestamp(observation_end) if observation_end is not None else snapshot.max()
    if pd.isna(end):
        return false_mask
    cutoff = end - pd.Timedelta(days=horizon_days)
    month_last_day = snapshot.dt.to_period("M").dt.to_timestamp("M")
    return history["label_status"].isin(["positive", "negative"]) & (month_last_day <= cutoff)


class RiskService:
    """Holds scored accounts/history, the model bundle, and reporting artifacts."""

    def __init__(
        self,
        scored_path: str | Path,
        model_path: str | Path,
        *,
        history_path: str | Path | None = None,
        dataset_dir: str | Path | None = None,
        modeling_report_path: str | Path | None = None,
        explainability_report_path: str | Path | None = None,
    ) -> None:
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
            "days_to_renewal",
            "churn_probability",
            "risk_band",
            "above_decision_threshold",
        }
        missing = sorted(required - set(frame.columns))
        if missing:
            raise ServiceError(f"Scored accounts file is missing columns: {missing}")
        frame["snapshot_date"] = pd.to_datetime(frame["snapshot_date"]).dt.date
        if "renewal_date" not in frame.columns:
            frame["renewal_date"] = [
                snapshot + timedelta(days=int(days))
                for snapshot, days in zip(
                    frame["snapshot_date"], frame["days_to_renewal"], strict=True
                )
            ]
        else:
            frame["renewal_date"] = pd.to_datetime(frame["renewal_date"]).dt.date
        self.frame = frame
        # Cached JSON-ready analytics results (small; each entry is a few KB at most).
        self._analytics_cache: dict[tuple[Any, ...], Any] = {}
        # Lightweight id -> row-position map (a dict of 12k pandas Series would add ~100 MB).
        self._account_positions: dict[int, int] = {
            int(account_id): position
            for position, account_id in enumerate(frame["account_id"].to_numpy())
        }

        self.dataset_dir = Path(dataset_dir) if dataset_dir is not None else self.scored_path.parent
        resolved_history = (
            Path(history_path)
            if history_path is not None
            else self.dataset_dir / "scored_history.parquet"
        )
        if not resolved_history.exists():
            raise ServiceError(
                f"Scored history file not found at {resolved_history}. "
                "Re-run churnguard-score to build the history artifact."
            )
        history = pd.read_parquet(resolved_history)
        history["snapshot_date"] = pd.to_datetime(history["snapshot_date"]).dt.date
        self.history = history

        reports_dir = Path("reports")
        self._modeling_report = _load_json_if_exists(
            Path(modeling_report_path)
            if modeling_report_path is not None
            else reports_dir / "modeling_report.json"
        )
        self._explain_report = _load_json_if_exists(
            Path(explainability_report_path)
            if explainability_report_path is not None
            else reports_dir / "explainability_report.json"
        )
        self._manifest = _load_json_if_exists(self.dataset_dir / "manifest.json")
        self._eda = _load_json_if_exists(self.dataset_dir / "eda_summary.json")
        self._serving_meta = _load_json_if_exists(
            self.scored_path.with_name("scored_accounts_meta.json")
        )
        # Threshold Lab artifacts are loaded lazily on first use to keep startup memory low
        # (important for 512 MB free hosting tiers).
        self._threshold_context: dict[str, Any] | None = None
        self._threshold_context_checked = False
        release_unused_memory()

    def _threshold_context_or_load(self) -> dict[str, Any] | None:
        if not self._threshold_context_checked:
            self._threshold_context = self._load_threshold_context()
            self._threshold_context_checked = True
        return self._threshold_context

    def _account_row(self, account_id: int) -> pd.Series | None:
        """Return the latest-snapshot row for an account without keeping a Series per account."""
        position = self._account_positions.get(account_id)
        if position is None:
            return None
        return self.frame.iloc[position]

    def _load_threshold_context(self) -> dict[str, Any] | None:
        # Preferred: tiny precomputed label/probability table written by churnguard-score.
        precomputed = self.dataset_dir / "threshold_scores.parquet"
        if precomputed.exists():
            scores = pd.read_parquet(precomputed)
            context: dict[str, Any] = {}
            for name in ("validation", "test"):
                subset = scores[scores["split"] == name]
                if len(subset):
                    context[f"{name}_labels"] = subset["label"].astype(int).to_numpy()
                    context[f"{name}_probs"] = subset["probability"].astype(float).to_numpy()
            del scores
            if {
                "validation_labels",
                "validation_probs",
                "test_labels",
                "test_probs",
            } <= set(context):
                release_unused_memory()
                return context

        # Fallback for older artifact directories: load split feature frames and score them.
        paths = {
            "validation": self.dataset_dir / "validation.parquet",
            "test": self.dataset_dir / "test.parquet",
        }
        if any(not path.exists() for path in paths.values()):
            return None
        context = {}
        needed_columns = [*self.bundle.feature_names, "label_status"]
        for name, path in paths.items():
            frame = pd.read_parquet(path, columns=needed_columns)
            labels = (frame["label_status"] == "positive").astype(int).to_numpy()
            probs = score_frame(self.bundle, frame)
            context[f"{name}_labels"] = labels
            context[f"{name}_probs"] = probs
            del frame
        release_unused_memory()
        return context

    @property
    def snapshot_date(self) -> str:
        return max(self.frame["snapshot_date"]).isoformat()

    # ------------------------------------------------------------------
    # Accounts
    # ------------------------------------------------------------------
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
            "renewal_date",
            "priority_score",
            "risk_delta_30d",
            "top_driver",
            "top_driver_contribution",
            "churn_probability",
            "risk_band",
            "above_decision_threshold",
            "risk_rank",
        )
        return {key: _json_value(row[key]) for key in keys if key in row.index}

    def _filtered_accounts(
        self,
        *,
        risk_band: str | None = None,
        plan: str | None = None,
        company_size: str | None = None,
        billing_cycle: str | None = None,
        min_probability: float | None = None,
        search: str | None = None,
    ) -> pd.DataFrame:
        frame = self.frame
        if risk_band:
            frame = frame[frame["risk_band"] == risk_band]
        if plan:
            frame = frame[frame["plan_code"] == plan]
        if company_size:
            frame = frame[frame["company_size"] == company_size]
        if billing_cycle:
            frame = frame[frame["billing_cycle"] == billing_cycle]
        if min_probability is not None:
            frame = frame[frame["churn_probability"] >= min_probability]
        if search and search.strip():
            needle = search.strip()
            matches = frame["account_id"].astype(str).str.contains(needle, regex=False)
            frame = frame[matches]
        return frame

    def _ordered_accounts(
        self,
        *,
        risk_band: str | None = None,
        plan: str | None = None,
        company_size: str | None = None,
        billing_cycle: str | None = None,
        min_probability: float | None = None,
        search: str | None = None,
        sort: SortOption = "probability_desc",
    ) -> pd.DataFrame:
        """Apply the shared account filters and ordering used by list + export."""
        frame = self._filtered_accounts(
            risk_band=risk_band,
            plan=plan,
            company_size=company_size,
            billing_cycle=billing_cycle,
            min_probability=min_probability,
            search=search,
        )
        if sort == "priority_desc" and "priority_score" in frame.columns:
            return frame.sort_values(
                ["priority_score", "churn_probability", "account_id"],
                ascending=[False, False, True],
            )
        if sort == "renewal_asc":
            return frame.sort_values(
                ["days_to_renewal", "churn_probability", "account_id"],
                ascending=[True, False, True],
            )
        if sort == "risk_rank_asc" and "risk_rank" in frame.columns:
            return frame.sort_values(["risk_rank", "account_id"], ascending=[True, True])
        if sort == "mrr_desc":
            return frame.sort_values(
                ["mrr", "churn_probability", "account_id"], ascending=[False, False, True]
            )
        ascending = sort == "probability_asc"
        return frame.sort_values(["churn_probability", "account_id"], ascending=[ascending, True])

    @staticmethod
    def _account_aggregates(ordered: pd.DataFrame) -> dict[str, Any]:
        """Filtered-set aggregates for the Accounts footer (empty selection -> zeros)."""
        if ordered.empty:
            return {
                "total_mrr": 0.0,
                "mean_churn_probability": None,
                "high_risk_accounts": 0,
                "medium_risk_accounts": 0,
                "low_risk_accounts": 0,
                "high_risk_mrr": 0.0,
            }
        risk = ordered["risk_band"] if "risk_band" in ordered.columns else None
        high_mask = (risk == "high") if risk is not None else pd.Series(False, index=ordered.index)
        medium_mask = (
            (risk == "medium") if risk is not None else pd.Series(False, index=ordered.index)
        )
        low_mask = (risk == "low") if risk is not None else pd.Series(False, index=ordered.index)
        return {
            "total_mrr": round(float(ordered["mrr"].sum()), 2),
            "mean_churn_probability": round(float(ordered["churn_probability"].mean()), 6),
            "high_risk_accounts": int(high_mask.sum()),
            "medium_risk_accounts": int(medium_mask.sum()),
            "low_risk_accounts": int(low_mask.sum()),
            "high_risk_mrr": round(float(ordered.loc[high_mask, "mrr"].sum()), 2),
        }

    def list_accounts(
        self,
        *,
        risk_band: str | None = None,
        plan: str | None = None,
        company_size: str | None = None,
        billing_cycle: str | None = None,
        min_probability: float | None = None,
        search: str | None = None,
        limit: int = 25,
        offset: int = 0,
        sort: SortOption = "probability_desc",
    ) -> dict[str, Any]:
        ordered = self._ordered_accounts(
            risk_band=risk_band,
            plan=plan,
            company_size=company_size,
            billing_cycle=billing_cycle,
            min_probability=min_probability,
            search=search,
            sort=sort,
        )
        page = ordered.iloc[offset : offset + limit]
        return {
            "total": int(len(ordered)),
            "limit": limit,
            "offset": offset,
            "snapshot_date": self.snapshot_date,
            "items": [self.account_summary(row) for _, row in page.iterrows()],
            "aggregates": self._account_aggregates(ordered),
        }

    def iter_account_exports(
        self,
        *,
        risk_band: str | None = None,
        plan: str | None = None,
        company_size: str | None = None,
        billing_cycle: str | None = None,
        min_probability: float | None = None,
        search: str | None = None,
        sort: SortOption = "probability_desc",
    ) -> Iterator[dict[str, Any]]:
        """Yield every account summary matching the filters (used by the CSV export)."""
        ordered = self._ordered_accounts(
            risk_band=risk_band,
            plan=plan,
            company_size=company_size,
            billing_cycle=billing_cycle,
            min_probability=min_probability,
            search=search,
            sort=sort,
        )
        for _, row in ordered.iterrows():
            yield self.account_summary(row)

    def get_account(self, account_id: int) -> dict[str, Any] | None:
        row = self._account_row(account_id)
        if row is None:
            return None
        payload = self.account_summary(row)
        payload["features"] = {
            feature: _json_value(row[feature]) for feature in self.bundle.feature_names
        }
        payload["decision_threshold"] = self.bundle.decision_threshold
        payload["risk_bands"] = self.bundle.metadata["risk_bands"]
        return payload

    def get_account_history(self, account_id: int) -> dict[str, Any] | None:
        if account_id not in self._account_positions:
            return None
        rows = self.history[self.history["account_id"] == account_id].sort_values("snapshot_date")
        columns = [column for column in HISTORY_ACCOUNT_COLUMNS if column in rows.columns]
        history = [
            {column: _json_value(row[column]) for column in columns} for _, row in rows.iterrows()
        ]
        return {
            "account_id": account_id,
            "snapshots": history,
            "decision_threshold": self.bundle.decision_threshold,
            "risk_bands": self.bundle.metadata["risk_bands"],
        }

    def explain_account(self, account_id: int, *, top_n: int = 6) -> dict[str, Any] | None:
        row = self._account_row(account_id)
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
            "summary_sentences": self._summary_sentences(row, reasons, top_n=top_n),
            "playbook_suggestions": self._playbook_suggestions(row),
            "playbook_disclaimer": PLAYBOOK_DISCLAIMER,
            "method": "model-agnostic baseline-replacement contribution",
            "disclaimer": (
                "Feature contributions describe model associations for this account, not "
                "causal effects. Changing a feature does not guarantee a change in churn risk."
            ),
        }

    def _summary_sentences(
        self, row: pd.Series, reasons: list[dict[str, Any]], *, top_n: int
    ) -> list[str]:
        probability = float(row["churn_probability"])
        band = str(row["risk_band"])
        sentences = [
            f"Predicted 60-day churn probability is {probability:.1%} ({band} risk band; "
            f"decision threshold {self.bundle.decision_threshold:.1%})."
        ]
        days = _json_value(row.get("days_to_renewal"))
        renewal = _json_value(row.get("renewal_date"))
        if days is not None:
            days_display = int(days) if float(days).is_integer() else days
            sentence = f"Next renewal is in {days_display} days"
            if renewal:
                sentence += f" ({renewal})"
            sentences.append(sentence + ".")
        delta = _json_value(row.get("risk_delta_30d"))
        if delta is not None:
            direction = "up" if delta > 0 else "down" if delta < 0 else "flat"
            sentences.append(
                f"Risk is {direction} {abs(float(delta)) * 100:.1f} probability points versus the "
                "previous monthly snapshot."
            )
        else:
            sentences.append("No previous monthly snapshot is available for a risk comparison.")
        positive_reasons = [item for item in reasons if float(item["contribution"]) > 0][:top_n]
        if positive_reasons:
            parts = []
            for item in positive_reasons[:3]:
                feature = str(item["feature"])
                label = _PLAIN_REASON_LABELS.get(feature, feature.replace("_", " "))
                value = item["value"]
                parts.append(f"{label} ({value})")
            sentences.append("Largest estimated risk contributors: " + "; ".join(parts) + ".")
        return sentences

    def _playbook_suggestions(self, row: pd.Series) -> list[dict[str, Any]]:
        suggestions: list[dict[str, Any]] = []
        probability = float(row["churn_probability"])
        days = _json_value(row.get("days_to_renewal"))
        if days is not None and (
            float(days) <= 30
            or (probability >= self.bundle.decision_threshold and float(days) <= 60)
        ):
            suggestions.append(
                {
                    "title": "Schedule a renewal conversation",
                    "category": "renewal",
                    "urgency": "now" if float(days) <= 15 else "soon",
                    "rationale": (
                        f"Renewal is in {days} days with {probability:.1%} predicted churn risk."
                    ),
                    "suggested_action": (
                        "Reach out before the renewal date to confirm value, answer concerns, "
                        "and review the renewal timeline."
                    ),
                }
            )
        failed = _json_value(row.get("failed_payments_90d")) or 0
        days_since_payment = _json_value(row.get("days_since_last_successful_payment"))
        if float(failed) >= 1 or (
            days_since_payment is not None and float(days_since_payment) >= 30
        ):
            suggestions.append(
                {
                    "title": "Billing health check",
                    "category": "billing",
                    "urgency": "now" if float(failed) >= 2 else "soon",
                    "rationale": (
                        f"{int(float(failed))} failed payment attempt(s) in the last 90 days"
                        + (
                            f"; {int(float(days_since_payment))} days since the last "
                            "successful payment."
                            if days_since_payment is not None
                            else "."
                        )
                    ),
                    "suggested_action": (
                        "Coordinate with billing to confirm the payment method and resolve any "
                        "open invoice or dunning issues."
                    ),
                }
            )
        tickets = _json_value(row.get("support_tickets_30d")) or 0
        high_priority = _json_value(row.get("high_priority_tickets_30d")) or 0
        unresolved = _json_value(row.get("unresolved_tickets_at_snapshot")) or 0
        if float(high_priority) >= 1 or float(unresolved) >= 1 or float(tickets) >= 1:
            suggestions.append(
                {
                    "title": "Support follow-up",
                    "category": "support",
                    "urgency": "soon",
                    "rationale": (
                        f"{int(float(tickets))} ticket(s) in 30 days, "
                        f"{int(float(high_priority))} high/urgent, "
                        f"{int(float(unresolved))} unresolved at snapshot."
                    ),
                    "suggested_action": (
                        "Review recent or open tickets with support and confirm resolution status "
                        "with the account contact."
                    ),
                }
            )
        active_days = _json_value(row.get("active_days_30d"))
        adoption = _json_value(row.get("feature_adoption_count"))
        logins = _json_value(row.get("logins_30d"))
        if (
            (active_days is not None and float(active_days) <= 18)
            or (adoption is not None and float(adoption) <= 3)
            or (logins is not None and float(logins) <= 15)
        ):
            suggestions.append(
                {
                    "title": "Adoption / enablement session",
                    "category": "adoption",
                    "urgency": "monitor",
                    "rationale": (
                        f"active_days_30d={active_days}, logins_30d={logins}, "
                        f"feature_adoption_count={adoption}."
                    ),
                    "suggested_action": (
                        "Offer a targeted walkthrough of underused features or a light-touch "
                        "enablement check-in."
                    ),
                }
            )
        if not suggestions:
            suggestions.append(
                {
                    "title": "Account check-in",
                    "category": "relationship",
                    "urgency": "monitor",
                    "rationale": (
                        "No single operational risk trigger is elevated in the latest snapshot."
                    ),
                    "suggested_action": (
                        "Keep the account on the regular review cadence and monitor risk trend."
                    ),
                }
            )
        return suggestions

    # ------------------------------------------------------------------
    # Portfolio analytics
    # ------------------------------------------------------------------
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
            "scoring_history_rows": int(len(self.history)),
            "scoring_history_snapshots": int(self.history["snapshot_date"].nunique()),
            "serving_meta": self._serving_meta,
        }

    @_cached_analytics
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
            "history_available": True,
            "history_snapshots": int(self.history["snapshot_date"].nunique()),
        }

    @_cached_analytics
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

    @_cached_analytics
    def mrr_at_risk_history(
        self,
        *,
        plan: str | None = None,
        company_size: str | None = None,
        billing_cycle: str | None = None,
    ) -> dict[str, Any]:
        history = self.history
        if plan:
            history = history[history["plan_code"] == plan]
        if company_size:
            history = history[history["company_size"] == company_size]
        if billing_cycle:
            history = history[history["billing_cycle"] == billing_cycle]
        months: list[dict[str, Any]] = []
        for snapshot_date, group in history.groupby("snapshot_date", sort=True):
            bands: dict[str, float] = {}
            band_accounts: dict[str, int] = {}
            for band in ("high", "medium", "low"):
                subset = group[group["risk_band"] == band]
                band_accounts[band] = int(len(subset))
                bands[band] = round(float(subset["mrr"].sum()), 2)
            labels = (
                group["label_status"].value_counts()
                if "label_status" in group
                else pd.Series(dtype=int)
            )
            positive = int(labels.get("positive", 0))
            negative = int(labels.get("negative", 0))
            censored = int(labels.get("censored", 0))
            observed = positive + negative
            months.append(
                {
                    "snapshot_date": snapshot_date.isoformat(),
                    "accounts": int(len(group)),
                    "mrr": round(float(group["mrr"].sum()), 2),
                    "high_accounts": band_accounts["high"],
                    "high_mrr": bands["high"],
                    "medium_accounts": band_accounts["medium"],
                    "medium_mrr": bands["medium"],
                    "low_accounts": band_accounts["low"],
                    "low_mrr": bands["low"],
                    "mean_probability": round(float(group["churn_probability"].mean()), 4),
                    "at_risk_share": round(
                        (bands["high"] + bands["medium"]) / float(group["mrr"].sum()), 4
                    )
                    if float(group["mrr"].sum()) > 0
                    else 0.0,
                    # Only report a monthly churn rate when every label in the month is
                    # observed; a partially censored month only shows known churners and would
                    # otherwise produce a misleading rate (e.g. 100% with zero negatives).
                    "observed_churn_rate": (
                        round(positive / observed, 4) if observed and censored == 0 else None
                    ),
                    "positive": positive,
                    "negative": negative,
                    "censored": censored,
                }
            )
        return {
            "months": months,
            "snapshot_date": self.snapshot_date,
            "filters": {"plan": plan, "company_size": company_size, "billing_cycle": billing_cycle},
            "note": (
                "MRR by risk band per monthly snapshot using the current model. Observed churn "
                "rate is positive/(positive+negative) and is shown only for fully observed "
                "months (no censored labels); censored rows are never treated as negatives."
            ),
        }

    @_cached_analytics
    def renewal_calendar(
        self,
        *,
        plan: str | None = None,
        company_size: str | None = None,
        billing_cycle: str | None = None,
        months: int = 12,
    ) -> dict[str, Any]:
        frame = self._filtered_accounts(
            plan=plan, company_size=company_size, billing_cycle=billing_cycle
        )
        frame = frame.copy()
        snapshot_date = max(frame["snapshot_date"]) if len(frame) else date.today()
        month_index = frame["renewal_date"].apply(lambda value: value.strftime("%Y-%m"))
        frame["_month"] = month_index
        start_year, start_month = snapshot_date.year, snapshot_date.month
        buckets: list[dict[str, Any]] = []
        for offset in range(months):
            # Buckets cover the next ``months`` calendar months after the snapshot month.
            total = start_month + offset
            year = start_year + total // 12
            month = total % 12 + 1
            key = f"{year:04d}-{month:02d}"
            group = frame[frame["_month"] == key]
            high = group[group["risk_band"] == "high"]
            medium = group[group["risk_band"] == "medium"]
            low = group[group["risk_band"] == "low"]
            month_mrr = float(group["mrr"].sum())
            high_mrr = float(high["mrr"].sum())
            buckets.append(
                {
                    "month": key,
                    "month_label": date(year, month, 1).strftime("%b %Y"),
                    "accounts": int(len(group)),
                    "mrr": round(month_mrr, 2),
                    "high_risk_accounts": int(len(high)),
                    "high_risk_mrr": round(high_mrr, 2),
                    "medium_risk_mrr": round(float(medium["mrr"].sum()), 2),
                    "low_risk_mrr": round(float(low["mrr"].sum()), 2),
                    "high_risk_mrr_share": round(high_mrr / month_mrr, 4) if month_mrr > 0 else 0.0,
                    "mean_probability": round(float(group["churn_probability"].mean()), 4)
                    if len(group)
                    else None,
                }
            )
        return {
            "snapshot_date": snapshot_date.isoformat(),
            "months": buckets,
            "total_mrr": round(sum(bucket["mrr"] for bucket in buckets), 2),
            "total_accounts": int(sum(bucket["accounts"] for bucket in buckets)),
            "note": (
                "Next renewal date = snapshot date + days_to_renewal for each account's active "
                "billing period; amounts are current snapshot MRR, not invoices."
            ),
        }

    @_cached_analytics
    def segments_summary(self) -> dict[str, Any]:
        latest = self.frame
        history_observed = self.history
        observation_end = self._manifest.get("observation_end_date") if self._manifest else None
        observed_mask = _observed_label_mask(history_observed, observation_end)
        rate_by_dimension: dict[str, dict[str, float | None]] = {}
        for dimension in ("plan_code", "company_size", "billing_cycle", "industry"):
            if "label_status" not in history_observed.columns:
                rate_by_dimension[dimension] = {}
                continue
            observed = history_observed[observed_mask]
            rates: dict[str, float | None] = {}
            for value, group in observed.groupby(dimension, sort=True):
                positives = int((group["label_status"] == "positive").sum())
                rates[str(value)] = round(positives / len(group), 4) if len(group) else None
            rate_by_dimension[dimension] = rates

        dimensions: dict[str, list[dict[str, Any]]] = {}
        names = {
            "plan_code": "plan",
            "company_size": "company_size",
            "billing_cycle": "billing_cycle",
            "industry": "industry",
        }
        for dimension, name in names.items():
            rows: list[dict[str, Any]] = []
            for value, group in latest.groupby(dimension, sort=True):
                high = group[group["risk_band"] == "high"]
                medium = group[group["risk_band"] == "medium"]
                low = group[group["risk_band"] == "low"]
                rows.append(
                    {
                        "segment": str(value),
                        "accounts": int(len(group)),
                        "mrr": round(float(group["mrr"].sum()), 2),
                        "high_risk_accounts": int(len(high)),
                        "high_risk_mrr": round(float(high["mrr"].sum()), 2),
                        "medium_risk_mrr": round(float(medium["mrr"].sum()), 2),
                        "low_risk_mrr": round(float(low["mrr"].sum()), 2),
                        "mean_probability": round(float(group["churn_probability"].mean()), 4),
                        "observed_churn_rate": rate_by_dimension.get(dimension, {}).get(str(value)),
                    }
                )
            rows.sort(key=lambda item: float(item["mrr"]), reverse=True)
            dimensions[name] = rows
        return {
            "snapshot_date": self.snapshot_date,
            "dimensions": dimensions,
            "note": (
                "Latest-snapshot account/MRR risk stats combined with observed 60-day churn rates "
                "across all labeled historical snapshots."
            ),
        }

    @_cached_analytics
    def risk_value_matrix(self) -> dict[str, Any]:
        frame = self.frame.copy()
        prob_edges = [0.0, 0.01, 0.02, 0.035, 0.05, 1.0001]
        prob_labels = ["0-1%", "1-2%", "2-3.5%", "3.5-5%", ">=5%"]
        frame["_prob_bin"] = pd.cut(
            frame["churn_probability"].astype(float),
            bins=prob_edges,
            labels=prob_labels,
            right=False,
            include_lowest=True,
        )
        mrr_edges = [0.0, 100.0, 500.0, float("inf")]
        mrr_labels = ["<$100", "$100-$499", ">=$500"]
        frame["_mrr_tier"] = pd.cut(
            frame["mrr"].astype(float), bins=mrr_edges, labels=mrr_labels, right=False
        )
        cells: list[dict[str, Any]] = []
        matrix: list[list[int]] = []
        for prob_index, prob_label in enumerate(prob_labels):
            row_counts: list[int] = []
            for mrr_index, mrr_label in enumerate(mrr_labels):
                group = frame[
                    (frame["_prob_bin"] == prob_label) & (frame["_mrr_tier"] == mrr_label)
                ]
                high_count = int((group["risk_band"] == "high").sum())
                row_counts.append(int(len(group)))
                cells.append(
                    {
                        "prob_bin": prob_label,
                        "prob_bin_index": prob_index,
                        "mrr_tier": mrr_label,
                        "mrr_tier_index": mrr_index,
                        "accounts": int(len(group)),
                        "mrr": round(float(group["mrr"].sum()), 2),
                        "average_probability": round(float(group["churn_probability"].mean()), 5)
                        if len(group)
                        else None,
                        "high_risk_accounts": high_count,
                    }
                )
            matrix.append(row_counts)
        return {
            "snapshot_date": self.snapshot_date,
            "probability_bins": prob_labels,
            "mrr_tiers": mrr_labels,
            "cells": cells,
            "matrix": matrix,
            "total_accounts": int(len(frame)),
            "total_mrr": round(float(frame["mrr"].sum()), 2),
            "note": (
                "Bubble matrix of account count by predicted probability bin and MRR tier for the "
                "latest snapshot. Bubble size shows accounts; color intensity shows average risk."
            ),
        }

    def account_flags(self, *, above_threshold_only: bool = False) -> dict[str, Any]:
        frame = self.frame
        if above_threshold_only:
            frame = frame[frame["above_decision_threshold"]]
        counts = {
            "renewal_soon": int((frame["days_to_renewal"] <= 30).sum()),
            "failed_payments": int(
                (frame.get("failed_payments_90d", pd.Series(dtype=float)) >= 1).sum()
            )
            if "failed_payments_90d" in frame.columns
            else 0,
            "open_tickets": int(
                (frame.get("unresolved_tickets_at_snapshot", pd.Series(dtype=float)) >= 1).sum()
            )
            if "unresolved_tickets_at_snapshot" in frame.columns
            else 0,
            "risk_up": int((frame.get("risk_delta_30d", pd.Series(dtype=float)) > 0).sum())
            if "risk_delta_30d" in frame.columns
            else 0,
        }
        return {"snapshot_date": self.snapshot_date, "flags": counts}

    @_cached_analytics
    def risk_movers(
        self,
        *,
        direction: Literal["up", "down"] = "up",
        limit: int = 10,
        plan: str | None = None,
        company_size: str | None = None,
        billing_cycle: str | None = None,
    ) -> dict[str, Any]:
        frame = self.frame.copy()
        if "risk_delta_30d" not in frame.columns:
            return {
                "direction": direction,
                "snapshot_date": self.snapshot_date,
                "items": [],
                "total_with_delta": 0,
            }
        frame = frame[frame["risk_delta_30d"].notna()].copy()
        if plan:
            frame = frame[frame["plan_code"] == plan]
        if company_size:
            frame = frame[frame["company_size"] == company_size]
        if billing_cycle:
            frame = frame[frame["billing_cycle"] == billing_cycle]
        frame = frame.sort_values(
            ["risk_delta_30d", "churn_probability", "account_id"],
            ascending=[direction == "down", False, True],
        )
        items: list[dict[str, Any]] = []
        for _, row in frame.head(limit).iterrows():
            item = self.account_summary(row)
            item["previous_probability"] = round(
                float(row["churn_probability"]) - float(row["risk_delta_30d"]), 6
            )
            items.append(item)
        return {
            "direction": direction,
            "snapshot_date": self.snapshot_date,
            "total_with_delta": int(len(frame)),
            "items": items,
            "note": (
                "Change in predicted 60-day churn probability versus the previous monthly snapshot "
                "(only accounts with a prior snapshot within 45 days)."
            ),
        }

    @_cached_analytics
    def cohort_analysis(self, *, max_months: int = 12) -> dict[str, Any]:
        history = self.history[["account_id", "snapshot_date", "label_status"]].copy()
        history["snapshot_date"] = pd.to_datetime(history["snapshot_date"])
        first_dates = history.groupby("account_id")["snapshot_date"].transform("min")
        history["cohort_period"] = first_dates.dt.to_period("M")
        history["cohort"] = history["cohort_period"].apply(
            lambda period: f"{period.year}-Q{period.quarter}"
        )
        history["month_index"] = (
            (history["snapshot_date"].dt.year - history["cohort_period"].dt.year) * 12
            + (history["snapshot_date"].dt.month - history["cohort_period"].dt.month)
        ).astype(int)
        observation_end = self._manifest.get("observation_end_date") if self._manifest else None
        label_observed = _observed_label_mask(history, observation_end)
        observed = history[label_observed & (history["month_index"] < max_months)].copy()
        observed["is_churn"] = (observed["label_status"] == "positive").astype(int)
        grouped = (
            observed.groupby(["cohort", "month_index"])["is_churn"].agg(["count", "sum", "mean"])
            if not observed.empty
            else pd.DataFrame()
        )
        max_month = int(history["month_index"].max()) if len(history) else 0
        max_month_index = min(max_months - 1, max_month)
        min_cell_rows = 25
        cohort_rows: list[dict[str, Any]] = []
        for cohort in sorted(history["cohort"].unique()):
            cohort_slice = history[history["cohort"] == cohort]
            cells: list[dict[str, Any]] = []
            for month_index in range(max_month_index + 1):
                if not grouped.empty and (cohort, month_index) in grouped.index:
                    row = grouped.loc[(cohort, month_index)]
                    count = int(row["count"])
                    positives = int(row["sum"])
                    cells.append(
                        {
                            "month_index": month_index,
                            "observed_rows": count,
                            "positives": positives,
                            "churn_rate": (
                                round(positives / count, 4) if count >= min_cell_rows else None
                            ),
                            "suppressed_low_sample": 0 < count < min_cell_rows,
                        }
                    )
                else:
                    cells.append(
                        {
                            "month_index": month_index,
                            "observed_rows": 0,
                            "positives": 0,
                            "churn_rate": None,
                            "suppressed_low_sample": False,
                        }
                    )
            cohort_labels = cohort_slice[label_observed.loc[cohort_slice.index]]
            observed_cohort = int(len(cohort_labels))
            cohort_positives = int((cohort_labels["label_status"] == "positive").sum())
            cohort_rows.append(
                {
                    "cohort": str(cohort),
                    "accounts": int(cohort_slice["account_id"].nunique()),
                    "cells": cells,
                    "observed_positive": cohort_positives,
                    "observed_negative": int((cohort_labels["label_status"] == "negative").sum()),
                    "observed_churn_rate": (
                        round(cohort_positives / observed_cohort, 4)
                        if observed_cohort >= min_cell_rows
                        else None
                    ),
                }
            )
        return {
            "cohorts": cohort_rows,
            "max_month_index": max_month_index,
            "max_months": max_months,
            "min_cell_rows": min_cell_rows,
            "metric": (
                "Observed 60-day churn rate among positive/negative labeled snapshots in fully "
                "observed months (censored and partially observed months excluded)."
            ),
            "cohort_definition": (
                "Acquisition quarter approximated by each account's first observed monthly "
                "snapshot."
            ),
            "note": (
                "Month index 0 is the account's first observed snapshot month. Censored or "
                "not-yet-observed cells, including months whose 60-day label window has not "
                "fully closed by the end of the dataset, are blank rather than zero, and cells "
                f"with fewer than {min_cell_rows} observed accounts are suppressed to avoid "
                "noisy 0%/100% rates."
            ),
        }

    @_cached_analytics
    def model_drift(self) -> dict[str, Any]:
        drift_columns = [
            *NUMERIC_FEATURES,
            *CATEGORICAL_FEATURES,
            "risk_band",
            "churn_probability",
            "snapshot_date",
            "label_status",
        ]
        available = [column for column in drift_columns if column in self.history.columns]
        history = self.history[available].copy()
        history["snapshot_date"] = pd.to_datetime(history["snapshot_date"]).dt.date
        policy: list[dict[str, Any]] = []
        if self._modeling_report and isinstance(self._modeling_report.get("dataset"), dict):
            policy = list(self._modeling_report["dataset"].get("split_policy", []))
        if not policy and self._manifest:
            policy = list(self._manifest.get("split_policy", []))
        train_window = next((item for item in policy if item.get("name") == "train"), None)
        test_window = next((item for item in policy if item.get("name") == "test"), None)
        if train_window and test_window:
            reference = history[
                (history["snapshot_date"] >= date.fromisoformat(str(train_window["start_date"])))
                & (history["snapshot_date"] <= date.fromisoformat(str(train_window["end_date"])))
            ]
            current = history[
                (history["snapshot_date"] >= date.fromisoformat(str(test_window["start_date"])))
                & (history["snapshot_date"] <= date.fromisoformat(str(test_window["end_date"])))
            ]
        else:
            dates = sorted(history["snapshot_date"].unique())
            midpoint = max(1, len(dates) // 2)
            reference = history[history["snapshot_date"].isin(dates[:midpoint])]
            current = history[history["snapshot_date"].isin(dates[midpoint:])]
        if reference.empty:
            reference = history
        if current.empty:
            current = history

        features: list[dict[str, Any]] = []
        for feature in NUMERIC_FEATURES:
            if feature not in history.columns:
                continue
            psi = _psi_numeric(reference[feature], current[feature])
            reference_mean = pd.to_numeric(reference[feature], errors="coerce").mean()
            current_mean = pd.to_numeric(current[feature], errors="coerce").mean()
            features.append(
                {
                    "feature": feature,
                    "feature_type": "numeric",
                    "psi": round(psi, 4),
                    "drift_level": _drift_level(psi),
                    "reference_summary": f"mean {float(reference_mean):.2f}"
                    if pd.notna(reference_mean)
                    else "n/a",
                    "current_summary": f"mean {float(current_mean):.2f}"
                    if pd.notna(current_mean)
                    else "n/a",
                }
            )
        for feature in CATEGORICAL_FEATURES:
            if feature not in history.columns:
                continue
            psi = _psi_categorical(reference[feature], current[feature])
            ref_counts = reference[feature].astype(str).value_counts(normalize=True)
            cur_counts = current[feature].astype(str).value_counts(normalize=True)
            ref_top = (
                f"top: {str(ref_counts.index[0])} ({ref_counts.iloc[0]:.0%})"
                if len(ref_counts)
                else "n/a"
            )
            cur_top = (
                f"top: {str(cur_counts.index[0])} ({cur_counts.iloc[0]:.0%})"
                if len(cur_counts)
                else "n/a"
            )
            features.append(
                {
                    "feature": feature,
                    "feature_type": "categorical",
                    "psi": round(psi, 4),
                    "drift_level": _drift_level(psi),
                    "reference_summary": ref_top,
                    "current_summary": cur_top,
                }
            )
        features.sort(key=lambda item: float(item["psi"]), reverse=True)

        score_psi = _psi_numeric(reference["churn_probability"], current["churn_probability"])
        score_reference_mean = float(reference["churn_probability"].mean())
        score_current_mean = float(current["churn_probability"].mean())
        band_share_reference = {
            band: round(float((reference["risk_band"] == band).mean()), 4)
            for band in ("high", "medium", "low")
        }
        band_share_current = {
            band: round(float((current["risk_band"] == band).mean()), 4)
            for band in ("high", "medium", "low")
        }
        months: list[dict[str, Any]] = []
        for snapshot_date, group in history.groupby("snapshot_date", sort=True):
            labels = (
                group["label_status"].value_counts()
                if "label_status" in group
                else pd.Series(dtype=int)
            )
            positive = int(labels.get("positive", 0))
            negative = int(labels.get("negative", 0))
            observed = positive + negative
            censored = int(labels.get("censored", 0))
            months.append(
                {
                    "snapshot_date": snapshot_date.isoformat(),
                    "accounts": int(len(group)),
                    "mean_probability": round(float(group["churn_probability"].mean()), 4),
                    "high_risk_share": round(float((group["risk_band"] == "high").mean()), 4),
                    "observed_churn_rate": (
                        round(positive / observed, 4) if observed and censored == 0 else None
                    ),
                    "labeled_share": round(observed / max(1, len(group)), 4),
                }
            )
        return {
            "reference_period": {
                "name": "train" if train_window else "earlier_snapshots",
                "start_date": str(reference["snapshot_date"].min()),
                "end_date": str(reference["snapshot_date"].max()),
                "rows": int(len(reference)),
            },
            "current_period": {
                "name": "test" if test_window else "later_snapshots",
                "start_date": str(current["snapshot_date"].min()),
                "end_date": str(current["snapshot_date"].max()),
                "rows": int(len(current)),
            },
            "features": features,
            "score_drift": {
                "psi": round(score_psi, 4),
                "drift_level": _drift_level(score_psi),
                "reference_mean": round(score_reference_mean, 4),
                "current_mean": round(score_current_mean, 4),
                "reference_risk_band_share": band_share_reference,
                "current_risk_band_share": band_share_current,
            },
            "months": months,
            "psi_thresholds": {"low_lt": 0.10, "moderate_lt": 0.25},
            "note": (
                "Population Stability Index (PSI) compares the train-period feature distribution "
                "with the test-period distribution using the saved scored history. This is an "
                "offline monitoring diagnostic on synthetic data, not a live production drift "
                "alarm."
            ),
        }

    # ------------------------------------------------------------------
    # Model Lab artifacts
    # ------------------------------------------------------------------
    def modeling_report(self) -> dict[str, Any]:
        if self._modeling_report is None:
            raise ServiceError(
                "Modeling report is not available. Run churnguard-train to generate "
                "reports/modeling_report.json."
            )
        return self._modeling_report

    def explainability_report(self) -> dict[str, Any]:
        if self._explain_report is None:
            raise ServiceError(
                "Explainability report is not available. Run churnguard-explain to generate "
                "reports/explainability_report.json."
            )
        return self._explain_report

    def dataset_overview(self) -> dict[str, Any]:
        if self._manifest is None and self._eda is None:
            raise ServiceError(
                "Dataset manifest/EDA summary not available. Run churnguard-export-dataset first."
            )
        return {
            "manifest": self._manifest,
            "eda_summary": self._eda,
            "serving_meta": self._serving_meta,
            "documentation": {
                "model_card": "docs/MODEL_CARD.md",
                "data_card": "docs/DATA_CARD.md",
                "architecture": "docs/ARCHITECTURE.md",
                "phase6_report": "docs/PHASE6_EDA_AND_DATASET_REPORT.md",
                "phase7_report": "docs/PHASE7_MODELING_REPORT.md",
                "phase8_report": "docs/PHASE8_EXPLAINABILITY_REPORT.md",
                "github": "https://github.com/chouayaamen/churnguard-ai",
            },
        }

    @_cached_analytics
    def threshold_analysis(
        self,
        *,
        cost_false_negative: float,
        cost_false_positive: float,
        capacity_fraction: float,
    ) -> dict[str, Any]:
        if cost_false_negative <= 0:
            raise ServiceError("cost_false_negative must be greater than 0")
        if cost_false_positive < 0:
            raise ServiceError("cost_false_positive must be 0 or greater")
        if not 0.0 < capacity_fraction <= 1.0:
            raise ServiceError("capacity_fraction must be between 0 and 1")
        context = self._threshold_context_or_load()
        if context is None:
            raise ServiceError(
                "Validation/test split artifacts are not available for threshold analysis. "
                "Ensure validation.parquet and test.parquet exist in the dataset directory."
            )
        validation_labels = context["validation_labels"]
        validation_probs = context["validation_probs"]
        test_labels = context["test_labels"]
        test_probs = context["test_probs"]

        optimal = select_cost_threshold(
            validation_labels,
            validation_probs,
            cost_false_negative=cost_false_negative,
            cost_false_positive=cost_false_positive,
        )
        optimal_threshold = float(optimal["threshold"])
        cap_threshold = capacity_threshold(validation_probs, capacity_fraction)

        quantiles = np.linspace(0.05, 0.99, 40)
        grid_thresholds = np.unique(
            np.round(
                np.concatenate(
                    [
                        np.quantile(validation_probs, quantiles),
                        np.array([optimal_threshold, cap_threshold]),
                    ]
                ),
                6,
            )
        )
        grid: list[dict[str, Any]] = []
        for threshold in grid_thresholds:
            val_metrics = self._threshold_point(
                validation_labels, validation_probs, float(threshold)
            )
            test_metrics = self._threshold_point(test_labels, test_probs, float(threshold))
            val_metrics["expected_cost"] = round(
                cost_false_negative * val_metrics.pop("false_negatives")
                + cost_false_positive * val_metrics.pop("false_positives"),
                2,
            )
            test_metrics.pop("false_negatives", None)
            test_metrics.pop("false_positives", None)
            grid.append(
                {
                    "threshold": round(float(threshold), 6),
                    **{f"val_{key}": value for key, value in val_metrics.items()},
                    **{f"test_{key}": value for key, value in test_metrics.items()},
                }
            )

        return {
            "model_name": self.bundle.metadata["model_name"],
            "default_threshold": self.bundle.decision_threshold,
            "cost_false_negative": cost_false_negative,
            "cost_false_positive": cost_false_positive,
            "capacity_fraction": capacity_fraction,
            "validation_rows": int(len(validation_labels)),
            "test_rows": int(len(test_labels)),
            "grid": grid,
            "optimal": {
                "threshold": round(optimal_threshold, 6),
                "expected_cost": float(optimal["expected_cost"]),
                "validation": binary_metrics(
                    validation_labels, validation_probs, optimal_threshold
                ),
                "test": binary_metrics(test_labels, test_probs, optimal_threshold),
                "expected_cost_summary": optimal,
            },
            "capacity": {
                "threshold": round(float(cap_threshold), 6),
                "validation": binary_metrics(validation_labels, validation_probs, cap_threshold),
                "test": binary_metrics(test_labels, test_probs, cap_threshold),
            },
            "note": (
                "Cutoffs and the cost-optimal threshold are selected on the validation split. "
                "Test metrics are shown for analysis across cutoff choices but the test split "
                "was not used for model selection. Costs are illustrative assumptions."
            ),
        }

    @staticmethod
    def _threshold_point(
        labels: np.ndarray, probabilities: np.ndarray, threshold: float
    ) -> dict[str, Any]:
        y_true = np.asarray(labels, dtype=int)
        predicted = np.asarray(probabilities, dtype=float) >= threshold
        tp = int(np.sum(predicted & (y_true == 1)))
        fp = int(np.sum(predicted & (y_true == 0)))
        fn = int(np.sum(~predicted & (y_true == 1)))
        tn = int(np.sum(~predicted & (y_true == 0)))
        precision = tp / (tp + fp) if (tp + fp) else 0.0
        recall = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
        return {
            "precision": round(float(precision), 4),
            "recall": round(float(recall), 4),
            "f1": round(float(f1), 4),
            "contact_rate": round(float(predicted.mean()), 4) if len(predicted) else 0.0,
            "false_positives": fp,
            "false_negatives": fn,
            "true_positives": tp,
            "true_negatives": tn,
        }


__all__ = ["ArtifactError", "RiskService", "SCENARIO_DISCLAIMER", "ServiceError"]

# ruff: noqa: E501 - deterministic OpenUI Lang answer templates contain long readable prose lines.
"""Ask Averta: grounded generative-UI assistant using OpenUI Lang.

The assistant turns a natural-language question about the synthetic InsightFlow portfolio into
OpenUI Lang, which the React frontend renders with the Averta OpenUI component library. Numbers
come from the deterministic analytics service (the same data as the dashboard) and are passed to
the model as a compact JSON context.

Deployment modes:
  * Live AI: any OpenAI-compatible Chat Completions endpoint configured through environment
    variables (OpenUI Gateway / Thesys, OpenAI, OpenRouter, ...).
  * Demo templates: when no key is configured (or ``demo=true`` is requested), a deterministic
    OpenUI Lang answer is built locally from the real analytics data so the renderer, tests, and
    hosted demo remain usable without secrets or model spend.
"""

from __future__ import annotations

import json
import re
import threading
import time
from collections import deque
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import httpx
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from churnguard.api.service import RiskService, ServiceError

ASSISTANT_DISCLAIMER = (
    "AI-generated answer built from Averta's deterministic synthetic analytics. It may contain "
    "mistakes; scores and drivers describe model associations, not causal effects."
)

SUGGESTED_QUESTIONS: tuple[str, ...] = (
    "Which segments carry the most high-risk MRR?",
    "Show the 5 accounts with the biggest risk increase",
    "Summarize model performance and its main limitations",
    "What do the cohort churn rates show?",
)

DEFAULT_GATEWAY_BASE_URL = "https://api.thesys.dev/v1"
DEFAULT_OPENUI_MODEL = "google/gemini-4-hydrogen-free"

_PROMPT_PATH = Path(__file__).with_name("assistant_prompt.txt")
_SPEC_PATH = Path(__file__).with_name("assistant_prompt.spec.json")
_PROMPT_OPTIONS_PATH = Path(__file__).with_name("assistant_prompt_options.json")

DEMO_DISCLAIMER = (
    "Demo template answer generated deterministically from the Averta analytics data "
    "(no model call). Live AI answers are used when a model key is configured."
)

# Trusted app instructions appended after the Gateway config block by generateSystemPrompt
# in cloud mode. Never include user-written text here.
APP_INSTRUCTIONS = (
    "You are Ask Averta, the analytics assistant for the fictional B2B SaaS company InsightFlow. "
    "The user message contains an 'Averta analytics context' JSON block followed by the question. "
    "Use ONLY facts, accounts, dates, and numbers from that context; never invent metrics or "
    "accounts. If the context does not contain what is needed, say so briefly. Describe model "
    "associations, not causal effects, and note that all data is synthetic when relevant. "
    "Respond only with a single OpenUI Lang program that starts with `root = Stack([...])`."
)


class AssistantError(Exception):
    """User-facing assistant failure with an HTTP status code."""

    def __init__(self, message: str, *, status_code: int = 503) -> None:
        super().__init__(message)
        self.status_code = status_code


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class LLMConfig:
    api_key: str | None
    base_url: str
    model: str | None
    provider: str
    is_gateway: bool = True


class AssistantEnv(BaseSettings):
    """Assistant settings loaded from process environment variables and the local .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    thesys_api_key: SecretStr | None = None
    openui_model: str | None = None
    averta_llm_api_key: SecretStr | None = None
    averta_llm_base_url: str | None = None
    averta_llm_model: str | None = None


def _secret_text(value: SecretStr | str | None) -> str:
    if value is None:
        return ""
    if isinstance(value, SecretStr):
        return value.get_secret_value().strip()
    return str(value).strip()


def resolve_llm_config() -> LLMConfig:
    """Resolve OpenUI Gateway (default) or an optional custom OpenAI-compatible endpoint.

    Defaults follow the OpenUI skill: ``THESYS_API_KEY`` + ``OPENUI_MODEL`` against
    ``https://api.thesys.dev/v1``. The ``AVERTA_LLM_*`` variables remain as advanced overrides.
    """
    env = AssistantEnv()
    api_key = _secret_text(env.thesys_api_key) or _secret_text(env.averta_llm_api_key)
    base_url = (env.averta_llm_base_url or "").strip().rstrip("/") or DEFAULT_GATEWAY_BASE_URL
    model = (env.openui_model or env.averta_llm_model or "").strip() or DEFAULT_OPENUI_MODEL
    is_gateway = "thesys.dev" in base_url
    if not api_key:
        return LLMConfig(
            api_key=None,
            base_url=base_url,
            model=None,
            provider="none",
            is_gateway=is_gateway,
        )
    return LLMConfig(
        api_key=api_key,
        base_url=base_url,
        model=model,
        provider="openui-gateway" if is_gateway else "openai-compatible",
        is_gateway=is_gateway,
    )


def status() -> dict[str, Any]:
    """Return safe assistant configuration status for the UI (never exposes the key)."""
    config = resolve_llm_config()
    configured = bool(config.api_key)
    return {
        "configured": configured,
        "provider": config.provider if configured else "none",
        "model": config.model if configured else None,
        "demo_available": True,
        "suggested_questions": list(SUGGESTED_QUESTIONS),
        "disclaimer": ASSISTANT_DISCLAIMER,
        "setup_hint": None
        if configured
        else (
            "Live AI answers are disabled on this deployment. Set THESYS_API_KEY and OPENUI_MODEL "
            "(default google/gemini-4-hydrogen-free) on the API server to use OpenUI Gateway; "
            "create a key at https://console.thesys.dev/keys/create?from=agent or run "
            "`npx @openuidev/cli@latest generate-api-key`. You can still preview demo answers below "
            "without a key."
        ),
    }


# ---------------------------------------------------------------------------
# Rate limiting (in-process; fine for the single-instance demo)
# ---------------------------------------------------------------------------


class RateLimiter:
    def __init__(self, *, max_requests: int = 12, window_seconds: int = 60) -> None:
        self._max_requests = max_requests
        self._window = window_seconds
        self._lock = threading.Lock()
        self._hits: dict[str, deque[float]] = {}

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] > self._window:
                hits.popleft()
            if len(hits) >= self._max_requests:
                raise AssistantError(
                    "Too many questions in a short time. Please wait a minute and try again.",
                    status_code=429,
                )
            hits.append(now)
            if len(self._hits) > 500:
                stale = [name for name, bucket in self._hits.items() if not bucket]
                for name in stale:
                    self._hits.pop(name, None)


_RATE_LIMITER = RateLimiter()


# ---------------------------------------------------------------------------
# Grounded analytics context
# ---------------------------------------------------------------------------


def _safe(call: Any, default: Any = None) -> Any:
    try:
        return call()
    except ServiceError:
        return default


def _extract_account_ids(question: str) -> list[int]:
    found: list[int] = []
    for match in re.finditer(r"(?:account\s*#?\s*|#)(\d{1,6})", question, flags=re.IGNORECASE):
        value = int(match.group(1))
        if value not in found:
            found.append(value)
    return found[:2]


def _monthly_observed_rate(months: list[dict[str, Any]]) -> float | None:
    positive = sum(int(m.get("positive", 0)) for m in months)
    negative = sum(int(m.get("negative", 0)) for m in months)
    total = positive + negative
    return round(positive / total, 4) if total else None


def _compact_metrics(metrics: dict[str, Any]) -> dict[str, Any]:
    keys = (
        "rows",
        "positives",
        "churn_rate",
        "threshold",
        "predicted_positive_rate",
        "roc_auc",
        "pr_auc",
        "precision",
        "recall",
        "f1",
        "brier_score",
    )
    return {key: metrics.get(key) for key in keys if key in metrics}


def _compact_segment_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    keys = (
        "segment",
        "accounts",
        "mrr",
        "high_risk_accounts",
        "high_risk_mrr",
        "mean_probability",
        "observed_churn_rate",
    )
    return [{key: row.get(key) for key in keys} for row in rows]


def _compact_mover(item: dict[str, Any]) -> dict[str, Any]:
    keys = (
        "account_id",
        "plan_code",
        "billing_cycle",
        "company_size",
        "industry",
        "mrr",
        "churn_probability",
        "previous_probability",
        "risk_delta_30d",
        "risk_band",
        "renewal_date",
        "days_to_renewal",
        "top_driver",
        "top_driver_contribution",
        "risk_rank",
    )
    return {key: item.get(key) for key in keys if key in item}


def _account_context(service: RiskService, account_id: int) -> dict[str, Any]:
    account = service.get_account(account_id)
    if account is None:
        return {
            "account_id": account_id,
            "error": "No account with this ID exists in the snapshot.",
        }
    explanation = service.explain_account(account_id, top_n=5)
    history = service.get_account_history(account_id)
    context: dict[str, Any] = {
        "account_id": account_id,
        "snapshot_date": account.get("snapshot_date"),
        "plan_code": account.get("plan_code"),
        "billing_cycle": account.get("billing_cycle"),
        "company_size": account.get("company_size"),
        "industry": account.get("industry"),
        "mrr": account.get("mrr"),
        "tenure_days": account.get("tenure_days"),
        "days_to_renewal": account.get("days_to_renewal"),
        "renewal_date": account.get("renewal_date"),
        "priority_score": account.get("priority_score"),
        "risk_rank": account.get("risk_rank"),
        "churn_probability": account.get("churn_probability"),
        "risk_band": account.get("risk_band"),
        "risk_delta_30d": account.get("risk_delta_30d"),
        "top_driver": account.get("top_driver"),
        "decision_threshold": account.get("decision_threshold"),
        "risk_bands": account.get("risk_bands"),
    }
    if explanation is not None:
        context["summary_sentences"] = explanation.get("summary_sentences", [])
        context["top_reasons"] = [
            {
                "feature": reason.get("feature"),
                "value": reason.get("value"),
                "baseline_value": reason.get("baseline_value"),
                "probability_if_baseline": reason.get("probability_if_baseline"),
                "contribution": reason.get("contribution"),
            }
            for reason in explanation.get("top_reasons", [])[:5]
        ]
        context["playbook_suggestions"] = [
            {
                "title": item.get("title"),
                "urgency": item.get("urgency"),
                "suggested_action": item.get("suggested_action"),
            }
            for item in explanation.get("playbook_suggestions", [])[:3]
        ]
    if history is not None:
        columns = (
            "snapshot_date",
            "churn_probability",
            "risk_band",
            "mrr",
            "days_to_renewal",
            "logins_30d",
            "active_days_30d",
            "failed_payments_90d",
            "support_tickets_30d",
            "label_status",
        )
        context["recent_history"] = [
            {key: row.get(key) for key in columns if key in row}
            for row in history.get("snapshots", [])[-8:]
        ]
    return context


def build_context(service: RiskService, question: str) -> dict[str, Any]:
    """Build a compact, grounded analytics context for one question."""
    summary = service.analytics_summary()
    segments = _safe(service.segments_summary)
    history = _safe(service.mrr_at_risk_history, {"months": []})
    report = _safe(service.modeling_report)
    threshold = _safe(
        lambda: service.threshold_analysis(
            cost_false_negative=2400.0, cost_false_positive=150.0, capacity_fraction=0.05
        )
    )
    drift = _safe(service.model_drift)
    explain_report = _safe(service.explainability_report)
    cohorts = _safe(lambda: service.cohort_analysis(max_months=12))
    movers_up = _safe(lambda: service.risk_movers(direction="up", limit=5), {"items": []})
    movers_down = _safe(lambda: service.risk_movers(direction="down", limit=5), {"items": []})

    months = history.get("months", [])
    fully_observed = [m for m in months if m.get("observed_churn_rate") is not None]
    context: dict[str, Any] = {
        "snapshot_date": summary.get("snapshot_date"),
        "data_notes": [
            "All data is synthetic for the fictional B2B SaaS company InsightFlow.",
            "Risk probabilities are 60-day account-level churn scores; risk bands and decision "
            "thresholds are validation-derived.",
            "Observed churn rates include only fully observed snapshot months; censored or "
            "partially observed months are excluded, never treated as negatives.",
            "Model drivers / SHAP / playbooks describe associations, not causal effects.",
            "Retention scenarios are hypothetical arithmetic, not causal impact estimates.",
            "Priority score is a transparent ordering heuristic (60% risk, 25% MRR share, 15% "
            "renewal urgency), not a model output.",
        ],
        "portfolio": {
            "total_accounts": summary.get("total_accounts"),
            "total_mrr": summary.get("total_mrr"),
            "mean_churn_probability": summary.get("mean_churn_probability"),
            "decision_threshold": summary.get("decision_threshold"),
            "above_decision_threshold_accounts": summary.get("above_decision_threshold_accounts"),
            "risk_bands": summary.get("risk_bands"),
            "by_plan": summary.get("by_plan"),
            "by_company_size": summary.get("by_company_size"),
            "by_billing_cycle": summary.get("by_billing_cycle"),
            "observed_60d_churn_latest_2_fully_observed_months": _monthly_observed_rate(
                fully_observed[-2:]
            ),
            "observed_60d_churn_prior_2_fully_observed_months": _monthly_observed_rate(
                fully_observed[-4:-2]
            ),
        },
        "monthly_history": [
            {
                "month": str(m.get("snapshot_date"))[:7],
                "snapshot_date": m.get("snapshot_date"),
                "accounts": m.get("accounts"),
                "mrr": m.get("mrr"),
                "high_mrr": m.get("high_mrr"),
                "medium_mrr": m.get("medium_mrr"),
                "low_mrr": m.get("low_mrr"),
                "mean_probability": m.get("mean_probability"),
                "observed_churn_rate": m.get("observed_churn_rate"),
            }
            for m in months
        ],
    }

    if segments:
        context["segments"] = {
            dimension: _compact_segment_rows(rows)
            for dimension, rows in segments.get("dimensions", {}).items()
        }
    context["risk_movers"] = {
        "note": movers_up.get("note"),
        "rising": [_compact_mover(item) for item in movers_up.get("items", [])[:5]],
        "falling": [_compact_mover(item) for item in movers_down.get("items", [])[:5]],
    }
    if report:
        test_metrics = report.get("test_metrics", {})
        validation_metrics = report.get("validation_metrics", {})
        context["model"] = {
            "selected_model": report.get("selected_model", {}).get("name"),
            "selection_metric": report.get("selected_model", {}).get("selection_metric"),
            "hyperparameters": report.get("selected_model", {}).get("hyperparameters"),
            "validation_metrics": _compact_metrics(validation_metrics),
            "test_metrics": _compact_metrics(test_metrics),
            "test_calibration_curve": test_metrics.get("calibration_curve", []),
            "model_comparison": {
                name: {
                    "train": {
                        "roc_auc": values.get("train", {}).get("roc_auc"),
                        "pr_auc": values.get("train", {}).get("pr_auc"),
                        "brier_score": values.get("train", {}).get("brier_score"),
                    },
                    "validation": _compact_metrics(values.get("validation", {})),
                }
                for name, values in report.get("model_comparison", {}).items()
            },
            "threshold_policy": report.get("threshold_policy"),
            "test_top_k_summary": report.get("test_top_k_summary"),
            "test_risk_band_summary": report.get("test_risk_band_summary"),
            "rolling_origin_backtest": (report.get("rolling_origin_backtest") or {}).get("summary"),
            "temporal_stability_test_by_month": report.get("temporal_stability", {}).get(
                "test_by_month", []
            ),
        }
    if threshold:
        context["threshold_lab"] = {
            "cost_assumptions": {
                "cost_false_negative": threshold.get("cost_false_negative"),
                "cost_false_positive": threshold.get("cost_false_positive"),
                "capacity_fraction": threshold.get("capacity_fraction"),
            },
            "note": threshold.get("note"),
            "cost_optimal": {
                "threshold": threshold.get("optimal", {}).get("threshold"),
                "expected_cost": threshold.get("optimal", {}).get("expected_cost"),
                "validation": _compact_metrics(threshold.get("optimal", {}).get("validation", {})),
                "test": _compact_metrics(threshold.get("optimal", {}).get("test", {})),
            },
            "capacity": {
                "threshold": threshold.get("capacity", {}).get("threshold"),
                "validation": _compact_metrics(threshold.get("capacity", {}).get("validation", {})),
                "test": _compact_metrics(threshold.get("capacity", {}).get("test", {})),
            },
        }
    if drift:
        context["drift"] = {
            "reference_period": drift.get("reference_period"),
            "current_period": drift.get("current_period"),
            "score_drift": drift.get("score_drift"),
            "psi_thresholds": drift.get("psi_thresholds"),
            "top_features": [
                {
                    "feature": feature.get("feature"),
                    "psi": feature.get("psi"),
                    "drift_level": feature.get("drift_level"),
                    "reference_summary": feature.get("reference_summary"),
                    "current_summary": feature.get("current_summary"),
                }
                for feature in drift.get("features", [])[:8]
            ],
            "note": drift.get("note"),
        }
    if explain_report:
        permutation = explain_report.get("global_permutation_importance", {}).get("features", [])
        shap_global = (explain_report.get("shap") or {}).get("global_mean_abs_shap") or []
        context["explainability"] = {
            "permutation_importance_top": [
                {
                    "feature": row.get("feature"),
                    "importance_mean": row.get("importance_mean"),
                }
                for row in permutation[:6]
            ],
            "shap_mean_abs_log_odds_top": [
                {
                    "feature": row.get("feature"),
                    "mean_abs_shap_log_odds": row.get("mean_abs_shap_log_odds"),
                }
                for row in shap_global[:6]
            ],
        }
    if cohorts:
        context["cohorts"] = {
            "max_month_index": cohorts.get("max_month_index"),
            "min_cell_rows": cohorts.get("min_cell_rows"),
            "definition": cohorts.get("cohort_definition"),
            "note": cohorts.get("note"),
            "rows": [
                {
                    "cohort": row.get("cohort"),
                    "accounts": row.get("accounts"),
                    "observed_churn_rate": row.get("observed_churn_rate"),
                    "cells_with_observed_rate": [
                        [cell.get("month_index"), cell.get("churn_rate")]
                        for cell in row.get("cells", [])
                        if cell.get("churn_rate") is not None
                    ],
                }
                for row in cohorts.get("cohorts", [])
            ],
        }

    account_ids = _extract_account_ids(question)
    if account_ids:
        context["accounts"] = [_account_context(service, account_id) for account_id in account_ids]
    return context


# ---------------------------------------------------------------------------
# OpenUI Lang helpers for deterministic demo answers
# ---------------------------------------------------------------------------


def _s(value: Any) -> str:
    return json.dumps(str(value), ensure_ascii=False)


def _money(value: float | int | None) -> str:
    if value is None:
        return "n/a"
    return f"${float(value):,.0f}"


def _pct(value: float | None) -> str:
    if value is None:
        return "n/a"
    return f"{float(value) * 100:.1f}%"


def _pts(value: float | None) -> str:
    if value is None:
        return "n/a"
    return f"{float(value) * 100:+.1f} pts"


def _label(value: Any) -> str:
    return str(value or "").replace("_", " ").strip().capitalize()


def _obj(**kwargs: Any) -> str:
    parts: list[str] = []
    for key, value in kwargs.items():
        if value is None:
            continue
        if isinstance(value, bool):
            literal = "true" if value else "false"
        elif isinstance(value, (int, float)):
            literal = repr(value)
        else:
            literal = _s(value)
        parts.append(f"{key}: {literal}")
    return "{" + ", ".join(parts) + "}"


def _str_list(values: list[Any]) -> str:
    return "[" + ", ".join(_s(item) for item in values) + "]"


def _rows(rows: list[list[Any]]) -> str:
    return "[" + ", ".join(_str_list(row) for row in rows) + "]"


def _obj_list(items: list[dict[str, Any]]) -> str:
    return "[" + ", ".join(_obj(**item) for item in items) + "]"


def _kpis(items: list[dict[str, Any]]) -> str:
    return _obj_list(items)


def _account_bullet(item: dict[str, Any]) -> str:
    return _obj(
        account_id=int(item["account_id"]),
        probability=_pct(item.get("churn_probability")),
        band=str(item.get("risk_band") or "low"),
        mrr=_money(item.get("mrr")),
        delta=_pts(item.get("risk_delta_30d")),
        driver=_label(item.get("top_driver")),
        renewal=str(item.get("renewal_date")) if item.get("renewal_date") else None,
    )


def _accounts_list(items: list[dict[str, Any]]) -> str:
    return "[" + ", ".join(_account_bullet(item) for item in items) + "]"


def _demo_overview(service: RiskService) -> str:
    summary = service.analytics_summary()
    segments = service.segments_summary()
    high = summary["risk_bands"]["high"]
    medium = summary["risk_bands"]["medium"]
    history = _safe(service.mrr_at_risk_history, {"months": []})
    observed = [m for m in history.get("months", []) if m.get("observed_churn_rate") is not None]
    observed_rate = _monthly_observed_rate(observed[-2:])
    plans = sorted(
        segments["dimensions"]["plan"], key=lambda row: row["high_risk_mrr"], reverse=True
    )
    lines = [
        "root = Stack([heading, summary, kpis, plans, caveat, followups])",
        "heading = Heading("
        + _s("Where churn risk and revenue concentrate")
        + ", "
        + _s(f"Snapshot {summary['snapshot_date']} · synthetic InsightFlow portfolio")
        + ")",
        "summary = TextBlock("
        + _s(
            f"High-risk accounts hold {_money(high['mrr'])} of {_money(summary['total_mrr'])} total "
            f"MRR across {high['accounts']:,} accounts ({_pct(high['share_of_mrr'])} of MRR). "
            f"Observed 60-day churn in the latest fully observed two months is {_pct(observed_rate)}."
        )
        + ")",
        "kpis = KpiRow("
        + _kpis(
            [
                {
                    "label": "Total MRR",
                    "value": _money(summary["total_mrr"]),
                    "sub": f"{summary['total_accounts']:,} active accounts",
                },
                {
                    "label": "High-risk MRR",
                    "value": _money(high["mrr"]),
                    "sub": f"{_pct(high['share_of_mrr'])} of MRR · {high['accounts']:,} accounts",
                    "tone": "rose",
                },
                {
                    "label": "MRR at risk",
                    "value": _money(high["mrr"] + medium["mrr"]),
                    "sub": f"high + medium · {_pct(high['share_of_mrr'] + medium['share_of_mrr'])} of MRR",
                    "tone": "amber",
                },
                {
                    "label": "Observed 60-day churn",
                    "value": _pct(observed_rate),
                    "sub": "latest 2 fully observed months",
                    "tone": "teal",
                },
            ]
        )
        + ")",
        "plans = BarChart("
        + _s("High-risk MRR by plan")
        + ", "
        + _obj_list(
            [
                {
                    "label": _label(row["segment"]),
                    "value": round(float(row["high_risk_mrr"]), 2),
                    "tone": "rose",
                }
                for row in plans
            ]
        )
        + ", "
        + _s("Current snapshot high-risk MRR exposure")
        + ", "
        + _s("")
        + ")",
        "caveat = Callout("
        + _s("caveat")
        + ", "
        + _s("Synthetic data, not causal")
        + ", "
        + _s(
            "Scores, SHAP drivers, and playbooks describe model associations on synthetic data, "
            "not causal effects. Scenario Lab outputs are hypothetical arithmetic."
        )
        + ")",
        "followups = FollowUps("
        + _str_list(
            [
                "Show the top rising-risk accounts",
                "Summarize model performance and its main limitations",
                "What do the cohort churn rates show?",
            ]
        )
        + ")",
    ]
    return "\n".join(lines)


def _demo_movers(service: RiskService, *, falling: bool = False) -> str:
    direction: Literal["up", "down"] = "down" if falling else "up"
    movers = service.risk_movers(direction=direction, limit=5)
    items = movers.get("items", [])
    if not items:
        return _demo_overview(service)
    label = "Falling-risk accounts" if falling else "Biggest 30-day risk increases"
    intro = (
        "These accounts have the largest predicted-risk decrease versus the previous snapshot."
        if falling
        else "These accounts are not all in the high-risk band yet, but their predicted 60-day "
        "churn probability is rising fastest."
    )
    return "\n".join(
        [
            "root = Stack([heading, intro, accounts, caveat, followups])",
            "heading = Heading("
            + _s(label)
            + ", "
            + _s(
                f"Change in predicted 60-day churn probability vs prior snapshot · {movers.get('snapshot_date')}"
            )
            + ")",
            "intro = TextBlock(" + _s(intro) + ")",
            "accounts = RiskAccounts("
            + _accounts_list(items)
            + ", "
            + _s("Top 5 accounts by 30-day risk change")
            + ")",
            "caveat = Callout("
            + _s("caveat")
            + ", "
            + _s("Model association, not cause")
            + ", "
            + _s(
                "Risk changes compare model scores between monthly snapshots and may reflect "
                "updated payment, renewal, or engagement signals rather than a single cause."
            )
            + ")",
            "followups = FollowUps("
            + _str_list(
                [
                    f"Explain account {items[0]['account_id']}",
                    "Which segments carry the most high-risk MRR?",
                ]
            )
            + ")",
        ]
    )


def _demo_segments(service: RiskService) -> str:
    summary = service.analytics_summary()
    segments = service.segments_summary()
    high = summary["risk_bands"]["high"]
    plans = sorted(
        segments["dimensions"]["plan"], key=lambda row: row["high_risk_mrr"], reverse=True
    )
    sizes = sorted(
        segments["dimensions"]["company_size"], key=lambda row: row["high_risk_mrr"], reverse=True
    )
    return "\n".join(
        [
            "root = Stack([heading, summary, kpis, plan_chart, plan_table, size_table, caveat, followups])",
            "heading = Heading("
            + _s("High-risk MRR by segment")
            + ", "
            + _s(
                f"Snapshot {summary['snapshot_date']} · observed churn uses fully observed months only"
            )
            + ")",
            "summary = TextBlock("
            + _s(
                "Enterprise carries the largest high-risk MRR in dollars, but Starter and "
                "Professional accounts show higher observed churn rates. Monthly-billed accounts "
                "churn far more often than annual accounts in this synthetic dataset."
            )
            + ")",
            "kpis = KpiRow("
            + _kpis(
                [
                    {
                        "label": "High-risk MRR",
                        "value": _money(high["mrr"]),
                        "sub": f"{_pct(high['share_of_mrr'])} of total MRR",
                        "tone": "rose",
                    },
                    {
                        "label": "High-risk accounts",
                        "value": f"{high['accounts']:,}",
                        "sub": f"{_pct(high['share_of_accounts'])} of accounts",
                    },
                    {
                        "label": "Total MRR",
                        "value": _money(summary["total_mrr"]),
                        "sub": f"{summary['total_accounts']:,} active accounts",
                    },
                ]
            )
            + ")",
            "plan_chart = BarChart("
            + _s("High-risk MRR by plan")
            + ", "
            + _obj_list(
                [
                    {
                        "label": _label(row["segment"]),
                        "value": round(float(row["high_risk_mrr"]), 2),
                        "tone": "rose",
                    }
                    for row in plans
                ]
            )
            + ", "
            + _s("Current snapshot high-risk MRR exposure")
            + ", "
            + _s("")
            + ")",
            "plan_table = DataTable("
            + _str_list(["Plan", "Accounts", "MRR", "High-risk MRR", "Observed churn"])
            + ", "
            + _rows(
                [
                    [
                        _label(row["segment"]),
                        f"{row['accounts']:,}",
                        _money(row["mrr"]),
                        _money(row["high_risk_mrr"]),
                        _pct(row["observed_churn_rate"]),
                    ]
                    for row in plans
                ]
            )
            + ", "
            + _s("Exposure by plan at the latest snapshot")
            + ", "
            + _s("Observed churn excludes censored and partially observed months.")
            + ")",
            "size_table = DataTable("
            + _str_list(
                [
                    "Company size",
                    "Accounts",
                    "High-risk accounts",
                    "High-risk MRR",
                    "Observed churn",
                ]
            )
            + ", "
            + _rows(
                [
                    [
                        _label(row["segment"]),
                        f"{row['accounts']:,}",
                        f"{row['high_risk_accounts']:,}",
                        _money(row["high_risk_mrr"]),
                        _pct(row["observed_churn_rate"]),
                    ]
                    for row in sizes
                ]
            )
            + ", "
            + _s("Exposure by company size")
            + ", "
            + _s("Risk bands are validation-derived; exposure is not guaranteed loss.")
            + ")",
            "caveat = Callout("
            + _s("caveat")
            + ", "
            + _s("Synthetic data, not causal")
            + ", "
            + _s(
                "Segment differences are descriptive associations in a synthetic dataset. "
                "Observed churn rates exclude censored and partially observed months."
            )
            + ")",
            "followups = FollowUps("
            + _str_list(
                [
                    "Show the top rising-risk accounts",
                    "Compare cost-optimal and capacity thresholds",
                ]
            )
            + ")",
        ]
    )


def _demo_model(service: RiskService) -> str:
    report = service.modeling_report()
    test = report["test_metrics"]
    val = report["validation_metrics"]
    comparison = report["model_comparison"]
    top_k = report["test_top_k_summary"]
    backtest = (report.get("rolling_origin_backtest") or {}).get("summary") or {}
    selected = report["selected_model"]["name"]
    rows = [
        [
            name.replace("_", " ").title(),
            _pct(values["train"].get("roc_auc")),
            _pct(values["train"].get("pr_auc")),
            _pct(values["validation"].get("roc_auc")),
            _pct(values["validation"].get("pr_auc")),
            f"{values['validation'].get('brier_score', 0):.4f}",
        ]
        for name, values in comparison.items()
    ]
    return "\n".join(
        [
            "root = Stack([heading, summary, kpis, table, backtest_note, caveat, followups])",
            "heading = Heading("
            + _s("Model performance and honest limitations")
            + ", "
            + _s(f"Selected model: {selected.replace('_', ' ')} · selected on validation PR-AUC")
            + ")",
            "summary = TextBlock("
            + _s(
                f"Test PR-AUC is {_pct(test.get('pr_auc'))} against a {_pct(test.get('churn_rate'))} "
                f"base churn rate, with ROC-AUC {_pct(test.get('roc_auc'))} and Brier "
                f"{test.get('brier_score', 0):.4f}. The top 5% highest-risk accounts capture "
                f"{_pct(top_k.get('recall_at_k'))} of test churners ({top_k.get('lift_vs_base_rate', 0):.2f}x lift)."
            )
            + ")",
            "kpis = KpiRow("
            + _kpis(
                [
                    {
                        "label": "Test ROC-AUC",
                        "value": _pct(test.get("roc_auc")),
                        "sub": f"validation {_pct(val.get('roc_auc'))}",
                        "tone": "teal",
                    },
                    {
                        "label": "Test PR-AUC",
                        "value": _pct(test.get("pr_auc")),
                        "sub": f"base churn {_pct(test.get('churn_rate'))}",
                        "tone": "amber",
                    },
                    {
                        "label": "Top-5% ranking lift",
                        "value": f"{top_k.get('lift_vs_base_rate', 0):.2f}x",
                        "sub": f"precision {_pct(top_k.get('precision_at_k'))}",
                        "tone": "emerald",
                    },
                    {
                        "label": "Test Brier score",
                        "value": f"{test.get('brier_score', 0):.4f}",
                        "sub": f"validation {val.get('brier_score', 0):.4f}",
                    },
                ]
            )
            + ")",
            "table = DataTable("
            + _str_list(["Model", "Train ROC", "Train PR", "Val ROC", "Val PR", "Val Brier"])
            + ", "
            + _rows(rows)
            + ", "
            + _s("Candidate comparison (test evaluated once for the selected model)")
            + ", "
            + _s(
                f"Rolling-origin backtest ({backtest.get('n_folds', 'n/a')} monthly folds): mean "
                f"ROC-AUC {_pct(backtest.get('mean_roc_auc'))}, mean PR-AUC {_pct(backtest.get('mean_pr_auc'))}."
            )
            + ")",
            "backtest_note = Callout("
            + _s("info")
            + ", "
            + _s("Why not Logistic Regression?")
            + ", "
            + _s(
                "Selection uses validation PR-AUC, where the regularized HistGradientBoosting "
                "leads. Logistic Regression still has higher validation ROC-AUC, and the tree "
                "model still shows a train/validation gap. Probabilities are ranking signals; no "
                "post-hoc calibration layer is shipped."
            )
            + ")",
            "caveat = Callout("
            + _s("caveat")
            + ", "
            + _s("Synthetic evaluation only")
            + ", "
            + _s(
                "All data is synthetic. Metrics describe recovering the simulator's structure, "
                "not real-world performance. Renewal timing dominates the signal by design."
            )
            + ")",
            "followups = FollowUps("
            + _str_list(
                [
                    "Compare cost-optimal and capacity thresholds",
                    "What does the drift monitoring show?",
                ]
            )
            + ")",
        ]
    )


def _demo_threshold(service: RiskService) -> str:
    threshold = service.threshold_analysis(
        cost_false_negative=2400.0, cost_false_positive=150.0, capacity_fraction=0.05
    )
    optimal = threshold["optimal"]
    capacity = threshold["capacity"]
    opt_test = optimal["test"]
    cap_test = capacity["test"]
    return "\n".join(
        [
            "root = Stack([heading, summary, kpis, table, caveat, followups])",
            "heading = Heading("
            + _s("Cost-optimal vs capacity thresholds")
            + ", "
            + _s(
                "Illustrative costs: $2,400 missed churner, $150 outreach contact, top 5% capacity reference"
            )
            + ")",
            "summary = TextBlock("
            + _s(
                f"The validation cost-optimal cutoff is {_pct(optimal['threshold'])} and flags "
                f"{_pct(optimal['validation']['predicted_positive_rate'])} of validation accounts. "
                f"The top-5% capacity cutoff is {_pct(capacity['threshold'])} and is much more precise "
                f"but contacts far fewer accounts."
            )
            + ")",
            "kpis = KpiRow("
            + _kpis(
                [
                    {
                        "label": "Cost-optimal threshold",
                        "value": _pct(optimal["threshold"]),
                        "sub": f"validation expected cost {_money(optimal.get('expected_cost'))}",
                        "tone": "rose",
                    },
                    {
                        "label": "Test @ cost-optimal",
                        "value": f"{_pct(opt_test['precision'])} / {_pct(opt_test['recall'])}",
                        "sub": "precision / recall",
                    },
                    {
                        "label": "Capacity threshold",
                        "value": _pct(capacity["threshold"]),
                        "sub": "top 5% of validation scores",
                        "tone": "teal",
                    },
                    {
                        "label": "Test @ capacity",
                        "value": f"{_pct(cap_test['precision'])} / {_pct(cap_test['recall'])}",
                        "sub": "precision / recall",
                    },
                ]
            )
            + ")",
            "table = DataTable("
            + _str_list(
                ["Cutoff policy", "Threshold", "Test precision", "Test recall", "Test contact rate"]
            )
            + ", "
            + _rows(
                [
                    [
                        "Cost-optimal",
                        _pct(optimal["threshold"]),
                        _pct(opt_test["precision"]),
                        _pct(opt_test["recall"]),
                        _pct(opt_test["predicted_positive_rate"]),
                    ],
                    [
                        "Capacity (top 5%)",
                        _pct(capacity["threshold"]),
                        _pct(cap_test["precision"]),
                        _pct(cap_test["recall"]),
                        _pct(cap_test["predicted_positive_rate"]),
                    ],
                ]
            )
            + ", "
            + _s("Test metrics at validation-selected cutoffs")
            + ", "
            + _s("Costs are illustrative assumptions, not real finance inputs.")
            + ")",
            "caveat = Callout("
            + _s("warning")
            + ", "
            + _s("Illustrative business costs")
            + ", "
            + _s(
                "Thresholds are chosen on validation data only; the test split was not used to "
                "tune them. Lowering the threshold raises recall and contact volume; raising it "
                "improves precision."
            )
            + ")",
            "followups = FollowUps("
            + _str_list(
                [
                    "Summarize model performance and its main limitations",
                    "Which segments carry the most high-risk MRR?",
                ]
            )
            + ")",
        ]
    )


def _demo_cohorts(service: RiskService) -> str:
    cohorts = service.cohort_analysis(max_months=12)
    rows = cohorts["cohorts"]
    observed_rows = [row for row in rows if row.get("observed_churn_rate") is not None]
    total_accounts = sum(row["accounts"] for row in rows)
    total_pos = sum(row["observed_positive"] for row in rows)
    total_obs = sum(row["observed_positive"] + row["observed_negative"] for row in rows)
    overall = total_pos / total_obs if total_obs else None
    peak = max(
        (
            (row["cohort"], cell["month_index"], cell["churn_rate"], cell["observed_rows"])
            for row in rows
            for cell in row["cells"]
            if cell.get("churn_rate") is not None
        ),
        key=lambda item: item[2],
        default=None,
    )
    return "\n".join(
        [
            "root = Stack([heading, summary, kpis, table, caveat, followups])",
            "heading = Heading("
            + _s("Observed 60-day churn by cohort age")
            + ", "
            + _s(
                "Quarterly cohorts by first observed snapshot; censored and partially observed months excluded"
            )
            + ")",
            "summary = TextBlock("
            + _s(
                f"Across {len(rows)} first-observed quarterly cohorts ({total_accounts:,} accounts), "
                f"observed 60-day churn is {_pct(overall)}. Later cohort months show the highest observed "
                f"rates, and newer cohorts have fewer observable months left."
            )
            + ")",
            "kpis = KpiRow("
            + _kpis(
                [
                    {
                        "label": "Cohorts tracked",
                        "value": str(len(rows)),
                        "sub": f"{rows[0]['cohort']} to {rows[-1]['cohort']}",
                        "tone": "teal",
                    },
                    {
                        "label": "Accounts in cohorts",
                        "value": f"{total_accounts:,}",
                        "sub": "first observed snapshot per account",
                    },
                    {
                        "label": "Observed 60-day churn",
                        "value": _pct(overall),
                        "sub": f"{total_pos:,} churners across {total_obs:,} labeled snapshots",
                        "tone": "rose",
                    },
                    {
                        "label": "Peak observed cell",
                        "value": _pct(peak[2]) if peak else "n/a",
                        "sub": f"{peak[0]} · M{peak[1]} · {peak[3]:,} snapshots" if peak else None,
                        "tone": "amber",
                    },
                ]
            )
            + ")",
            "table = DataTable("
            + _str_list(["Cohort", "Accounts", "Observed churn", "Monthly path (M: rate)"])
            + ", "
            + _rows(
                [
                    [
                        row["cohort"],
                        f"{row['accounts']:,}",
                        _pct(row.get("observed_churn_rate")),
                        " · ".join(
                            f"M{cell['month_index']}: {_pct(cell['churn_rate'])}"
                            for cell in row["cells"]
                            if cell.get("churn_rate") is not None
                        )
                        or "—",
                    ]
                    for row in observed_rows
                ]
            )
            + ", "
            + _s("Observed churn by first-observed cohort")
            + ", "
            + _s(
                "Cells with fewer than 25 observed accounts and partially observed months are "
                "excluded to avoid noisy 0%/100% rates."
            )
            + ")",
            "caveat = Callout("
            + _s("caveat")
            + ", "
            + _s("How to read cohorts")
            + ", "
            + _s(
                "Cohorts approximate panel entry by the quarter of each account's first observed "
                "snapshot, not its contractual signing date. Censored or not-yet-observed cells "
                "are blank, never zero."
            )
            + ")",
            "followups = FollowUps("
            + _str_list(
                [
                    "Which segments carry the most high-risk MRR?",
                    "Show the top rising-risk accounts",
                ]
            )
            + ")",
        ]
    )


def _demo_account(service: RiskService, account_id: int) -> str:
    account = service.get_account(account_id)
    if account is None:
        return "\n".join(
            [
                "root = Stack([heading, missing, followups])",
                "heading = Heading(" + _s(f"Account #{account_id} was not found") + ")",
                "missing = TextBlock("
                + _s(
                    f"No account with ID {account_id} exists in the synthetic {service.snapshot_date} "
                    "snapshot. Try an account from the Accounts explorer or the risk movers list."
                )
                + ")",
                "followups = FollowUps("
                + _str_list(
                    [
                        "Show the top rising-risk accounts",
                        "Which segments carry the most high-risk MRR?",
                    ]
                )
                + ")",
            ]
        )
    explanation = service.explain_account(account_id, top_n=5) or {}
    reasons = explanation.get("top_reasons", [])
    sentences = explanation.get("summary_sentences", [])
    playbook = explanation.get("playbook_suggestions", [])
    lines = [
        "root = Stack([heading, summary, kpis, drivers, playbook, caveat, followups])",
        "heading = Heading("
        + _s(f"Account #{account_id}: {_label(account['risk_band'])} risk")
        + ", "
        + _s(
            f"{_label(account['plan_code'])} plan · {_label(account['billing_cycle'])} billing · "
            f"{_label(account['company_size'])} · {_label(account['industry'])}"
        )
        + ")",
        "summary = TextBlock(" + _s(" ".join(sentences[:2])) + ")",
        "kpis = KpiRow("
        + _kpis(
            [
                {
                    "label": "Churn probability (60d)",
                    "value": _pct(account["churn_probability"]),
                    "sub": f"threshold {_pct(explanation.get('decision_threshold'))}",
                    "tone": "rose" if account["risk_band"] == "high" else "amber",
                },
                {
                    "label": "Current MRR",
                    "value": _money(account["mrr"]),
                    "sub": f"{_label(account['billing_cycle'])} billing",
                },
                {
                    "label": "Next renewal",
                    "value": str(account.get("renewal_date") or "n/a"),
                    "sub": f"in {int(account.get('days_to_renewal') or 0)} days",
                },
                {
                    "label": "Risk change vs prior snapshot",
                    "value": _pts(account.get("risk_delta_30d")),
                    "sub": "probability points",
                },
            ]
        )
        + ")",
        "drivers = DataTable("
        + _str_list(
            [
                "Top model driver",
                "Account value",
                "Training baseline",
                "If baseline",
                "Contribution",
            ]
        )
        + ", "
        + _rows(
            [
                [
                    _label(reason.get("feature")),
                    str(reason.get("value")),
                    str(reason.get("baseline_value")),
                    _pct(reason.get("probability_if_baseline")),
                    _pts(reason.get("contribution")),
                ]
                for reason in reasons[:5]
            ]
        )
        + ", "
        + _s("Baseline-replacement contributions (probability points)")
        + ", "
        + _s("Contributions describe model associations, not causal effects.")
        + ")",
    ]
    if playbook:
        first = playbook[0]
        lines.append(
            "playbook = Callout("
            + _s("info")
            + ", "
            + _s(f"Suggested playbook: {first.get('title')}")
            + ", "
            + _s(str(first.get("suggested_action") or ""))
            + ")"
        )
    else:
        lines.append(
            "playbook = TextBlock("
            + _s("No playbook suggestions were returned for this account.")
            + ")"
        )
    lines.extend(
        [
            "caveat = Callout("
            + _s("caveat")
            + ", "
            + _s("Not causal")
            + ", "
            + _s(
                "Changing a feature does not guarantee a change in churn risk. Playbooks are "
                "heuristic suggestions on synthetic data."
            )
            + ")",
            "followups = FollowUps("
            + _str_list(
                [
                    "Show the top rising-risk accounts",
                    "Which segments carry the most high-risk MRR?",
                ]
            )
            + ")",
        ]
    )
    return "\n".join(lines)


def demo_answer(service: RiskService, question: str) -> str:
    """Build a deterministic, data-grounded OpenUI Lang answer (no model call)."""
    lowered = question.lower()
    account_ids = _extract_account_ids(question)
    if account_ids:
        return _demo_account(service, account_ids[0])
    if any(word in lowered for word in ("cohort", "retention", "vintage")):
        return _demo_cohorts(service)
    if any(
        word in lowered
        for word in (
            "model",
            "performance",
            "limitation",
            "backtest",
            "auc",
            "calibrat",
            "metric",
            "shap",
            "explainab",
        )
    ):
        return _demo_model(service)
    if any(word in lowered for word in ("threshold", "cost", "capacity", "cutoff")):
        return _demo_threshold(service)
    if any(word in lowered for word in ("drift", "psi", "monitor")):
        return _demo_model(service)
    if any(
        word in lowered
        for word in (
            "mover",
            "increase",
            "increasing",
            "rising",
            "falling",
            "decrease",
            "risk change",
        )
    ):
        falling = "falling" in lowered or "decrease" in lowered
        return _demo_movers(service, falling=falling)
    if any(
        word in lowered
        for word in (
            "segment",
            "plan",
            "size",
            "billing",
            "industry",
            "exposure",
            "high-risk mrr",
            "high risk mrr",
        )
    ):
        return _demo_segments(service)
    return _demo_overview(service)


# ---------------------------------------------------------------------------
# Live LLM call (OpenUI Gateway / OpenAI-compatible Chat Completions)
# ---------------------------------------------------------------------------


def _validate_question(question: str) -> str:
    cleaned_question = " ".join(question.split()).strip()
    if len(cleaned_question) < 2:
        raise AssistantError("Please enter a question.", status_code=422)
    if len(cleaned_question) > 600:
        raise AssistantError("Please keep questions under 600 characters.", status_code=422)
    return cleaned_question


def _normalize_history(history: list[dict[str, Any]] | None) -> list[dict[str, str]]:
    """Keep recent prior turns; assistant turns are sent back as their OpenUI Lang program."""
    cleaned: list[dict[str, str]] = []
    for item in (history or [])[-6:]:
        if not isinstance(item, dict):
            continue
        role = str(item.get("role", "")).strip().lower()
        content = str(item.get("content", "")).strip()
        if role in {"user", "assistant"} and content:
            cleaned.append({"role": role, "content": content[:12000]})
    return cleaned


def _system_prompt() -> str:
    """Full OpenUI prompt for direct (non-Gateway) OpenAI-compatible providers."""
    if not _PROMPT_PATH.exists():
        raise AssistantError(
            "Assistant prompt artifact is missing. Regenerate it with `npm run openui:prompt` "
            "in frontend/.",
            status_code=503,
        )
    return _PROMPT_PATH.read_text(encoding="utf-8") + "\n\n" + APP_INSTRUCTIONS


def cloud_system_prompt() -> str:
    """OpenUI Gateway (cloud: true) system prompt: config block + trusted app instructions.

    Mirrors ``generateSystemPrompt({ cloud: true, library, promptOptions, instructions })`` from
    ``@openuidev/lang-core``: Gateway reads the config block and validates/corrects streamed
    OpenUI Lang against the same component library the browser renders.
    """
    if not _SPEC_PATH.exists() or not _PROMPT_OPTIONS_PATH.exists():
        raise AssistantError(
            "OpenUI library spec is missing. Regenerate it with `npm run openui:prompt` in "
            "frontend/.",
            status_code=503,
        )
    spec = json.loads(_SPEC_PATH.read_text(encoding="utf-8"))
    options = json.loads(_PROMPT_OPTIONS_PATH.read_text(encoding="utf-8"))
    chat_library = {
        key: spec[key]
        for key in ("schema", "root", "componentGroups", "id")
        if spec.get(key) is not None
    }
    prompt_options = {
        key: options[key]
        for key in ("examples", "preamble", "additionalRules")
        if options.get(key) is not None
    }
    config: dict[str, Any] = {"chatLibrary": chat_library}
    if prompt_options:
        config["systemPromptOptions"] = prompt_options
    return (
        "]]>openui:config\n" + json.dumps(config, separators=(",", ":")) + "\n" + APP_INSTRUCTIONS
    )


def _build_messages(
    config: LLMConfig,
    question: str,
    context: dict[str, Any],
    history: list[dict[str, Any]] | None,
) -> list[dict[str, str]]:
    system_prompt = cloud_system_prompt() if config.is_gateway else _system_prompt()
    user_content = (
        f"Averta question: {question}\n\n"
        "Averta analytics context (single source of truth; synthetic data; JSON):\n"
        f"{json.dumps(context, separators=(',', ':'), default=str)}\n\n"
        "Write only the OpenUI Lang program for the answer. Use only values from this context; "
        "never copy the illustrative numbers from the prompt examples."
    )
    return [
        {"role": "system", "content": system_prompt},
        *_normalize_history(history),
        {"role": "user", "content": user_content},
    ]


def _gateway_error(response: httpx.Response, body: bytes) -> AssistantError:
    """Turn a Gateway/OpenAI error into a user-facing message (keeping provider text verbatim)."""
    payload: Any = {}
    try:
        payload = json.loads(body.decode("utf-8", errors="replace"))
    except ValueError:
        payload = {}
    error: Any = payload.get("error", payload) if isinstance(payload, dict) else payload
    if isinstance(error, dict):
        message = str(error.get("message") or "").strip()
        error_type = str(error.get("type") or "").strip()
    else:
        message, error_type = str(error or "").strip(), ""
    if not message:
        message = f"The language model provider returned HTTP {response.status_code}."
    advice = ""
    if error_type == "limit_exceeded":
        advice = " Limits and reset times: https://console.thesys.dev/limits"
    elif error_type == "promotion_blocked":
        advice = (
            " The free-model allowance ran out. Wait for the reset, switch to a paid model, or add "
            "your own provider key at https://console.thesys.dev/byok/add?from=agent."
        )
    elif error_type in {"insufficient_balance", "org_blocked"}:
        advice = (
            " Add credits at https://console.thesys.dev/credits/add?from=agent or bring your own "
            "provider key at https://console.thesys.dev/byok/add?from=agent."
        )
    elif error_type in {"org_inactive", "enrollment_incomplete"}:
        advice = " Check billing at https://console.thesys.dev/credits"
    elif error_type in {"invalid_api_key", "authentication_error", "permission_error"} or (
        response.status_code in {401, 403}
    ):
        advice = (
            " Create a new key at https://console.thesys.dev/keys/create?from=agent (or run "
            "`npx @openuidev/cli@latest generate-api-key`)."
        )
    elif response.status_code >= 500 or error_type in {"internal_server_error", "api_error"}:
        advice = " This is a provider-side error; retry once."
    status_code = 429 if response.status_code == 429 else 502
    return AssistantError(message + advice, status_code=status_code)


def _clean_openui_response(text: str) -> str:
    """Extract a clean OpenUI Lang program from raw non-streaming model output."""
    if not text or not text.strip():
        raise AssistantError(
            "The language model returned an empty answer. Please try again.", status_code=502
        )
    fenced = re.search(r"```[a-zA-Z0-9_-]*\s*\n(.*?)```", text, flags=re.DOTALL)
    cleaned = fenced.group(1) if fenced else text
    cleaned = cleaned.replace("```", "").strip()
    statements: list[str] = []
    for raw_line in cleaned.splitlines():
        line = raw_line.rstrip()
        if not line.strip():
            continue
        if re.match(r"^\s*(?:root|[A-Za-z_$][\w$]*)\s*=", line):
            statements.append(line.strip())
    if not statements:
        raise AssistantError(
            "The model did not return a renderable OpenUI program. Try rephrasing the question.",
            status_code=502,
        )
    program = "\n".join(statements[:80])
    if not re.search(r"^root\s*=", program, flags=re.MULTILINE):
        raise AssistantError(
            "The model's answer was missing its root component. Try rephrasing the question.",
            status_code=502,
        )
    return program


def _call_llm(
    config: LLMConfig,
    question: str,
    context: dict[str, Any],
    history: list[dict[str, Any]] | None = None,
) -> str:
    """Non-streaming Chat Completions call (used by tests and JSON clients)."""
    messages = _build_messages(config, question, context, history)
    payload = {
        "model": config.model,
        "messages": messages,
        "temperature": 0.2,
        # The free model is a reasoning model; low effort keeps latency/quality reasonable and
        # 4096 max_tokens leaves room for reasoning plus the OpenUI Lang program.
        "reasoning_effort": "low",
        "max_tokens": 4096,
        "stream": False,
    }
    try:
        with httpx.Client(timeout=httpx.Timeout(75.0, connect=10.0)) as client:
            response = client.post(
                f"{config.base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {config.api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
    except httpx.HTTPError as exc:
        raise AssistantError(
            "Could not reach the language model provider. Please try again in a moment.",
            status_code=502,
        ) from exc
    if response.status_code >= 400:
        raise _gateway_error(response, response.content)
    try:
        data = response.json()
        content = data["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise AssistantError(
            "The language model returned an unexpected response format.", status_code=502
        ) from exc
    if isinstance(content, list):
        content = "".join(
            str(part.get("text", "")) if isinstance(part, dict) else str(part) for part in content
        )
    return _clean_openui_response(str(content))


def _demo_meta(config: LLMConfig) -> dict[str, Any]:
    return {
        "demo": True,
        "configured": bool(config.api_key),
        "provider": "demo-template" if not config.api_key else config.provider,
        "model": "demo-template",
        "disclaimer": DEMO_DISCLAIMER,
    }


def _live_meta(config: LLMConfig) -> dict[str, Any]:
    return {
        "demo": False,
        "configured": True,
        "provider": config.provider,
        "model": config.model or "",
        "disclaimer": ASSISTANT_DISCLAIMER,
    }


def _sse(payload: dict[str, Any]) -> str:
    return "data: " + json.dumps(payload, separators=(",", ":"), ensure_ascii=False) + "\n\n"


class DemoStreamSession:
    """Streams a deterministic demo-template answer as a single SSE delta + done event."""

    def __init__(self, *, answer: str, meta: dict[str, Any]) -> None:
        self._answer = answer
        self._meta = meta

    async def events(self) -> AsyncIterator[str]:
        yield _sse({"type": "delta", "text": self._answer})
        yield _sse({"type": "done", **self._meta})


class LiveStreamSession:
    """Relays OpenUI Gateway Chat Completions SSE deltas as simple Averta SSE events."""

    def __init__(
        self,
        *,
        client: httpx.AsyncClient,
        response: httpx.Response,
        meta: dict[str, Any],
    ) -> None:
        self._client = client
        self._response = response
        self._meta = meta

    async def events(self) -> AsyncIterator[str]:
        full_text = ""
        try:
            async for line in self._response.aiter_lines():
                stripped = line.strip()
                if not stripped.startswith("data:"):
                    continue
                payload = stripped[5:].strip()
                if payload == "[DONE]":
                    break
                try:
                    chunk = json.loads(payload)
                except ValueError:
                    continue
                if not isinstance(chunk, dict):
                    continue
                error = chunk.get("error")
                if error:
                    message = (
                        str(error.get("message") or "") if isinstance(error, dict) else str(error)
                    )
                    yield _sse({"type": "error", "message": message or "The model stream failed."})
                    return
                choices = chunk.get("choices") or []
                if not choices:
                    continue
                delta = (choices[0].get("delta") or {}).get("content")
                if delta:
                    full_text += delta
                    yield _sse({"type": "delta", "text": delta})
            if not full_text.strip():
                yield _sse(
                    {
                        "type": "error",
                        "message": "The language model returned an empty answer. Please try again.",
                    }
                )
                return
            if not re.search(r"^root\s*=", full_text, flags=re.MULTILINE):
                yield _sse(
                    {
                        "type": "error",
                        "message": "The model's answer was missing its root component. Please try again.",
                    }
                )
                return
            yield _sse({"type": "done", **self._meta})
        except httpx.HTTPError:
            yield _sse(
                {
                    "type": "error",
                    "message": "The language model stream was interrupted. Please try again.",
                }
            )
        finally:
            await self._response.aclose()
            await self._client.aclose()


# ---------------------------------------------------------------------------
# Public entry points
# ---------------------------------------------------------------------------


def ask(
    service: RiskService,
    *,
    question: str,
    demo: bool = False,
    client_key: str = "anonymous",
    history: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Answer a question with non-streaming JSON (live Gateway/model or demo templates)."""
    cleaned_question = _validate_question(question)
    config = resolve_llm_config()
    _RATE_LIMITER.check(client_key)

    if demo or not config.api_key:
        if not demo and not config.api_key:
            raise AssistantError(
                "Ask Averta is not configured on this deployment yet. Set THESYS_API_KEY on the "
                "API server (or request a demo answer).",
                status_code=503,
            )
        return {"answer": demo_answer(service, cleaned_question), **_demo_meta(config)}

    context = build_context(service, cleaned_question)
    answer = _call_llm(config, cleaned_question, context, history)
    return {"answer": answer, **_live_meta(config)}


async def open_stream(
    service: RiskService,
    *,
    question: str,
    demo: bool = False,
    client_key: str = "anonymous",
    history: list[dict[str, Any]] | None = None,
) -> DemoStreamSession | LiveStreamSession:
    """Validate a streaming request and open the upstream model stream before sending headers."""
    cleaned_question = _validate_question(question)
    config = resolve_llm_config()
    _RATE_LIMITER.check(client_key)

    if demo or not config.api_key:
        if not demo and not config.api_key:
            raise AssistantError(
                "Ask Averta is not configured on this deployment yet. Set THESYS_API_KEY on the "
                "API server (or request a demo answer).",
                status_code=503,
            )
        return DemoStreamSession(
            answer=demo_answer(service, cleaned_question), meta=_demo_meta(config)
        )

    context = build_context(service, cleaned_question)
    messages = _build_messages(config, cleaned_question, context, history)
    client = httpx.AsyncClient(timeout=httpx.Timeout(90.0, connect=15.0))
    request = client.build_request(
        "POST",
        f"{config.base_url}/chat/completions",
        headers={
            "Authorization": f"Bearer {config.api_key}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
        },
        json={
            "model": config.model,
            "messages": messages,
            "temperature": 0.2,
            "reasoning_effort": "low",
            "max_tokens": 4096,
            "stream": True,
        },
    )
    try:
        response = await client.send(request, stream=True)
    except httpx.HTTPError as exc:
        await client.aclose()
        raise AssistantError(
            "Could not reach the language model provider. Please try again in a moment.",
            status_code=502,
        ) from exc
    if response.status_code >= 400:
        body = await response.aread()
        await response.aclose()
        await client.aclose()
        raise _gateway_error(response, body)
    return LiveStreamSession(client=client, response=response, meta=_live_meta(config))

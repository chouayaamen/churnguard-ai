"""Streamlit dashboard for ChurnGuard AI.

Run the FastAPI service first, then start the dashboard:
    uv run uvicorn churnguard.api.main:app --port 8000
    uv run streamlit run src/churnguard/dashboard/app.py
"""

from __future__ import annotations

import os
from typing import Any

import httpx
import pandas as pd
import streamlit as st

DEFAULT_API_URL = "http://127.0.0.1:8000"


def api_url() -> str:
    return os.environ.get("CHURN_GUARD_API_URL", DEFAULT_API_URL).rstrip("/")


def fetch_json(path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    """Fetch JSON from the ChurnGuard API or raise a readable RuntimeError."""
    try:
        response = httpx.get(f"{api_url()}{path}", params=params, timeout=10.0)
        response.raise_for_status()
        payload: dict[str, Any] = response.json()
        return payload
    except httpx.HTTPStatusError as exc:
        raise RuntimeError(
            f"API returned HTTP {exc.response.status_code} for {path}: {exc.response.text[:200]}"
        ) from exc
    except httpx.HTTPError as exc:
        raise RuntimeError(
            f"Cannot reach the ChurnGuard API at {api_url()}. Start it with "
            "`uv run uvicorn churnguard.api.main:app --port 8000`. Details: " + str(exc)
        ) from exc


def format_currency(value: float | int) -> str:
    return f"${float(value):,.0f}"


def risk_badge(band: str) -> str:
    return {"high": "HIGH", "medium": "MEDIUM", "low": "LOW"}.get(band, band.upper())


def risk_table(accounts: list[dict[str, Any]]) -> pd.DataFrame:
    if not accounts:
        return pd.DataFrame()
    frame = pd.DataFrame(accounts)
    columns = [
        "risk_rank",
        "account_id",
        "churn_probability",
        "risk_band",
        "plan_code",
        "billing_cycle",
        "company_size",
        "mrr",
        "tenure_days",
        "days_to_renewal",
        "industry",
    ]
    present = [column for column in columns if column in frame.columns]
    return frame[present]


def band_summary_frame(summary: dict[str, Any]) -> pd.DataFrame:
    rows = []
    for band in ("high", "medium", "low"):
        values = summary["risk_bands"][band]
        rows.append(
            {
                "band": risk_badge(band),
                "accounts": values["accounts"],
                "share_of_accounts": f"{values['share_of_accounts']:.1%}",
                "mrr": values["mrr"],
                "share_of_mrr": f"{values['share_of_mrr']:.1%}",
                "mean_probability": values["mean_probability"],
            }
        )
    return pd.DataFrame(rows)


def main() -> None:
    st.set_page_config(page_title="ChurnGuard AI — InsightFlow", page_icon="🛡️", layout="wide")
    st.title("ChurnGuard AI — Retention Intelligence")
    st.caption(
        "Decision support for the fictional B2B SaaS company InsightFlow. "
        "All accounts and behaviors are **synthetic**; risk scores are not causal claims."
    )

    try:
        health = fetch_json("/health")
        summary = fetch_json("/analytics/summary")
        model_info = fetch_json("/model/info")
    except RuntimeError as exc:
        st.error(str(exc))
        st.stop()
        return

    with st.sidebar:
        st.header("Model & data")
        st.write(f"API: `{api_url()}`")
        st.write(f"Model: `{health['model_name']}`")
        st.write(f"Snapshot: `{health['snapshot_date']}`")
        st.write(f"Accounts scored: `{health['scored_accounts']:,}`")
        threshold = float(model_info["decision_threshold"])
        st.write(f"Decision threshold: `{threshold:.3f}`")
        st.caption(
            "Threshold selected on validation data using illustrative outreach costs; "
            "see docs/PHASE7_MODELING_REPORT.md."
        )
        if st.button("Refresh data", use_container_width=True):
            st.rerun()

    kpi1, kpi2, kpi3, kpi4 = st.columns(4)
    high = summary["risk_bands"]["high"]
    kpi1.metric("Total active accounts", f"{summary['total_accounts']:,}")
    kpi2.metric("Total MRR", format_currency(summary["total_mrr"]))
    kpi3.metric("High-risk accounts", f"{high['accounts']:,}", f"{high['share_of_accounts']:.1%}")
    kpi4.metric("High-risk MRR exposure", format_currency(high["mrr"]))

    st.subheader("Risk distribution")
    col_a, col_b = st.columns([1, 1])
    with col_a:
        st.dataframe(band_summary_frame(summary), hide_index=True, use_container_width=True)
    with col_b:
        st.bar_chart(
            pd.DataFrame(
                {
                    "band": ["high", "medium", "low"],
                    "mrr": [summary["risk_bands"][b]["mrr"] for b in ("high", "medium", "low")],
                }
            ).set_index("band")
        )

    st.subheader("Account risk ranking")
    with st.expander("Filters", expanded=True):
        f1, f2, f3, f4 = st.columns(4)
        plan_options = ["All"] + sorted(summary["by_plan"])
        size_options = ["All"] + sorted(summary["by_company_size"])
        band_options = ["All", "high", "medium", "low"]
        selected_plan = f1.selectbox("Plan", plan_options)
        selected_size = f2.selectbox("Company size", size_options)
        selected_band = f3.selectbox("Risk band", band_options)
        limit = f4.slider("Rows", min_value=10, max_value=100, value=25, step=5)
    params: dict[str, Any] = {"limit": limit}
    if selected_plan != "All":
        params["plan"] = selected_plan
    if selected_size != "All":
        params["company_size"] = selected_size
    if selected_band != "All":
        params["risk_band"] = selected_band
    accounts_payload = fetch_json("/accounts", params=params)
    accounts = accounts_payload["items"]
    table = risk_table(accounts)
    if table.empty:
        st.info("No accounts match the current filters.")
    else:
        st.dataframe(table, hide_index=True, use_container_width=True)

    st.subheader("Account detail and explanation")
    if accounts:
        labels = {
            f"#{account['account_id']} — {account['plan_code']} — "
            f"{account['churn_probability']:.1%} risk ({account['risk_band']})": account[
                "account_id"
            ]
            for account in accounts
        }
        chosen_label = st.selectbox("Choose an account", list(labels))
        account_id = labels[chosen_label]
        account = fetch_json(f"/accounts/{account_id}")
        explanation = fetch_json(f"/accounts/{account_id}/explanation", params={"top_n": 6})
        d1, d2, d3 = st.columns(3)
        d1.metric("Churn probability", f"{account['churn_probability']:.1%}")
        d2.metric("Risk band", risk_badge(account["risk_band"]))
        d3.metric("MRR", format_currency(account["mrr"]))
        st.write(
            f"Plan `{account['plan_code']}` ({account['billing_cycle']}) · "
            f"size `{account['company_size']}` · industry `{account['industry']}` · "
            f"tenure {account['tenure_days']} days · renewal in {account['days_to_renewal']} days"
        )
        reasons = pd.DataFrame(explanation["top_reasons"])
        if not reasons.empty:
            reasons = reasons.rename(
                columns={
                    "feature": "Feature",
                    "value": "Account value",
                    "baseline_value": "Baseline",
                    "probability_if_baseline": "Probability if baseline",
                    "contribution": "Contribution (probability points)",
                }
            )
            st.dataframe(reasons, hide_index=True, use_container_width=True)
        st.caption(explanation["disclaimer"])

    st.subheader("Retention scenario (illustrative simulation)")
    with st.expander("Scenario controls", expanded=False):
        s1, s2, s3 = st.columns(3)
        band = s1.selectbox("Target band", ["high", "medium", "low"], key="scenario_band")
        coverage = s2.slider("Contact coverage within band", 0.0, 1.0, 1.0, 0.05)
        success_rate = s3.slider("Assumed success rate", 0.0, 1.0, 0.20, 0.05)
    scenario = fetch_json(
        "/analytics/retention-scenario",
        params={
            "risk_band": band,
            "contact_coverage_fraction": coverage,
            "hypothetical_success_rate": success_rate,
        },
    )
    s_a, s_b, s_c = st.columns(3)
    s_a.metric("Accounts contacted", f"{scenario['contacted_accounts']:,}")
    s_b.metric("Contacted MRR", format_currency(scenario["contacted_mrr"]))
    s_c.metric(
        "Simulated monthly MRR preserved",
        format_currency(scenario["simulated_monthly_mrr_preserved"]),
    )
    st.warning(scenario["disclaimer"])

    st.subheader("Breakdowns")
    left, right = st.columns(2)
    with left:
        st.caption("By plan")
        st.dataframe(
            pd.DataFrame.from_dict(summary["by_plan"], orient="index").rename_axis("plan"),
            use_container_width=True,
        )
    with right:
        st.caption("By company size")
        st.dataframe(
            pd.DataFrame.from_dict(summary["by_company_size"], orient="index").rename_axis(
                "company_size"
            ),
            use_container_width=True,
        )

    st.caption(
        "Synthetic portfolio project. Exposure and scenario figures are illustrative "
        "decision-support outputs, not causal retention estimates or guaranteed savings."
    )


if __name__ == "__main__":
    main()

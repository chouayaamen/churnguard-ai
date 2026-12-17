# LinkedIn / Portfolio Summary — ChurnGuard AI

## One-line pitch

**ChurnGuard AI** is an end-to-end, reproducible B2B SaaS churn intelligence system (all synthetic data) covering synthetic data generation, PostgreSQL analytics, temporal ML evaluation, SHAP explainability, FastAPI serving, and a Streamlit retention dashboard.

## Short post draft

> I built **ChurnGuard AI**, a portfolio project for a fictional B2B SaaS company (InsightFlow) that predicts which business accounts are likely to churn in the next 60 days — and explains why.
>
> What is inside:
> - **Synthetic data that behaves like a business:** 15,000 accounts, 24 months, 27.9M activity events, dynamic latent behavior profiles, renewal-boundary churn hazard, invoices/payment retries/dunning, support tickets, and reactivations — clearly labelled as 100% synthetic.
> - **PostgreSQL data platform:** normalized operational schema (subscriptions, effective-dated prices, payment attempts), Alembic migrations, derived monthly snapshots, and leakage-safe 60-day labels with correct right censoring.
> - **Temporal ML:** chronological train/validation/test splits with a 61-day embargo; Dummy, Logistic Regression, and HistGradientBoosting compared on validation PR-AUC. Selected model test ROC-AUC **0.75**, PR-AUC **0.136** vs 3.84% base churn; 3.7× lift in the top 5% highest-risk accounts.
> - **Explainability:** SHAP + permutation importance + model-agnostic local contributions show renewal proximity, recent activity, payment history, and tenure as the main drivers. All framed as associations, not causal effects.
> - **Serving:** FastAPI risk-ranking/explanation/analytics endpoints + a Streamlit dashboard with filters, account drill-downs, and a clearly labelled hypothetical retention scenario.
> - **Engineering:** 164 automated tests (including PostgreSQL constraint/migration/loader/snapshot/label tests, leakage and censoring checks, API tests), Docker Compose, GitHub Actions CI, Ruff + mypy clean.
>
> What I learned / care about: defining churn precisely (cancellation request ≠ effective churn), preventing temporal leakage, handling censored labels instead of calling them negatives, and making model behavior understandable without overclaiming causality.
>
> Code: https://github.com/chouayaamen/churnguard-ai
>
> #DataScience #MachineLearning #MLOps #PostgreSQL #FastAPI #Streamlit #ChurnPrediction #PortfolioProject

## Interview talking points

1. **Design decisions before code:** wrote a 12-decision design record (churn definition, reactivation, snapshots, labels, censoring, pricing, payments, provenance) and built a relational schema from it.
2. **Data engineering depth:** 3-schema PostgreSQL design with exclusion constraints (no overlapping billing periods/prices), partial unique index (single successful payment per invoice), composite account/user foreign key, and transactional loaders.
3. **Honest ML:** no random row splits; 60-day embargo; test evaluated once; PR-AUC emphasized because churn is ~3.8%; thresholds chosen from illustrative business costs and a capacity reference; calibration checked.
4. **Explainability with boundaries:** SHAP grouped back to original features (including one-hot and missing indicators), occlusion cross-check in probability units, explicit non-causal disclaimers.
5. **Reproducibility and scale:** deterministic seeds; chunked generation and streaming content hashes; 30 × 500-account chunks loaded into PostgreSQL; documented timings and volume.
6. **Known limitations:** synthetic data, renewal-timing dominance, illustrative cost assumptions, MLflow not enabled, single-threaded load time.

## Suggested demo flow

1. Show the Streamlit dashboard: KPIs, risk bands, filtered high-risk table, one account's explanation, and the labelled simulated scenario.
2. Open FastAPI `/docs` to show typed endpoints and try `/accounts?risk_band=high`.
3. Show `docs/DATABASE_DESIGN.md` / Mermaid ERD and one integration test for temporal boundaries.
4. Walk through the model card metrics and explain why Logistic Regression had higher ROC-AUC but HistGradientBoosting was selected on validation PR-AUC.

# LinkedIn / Portfolio Summary — Averta

## One-line pitch

**Averta** is an end-to-end, reproducible B2B SaaS churn intelligence system (all synthetic data) covering synthetic data generation, PostgreSQL analytics, temporal ML evaluation, SHAP explainability, FastAPI serving, and a custom React retention intelligence dashboard.

## Short post draft

> I built **Averta**, a portfolio project for a fictional B2B SaaS company (InsightFlow) that predicts which business accounts are likely to churn in the next 60 days — and explains why.
>
> What is inside:
> - **Synthetic data that behaves like a business:** 15,000 accounts, 24 months, 27.9M activity events, dynamic latent behavior profiles, renewal-boundary churn hazard, invoices/payment retries/dunning, support tickets, and reactivations — clearly labelled as 100% synthetic.
> - **PostgreSQL data platform:** normalized operational schema (subscriptions, effective-dated prices, payment attempts), Alembic migrations, derived monthly snapshots, and leakage-safe 60-day labels with correct right censoring.
> - **Temporal ML with honest evaluation:** chronological train/validation/test splits with a 61-day embargo; Dummy, Logistic Regression, and regularized HistGradientBoosting compared on validation PR-AUC. Selected model test ROC-AUC **0.77**, PR-AUC **0.160** vs 3.84% base churn, **4.2×** lift in the top 5% highest-risk accounts, plus a 7-fold rolling-origin backtest (mean PR-AUC 0.198). I also show the train/validation gap, calibration limits, and why Logistic Regression still wins on ROC-AUC.
> - **Explainability:** SHAP + permutation importance + model-agnostic local contributions show renewal proximity, recent activity, payment history, and tenure as the main drivers. All framed as associations, not causal effects.
> - **Monitoring & retention analytics:** PSI feature/score drift monitoring, biggest 30-day risk movers, and a cohort churn heatmap with low-sample suppression and censoring handled explicitly.
> - **Product:** FastAPI serving + a custom **React + TypeScript + Vite + Tailwind + Recharts** app with a Revenue Command Center, Accounts / Account 360, Retention & Cohorts, interactive Scenario Lab, and a Model Lab (Threshold Lab, explainability, drift, limitations). A legacy Streamlit view remains optional.
> - **Engineering:** 171 automated tests (PostgreSQL constraints/migrations/loader, snapshot/label correctness, leakage and censoring checks, API, explainability, threshold lab), Docker Compose, GitHub Actions CI, Ruff + mypy clean.
>
> What I learned / care about: defining churn precisely (cancellation request vs effective churn), preventing temporal leakage, handling censored labels instead of calling them negatives, regularizing a model after seeing it overfit, and making behavior understandable without overclaiming causality.
>
> Live demo: https://averta-demo.onrender.com
>
> Code: https://github.com/chouayaamen/churnguard-ai
>
> #DataScience #MachineLearning #MLOps #PostgreSQL #FastAPI #React #ChurnPrediction #PortfolioProject

## Interview talking points

1. **Design decisions before code:** wrote a decision record (churn definition, reactivation, snapshots, labels, censoring, pricing, payments, provenance, model/calibration policy) and built a relational schema from it.
2. **Data engineering depth:** 3-schema PostgreSQL design with exclusion constraints (no overlapping billing periods/prices), partial unique index (single successful payment per invoice), composite account/user foreign key, and transactional loaders.
3. **Honest ML and iteration:** no random row splits; 60-day embargo; test evaluated once; after the first HistGradientBoosting overfit (train PR-AUC 0.649 vs validation 0.119), I regularized it and re-ran validation-only selection (validation PR-AUC 0.135 vs Logistic 0.122; test PR-AUC 0.160, ROC-AUC 0.765). I considered validation-fitted isotonic/Platt calibration, saw it degrade test ranking, and deliberately did not ship it — scores remain ranking signals.
4. **Beyond a single split:** rolling-origin walk-forward backtest across 7 monthly test folds with a 61-day embargo per fold (mean ROC-AUC 0.799, PR-AUC 0.198); I explain why fold averages exceed the static split (larger, more recent training windows).
5. **Operations & product thinking:** PSI drift monitoring on 24 monthly snapshots, biggest 30-day risk movers, cohort churn heatmap with minimum-sample suppression, clickable segment drill-downs, URL-filtered account explorer, lambda-labeled non-causal Scenario Lab.
6. **Explainability with boundaries:** SHAP grouped back to original features (including one-hot and missing indicators), occlusion cross-check in probability units, explicit non-causal disclaimers.
7. **Reproducibility and scale:** deterministic seeds; chunked generation and streaming content hashes; 30 × 500-account chunks loaded into PostgreSQL; documented timings and volume.
8. **Known limitations:** synthetic data, renewal-timing dominance, illustrative cost assumptions, modest HGB-vs-Logistic margin, imperfect low-risk calibration, offline drift diagnostic only, MLflow intentionally not enabled.

## Suggested demo flow

1. Open the **Revenue Command Center**: KPI strip, MRR-at-risk history, renewal calendar, biggest 30-day risk movers, and the labelled simulated Scenario Lab.
2. Click a segment row to jump into the filtered **Accounts** explorer; open an **Account 360** page to show the risk trend, drivers, plain-English summary, and heuristic playbook.
3. Open **Retention & Cohorts**: show the cohort churn heatmap, suppressed low-sample cells (`·`), and censored blanks (`–`).
4. Open **Model Lab**: Performance (candidate table, test metrics, calibration, monthly stability, rolling-origin backtest), Threshold Lab sliders, Explainability (SHAP + occlusion + segmentation), Monitoring & Drift (PSI + score trend), Data & Pipeline, and Limitations.
5. Open FastAPI `/docs` to show typed endpoints and try `/accounts?risk_band=high` or `/analytics/risk-movers`.
6. Walk through `docs/MODEL_CARD.md` and explain the overfitting iteration, calibration decision, and rolling-origin results.

## Screenshots for posts and carousels

`docs/screenshots/` contains 15 ready-to-post PNGs captured from the app (2880 px wide, light and dark): `01_revenue_command_center.png`, `01b_revenue_risk_movers.png`, `02_account_360.png`, `02b_account_360_drivers.png`, `03_retention_cohorts.png`, `04_model_lab_performance.png`, `04b_model_lab_backtest.png`, `05_model_lab_threshold_lab.png`, `06_model_lab_explainability.png`, `07_model_lab_drift_monitoring.png`, `08_revenue_command_center_dark.png`, `09_retention_cohorts_dark.png`, `10_ask_averta.png`, `11_ask_averta_dark.png`, `12_ask_averta_live.png`.

## Ask Averta (OpenUI generative UI)

`/assistant` is an AI analyst built with OpenUI and OpenUI Gateway: questions are paired with a grounded snapshot of the deterministic analytics; a free model streams OpenUI Lang back (validated/corrected by Gateway against our component library), and React builds the answer live as KPI tiles, tables, charts, account cards, and follow-up buttons. Prior turns go back as OpenUI Lang, and a Stop button aborts generation. It works without a model key using deterministic demo templates. Live demo: https://averta-demo.onrender.com/assistant. Screenshots: `docs/screenshots/10_ask_averta.png`, `11_ask_averta_dark.png`, `12_ask_averta_live.png`. Details: `docs/OPENUI.md`.

# Phase 9 — API and Dashboard Report

**Status:** Complete (2026-12-17). FastAPI serving API and Streamlit retention dashboard implemented and smoke-tested against the full-dataset artifacts.

> **Update — Frontend v2:** The primary interface is now a custom React + Vite + TypeScript + Tailwind + Recharts SPA in `frontend/` (Revenue Command Center, Accounts / Account 360, Model Lab), backed by extended FastAPI endpoints (portfolio history, renewals, segments, risk-value matrix, account history, model reports, threshold analysis). See `docs/FRONTEND.md` for the complete description. The Streamlit dashboard described below remains available as a legacy optional view; Docker Compose now runs `postgres`, `api`, and `frontend`.

## Serving data

- Command: `uv run churnguard-score --json` (0.33 s).
- Scores the latest available snapshot per account (`snapshot_date = 2024-12-31`) from `data/processed/dataset_all.parquet` using `models/model.joblib`, writing `data/processed/scored_accounts.parquet` plus `scored_accounts_meta.json` (git-ignored).
- Scored accounts: **12,138** active accounts at 2024-12-31.
- Risk band distribution at the validation-derived bands (low < 0.051796 <= medium < 0.056062 <= high):
  - High: 2,703 accounts (22.27%), MRR $562,437.17.
  - Medium: 425 accounts (3.50%), MRR $90,076.47.
  - Low: 9,010 accounts (74.23%), MRR $2,873,454.73.
  - Total MRR: $3,525,968.37.
- Top-ranked account in the smoke test: account 14131 (Starter, $49 MRR, probability 0.38722). Its top model-agnostic driver is days since last successful payment (+0.254 probability points); its 30-day risk delta is +0.295. These are model associations, not causal effects.
- **Update — improvement round (v2.1):** the serving/history artifacts were rescored with the regularized model (decision threshold 0.056062), and new endpoints were added: `GET /analytics/risk-movers`, `GET /analytics/cohorts`, `GET /model/drift`. The modeling report now includes a `rolling_origin_backtest` block. See `docs/FRONTEND.md` and `docs/MODEL_CARD.md` for details.

## FastAPI application (`src/churnguard/api/main.py`)

Run: `uv run uvicorn churnguard.api.main:app --port 8000` (interactive docs at `/docs`).

Endpoints:

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service status, model name, snapshot date, number of scored accounts. |
| GET | `/model/info` | Model metadata: threshold, risk bands, threshold/cost policy, features and baseline, dataset version/fingerprint, validation/test metrics, library versions. |
| GET | `/accounts` | Ranked/filterable account list: `risk_band`, `plan`, `company_size`, `min_probability`, `sort` (`probability_desc` / `probability_asc` / `mrr_desc`), `limit` (1..200), `offset`. |
| GET | `/accounts/{account_id}` | Account context, score, risk band, model feature values. 404 when unknown. |
| GET | `/accounts/{account_id}/explanation` | Local explanation: top `top_n` baseline-replacement contributions in probability points, decision threshold, risk bands, non-causal disclaimer. |
| GET | `/analytics/summary` | Portfolio totals, MRR, risk-band distribution (accounts, share, MRR, share of MRR, mean probability), breakdowns by plan, company size, billing cycle; exposure note. |
| GET | `/analytics/retention-scenario` | Hypothetical scenario: `risk_band`, `contact_coverage_fraction` (0..1), `hypothetical_success_rate` (0..1) → contacted accounts/MRR, simulated monthly and annualized MRR preserved, explicit non-causal disclaimer. |

Validation: FastAPI/Pydantic returns 422 for invalid query values (e.g., limit > 200, unknown risk band, probability outside 0..1). The service loads the model bundle and scored table at application startup; missing artifacts produce a clear startup error.

Smoke test with real artifacts via `TestClient(create_app())`:

- `GET /health` → `status=ok`, `model_name=hist_gradient_boosting`, `scored_accounts=12138`, `snapshot_date=2024-12-31`.
- `GET /analytics/summary` → totals above; high-risk share 19.34%; enterprise 3,332 accounts/$2.43M MRR, professional 4,944/$0.92M, starter 3,862/$0.18M.
- `GET /analytics/retention-scenario?risk_band=high&contact_coverage_fraction=1&hypothetical_success_rate=0.2` → 2,348 contacted accounts, $500,733.68 contacted MRR, **$100,146.74 simulated monthly MRR preserved**, $1,201,760.83 annualized — explicitly marked hypothetical and not a causal estimate.
- Uvicorn server started successfully on 127.0.0.1:8000 and served `/health`.

## Streamlit dashboard (`src/churnguard/dashboard/app.py`)

Run: `uv run streamlit run src/churnguard/dashboard/app.py` (API must be running; `CHURN_GUARD_API_URL` defaults to `http://127.0.0.1:8000`).

Features:

- Sidebar model/data context and refresh button; graceful error message with API start instructions when unreachable.
- KPI cards: active accounts, total MRR, high-risk accounts/share, high-risk MRR exposure.
- Risk distribution table + MRR bar chart.
- Filterable account risk ranking table (plan, company size, risk band, row limit).
- Account detail panel with churn probability, risk band, MRR, plan/billing/size/industry/tenure/renewal context, and top explanation reasons table with disclaimer.
- Retention scenario controls (band, contact coverage, assumed success rate) showing contacted accounts, contacted MRR, simulated monthly MRR preserved and the warning disclaimer.
- Plan and company-size breakdown tables.
- Explicit synthetic-data and non-causal disclaimers throughout.

Smoke test: Streamlit server started successfully on 127.0.0.1:8501 (`Uvicorn server started on 127.0.0.1:8501`, app URL printed); helper functions (`format_currency`, `risk_badge`, `risk_table`) covered by unit tests. The page calls the live API; end-to-end API responses verified with the real artifacts above.

## Docker Compose (full stack)

`docker-compose.yml` now defines:

- `postgres` (PostgreSQL 17, healthcheck, named volume, port `${POSTGRES_PORT:-5432}`).
- `api` (built from `Dockerfile`, mounts `./data/processed` and `./models` read-only, exposes 8000, healthcheck).
- `dashboard` (Streamlit on 8501, depends on healthy `api`, `CHURN_GUARD_API_URL=http://api:8000`).

Usage after generating artifacts locally:

```powershell
docker compose up -d postgres
uv run churnguard-generate --config config/generation.yaml --chunk-size 500
uv run churnguard-build-analytics --json
uv run churnguard-export-dataset --json
uv run churnguard-train --json
uv run churnguard-score --json
docker compose up -d --build api dashboard
```

Then open http://localhost:8000/docs and http://localhost:8501. The Dockerfile and compose file were syntax-validated; container builds were not executed on this machine to keep the local run focused on the native Windows environment.

## Tests

- Unit test module `tests/unit/test_ml_serving.py` builds a synthetic dataset, trains models, runs explainability (including SHAP), builds scored accounts, and exercises API endpoints (health, model info, account listing/filtering/pagination/validation, account detail/404, explanation/404, analytics summary, retention scenario/disclaimer/invalid params) and dashboard helpers.
- All assertions use explicit non-causal disclaimers and verify no label/ID columns leak into model features.

## Redesign API additions (Signal, 2026-12)

- `GET /accounts` — additive `aggregates` object for the full filtered set: `total_mrr`, `mean_churn_probability`, `high_risk_accounts`, `medium_risk_accounts`, `low_risk_accounts`, `high_risk_mrr` (zeroed/`null` mean for an empty result). Existing params and response fields are unchanged.
- `GET /accounts/export.csv` — accepts the same account filters plus `sort` and streams every matching row as CSV with columns `risk_rank,account_id,plan_code,billing_cycle,company_size,industry,mrr,churn_probability,risk_band,priority_score,renewal_date,days_to_renewal,risk_delta_30d,top_driver` and `Content-Disposition: attachment; filename="averta_accounts_<snapshot>.csv"`. Unknown query params are ignored; no pagination limit is applied.
- Routing: app pages moved under `/app/*`, API paths unchanged at root; HTML navigation to legacy SPA paths redirects to `/app/...`; SPA shells are served with `Cache-Control: no-store` and `Vary: Accept`.
- Tests: `tests/unit/test_ml_serving.py::test_same_origin_frontend_static_serving` (routes, redirects, headers, API + CSV) and `test_accounts_aggregates_and_filtered_csv_export` (aggregate consistency across pagination, empty result, CSV ordering/filtering).

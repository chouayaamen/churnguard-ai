<img src="frontend/public/favicon.svg" width="56" height="56" align="right" alt="Averta logo" />

# Averta

**Live demo:** [https://averta-demo.onrender.com](https://averta-demo.onrender.com) - read-only synthetic demo on Render's free tier (may take ~30-60 s to wake after idle).

**Formerly ChurnGuard AI.** The product name, UI, API title, and docs now use **Averta**; internal identifiers - the Python package (`churnguard`), CLI commands (`churnguard-*`), environment variables (`CHURN_GUARD_*`), Docker container names, and the GitHub repository URL - keep their original names.  

**Project type:** Professional portfolio project  
**Fictional SaaS company:** InsightFlow (B2B SaaS Business Intelligence platform)  
**Domain:** Account-level 60-day churn prediction and retention intelligence  
**Status:** All implementation phases (0-10), the **React frontend v2**, and the **model/product improvement round** (regularized model + rolling-origin backtest, drift monitoring, risk movers, cohort retention heatmap, clickable drill-downs, lazy-loaded routes, light/dark theme, and the **Ask Averta OpenUI generative-UI assistant** (OpenUI Gateway, streaming, history)) are complete. **171 backend tests pass**, the frontend typechecks/builds, and the full 15,000-account / 24-month synthetic dataset is generated, loaded, modeled, explained, and served.

> ⚠️ All company, user, and behavioral records are **synthetic** (generated with Python + Faker + NumPy). They are not real customers. Risk scores and explanations describe model associations, not causal effects; retention scenarios are explicitly hypothetical.

## What Averta does

1. Generates a longitudinal B2B SaaS dataset (15,000 accounts, 24 months, 27.9M activity events) with dynamic latent behavior profiles, probabilistic churn hazard, invoices/payment retries/dunning, support tickets, plan changes, and reactivations.
2. Loads normalized operational data into PostgreSQL (schemas `meta`, `core`, `analytics`) with migrations, constraints, provenance, and dataset versions.
3. Builds leakage-safe monthly account snapshots and 60-day churn labels with correct right censoring and effective-churn semantics.
4. Exports versioned chronological train/validation/test datasets (Parquet + manifest) with >60-day embargo gaps.
5. Trains Dummy, Logistic Regression, and regularized HistGradientBoosting models; selects on validation PR-AUC; evaluates once on test; runs a rolling-origin walk-forward backtest; chooses thresholds using illustrative business costs and a capacity reference.
6. Explains predictions with SHAP, permutation importance, and model-agnostic occlusion contributions, plus an optional behavioral segmentation.
7. Serves risk rankings, account details, explanations, analytics, drift diagnostics, risk movers, cohort retention, and a clearly labelled hypothetical retention scenario through FastAPI and a custom **React + TypeScript + Vite + Tailwind + Recharts** frontend (plus a legacy Streamlit view in `src/churnguard/dashboard/`).
8. Adds **Ask Averta** (`/assistant`): a grounded generative-UI analyst built with **OpenUI** (`@openuidev/react-lang`) and **OpenUI Gateway**. A model on a free model streams OpenUI Lang back (validated/corrected by Gateway against the component library), rendered live as interactive KPI tiles, tables, charts, and account cards from an allowlisted Averta component library, with prior turns sent back as OpenUI Lang. Without a key, deterministic demo templates answer from the real analytics data (no model call).

## Key results (full synthetic dataset, seed 42)

| Metric | Result |
|---|---|
| Synthetic core rows | 15,000 accounts · 163,105 users · 15,209 subscriptions · 105,994 periods/invoices · 112,233 lifecycle events · **27,916,080 activity events** · 35,365 support tickets · 116,126 payment attempts |
| Churn episodes (24 months) | 3,071 (2,383 voluntary, 688 involuntary); 209 reactivations; 47 accounts with >1 episode |
| Snapshots / labels | 163,333 month-end snapshots: 5,615 positive, 133,991 negative, 23,727 censored; 4.02% churn among labeled |
| Modeling splits (rows / churn) | train 20,986 / 4.06%; validation 33,807 / 3.83%; test 70,506 / 3.84% |
| Selected model | Regularized HistGradientBoostingClassifier (validation PR-AUC **0.1350** vs Logistic 0.1223, Dummy 0.0383; train PR-AUC gap narrowed from 0.649 vs 0.119 to 0.228 vs 0.135) |
| Test performance | ROC-AUC **0.765**, PR-AUC **0.160** (3.84% base), Brier 0.0349, precision 0.094 / recall 0.514; top-5% risk ranking lifts churn capture **4.22×** |
| Rolling-origin backtest | 7 monthly walk-forward folds (61-day embargo, retrained each fold): mean ROC-AUC **0.799**, mean PR-AUC **0.198**, mean Brier 0.0339 |
| Threshold policy (illustrative) | Cost-optimal threshold 0.0561 (recall 0.514, precision 0.094 on test, 21.1% contact rate); capacity top-5% threshold 0.1095; bands: low < 0.0518 ≤ medium < 0.0561 ≤ high |
| Serving (snapshot 2024-12-31) | 12,138 scored accounts; 2,703 high risk (22.3%, $562,437 MRR exposure); 425 medium risk; total MRR $3.53M |
| Runtime | Full generation 166 s, validation 34 s, load 904 s (~15 min), analytics build 157 s, train/export/explain/score seconds |

Detailed reports:

- [docs/PHASE3_PROTOTYPE_REPORT.md](docs/PHASE3_PROTOTYPE_REPORT.md) — generator model, calibration, prototype measurements, overlap checks.
- [docs/PHASE4_FULL_DATASET_REPORT.md](docs/PHASE4_FULL_DATASET_REPORT.md) — full dataset volumes, lifecycle stats, storage, timings.
- [docs/PHASE5_SNAPSHOTS_AND_LABELS_REPORT.md](docs/PHASE5_SNAPSHOTS_AND_LABELS_REPORT.md) — snapshot/label builder, monthly counts, censoring, leakage tests.
- [docs/PHASE6_EDA_AND_DATASET_REPORT.md](docs/PHASE6_EDA_AND_DATASET_REPORT.md) — export manifest, split policy, EDA highlights.
- [docs/PHASE7_MODELING_REPORT.md](docs/PHASE7_MODELING_REPORT.md) — model comparison, threshold policy, monthly stability, calibration (auto-generated by training).
- [docs/PHASE8_EXPLAINABILITY_REPORT.md](docs/PHASE8_EXPLAINABILITY_REPORT.md) — SHAP/permutation importance, local explanations, segmentation (auto-generated).
- [docs/PHASE9_API_DASHBOARD.md](docs/PHASE9_API_DASHBOARD.md) — API endpoints, legacy dashboard, scenario outputs.
- [docs/FRONTEND.md](docs/FRONTEND.md) — **React frontend v2**: Revenue Command Center, Accounts / Account 360, Retention & Cohorts, Model Lab (including Monitoring & Drift and rolling-origin backtest), design system, and new backend endpoints.
- [docs/HOSTING.md](docs/HOSTING.md) — free single-container hosting (Render Blueprint, Docker, Hugging Face Spaces alternatives).
- [docs/OPENUI.md](docs/OPENUI.md) — **Ask Averta**: OpenUI generative-UI assistant (grounded context, component library, model configuration, guardrails, tests).
- [docs/MODEL_CARD.md](docs/MODEL_CARD.md), [docs/DATA_CARD.md](docs/DATA_CARD.md), [docs/LINKEDIN_SUMMARY.md](docs/LINKEDIN_SUMMARY.md).
- [docs/DECISIONS_AND_OPEN_QUESTIONS.md](docs/DECISIONS_AND_OPEN_QUESTIONS.md), [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/ROADMAP.md](docs/ROADMAP.md).

## Screenshots

Captured from the live app (`docs/screenshots/`, 2880 px wide, light & dark themes). The folder also includes risk-mover detail, Account 360 driver breakdown, the rolling-origin backtest, Threshold Lab, Explainability, Monitoring & Drift, dark-mode views, and Ask Averta (OpenUI generative UI: demo templates light/dark and live Gateway streaming).

| | |
|---|---|
| **Revenue Command Center** — MRR exposure, renewals, observed churn<br>![Revenue Command Center](docs/screenshots/01_revenue_command_center.png) | **Account 360** — risk trend, plain-English summary, playbook<br>![Account 360](docs/screenshots/02_account_360.png) |
| **Retention & Cohorts** — observed churn heatmap with suppression and censoring<br>![Retention & Cohorts](docs/screenshots/03_retention_cohorts.png) | **Model Lab — Performance** — candidate comparison and test metrics<br>![Model Lab Performance](docs/screenshots/04_model_lab_performance.png) |
| **Model Lab — Threshold Lab** — interactive cost and capacity curves<br>![Model Lab Threshold Lab](docs/screenshots/05_model_lab_threshold_lab.png) | **Revenue Command Center (dark)** — persisted light/dark theme<br>![Revenue Command Center dark](docs/screenshots/08_revenue_command_center_dark.png) |
| **Ask Averta** — grounded OpenUI generative answers (demo template)<br>![Ask Averta](docs/screenshots/10_ask_averta.png) | **Ask Averta (dark)** — OpenUI Model Lab answer with table & callouts<br>![Ask Averta dark](docs/screenshots/11_ask_averta_dark.png) |
| **Ask Averta (live)** — streamed OpenUI Gateway answer with table, callout and follow-ups<br>![Ask Averta live](docs/screenshots/12_ask_averta_live.png) | **OpenUI Gateway** — free model (`google/gemini-4-hydrogen-free`) with streaming and Autofix |

## Quickstart (Windows PowerShell)

Prerequisites: Python 3.12+ and [uv](https://docs.astral.sh/uv/). Docker Desktop is optional; on this machine PostgreSQL 17 runs in Docker on port **5433** because local PostgreSQL 18 uses port 5432.

```powershell
uv sync --extra dev
Copy-Item .env.example .env    # set POSTGRES_PORT=5433 and DATABASE_URL port 5433 when local PG uses 5432
docker compose up -d postgres
uv run alembic upgrade head    # head: 0002_feature_set_v2
uv run churnguard-db-seed
uv run churnguard-db-health
```

### Full end-to-end pipeline

```powershell
# 1. Generate, validate, and load the full 15,000-account / 24-month dataset (~18 min on this laptop)
uv run churnguard-generate --config config/generation.yaml --chunk-size 500 --report reports/phase4_full_report.json

# 2. Build daily usage, churn episodes, monthly snapshots, and 60-day labels (~2.6 min)
uv run churnguard-build-analytics --json

# 3. Export versioned train/validation/test Parquet datasets + manifest + EDA summary
uv run churnguard-export-dataset --json

# 4. Train/select/evaluate models; writes models/model.joblib, metadata, and Phase 7 report
uv run churnguard-train --json

# 5. Generate SHAP/permutation/local explanations and segmentation report
uv run churnguard-explain --json

# 6. Score all historical snapshots + latest serving table (with priority score, renewal date, top driver)
uv run churnguard-score --json
```

Smaller/faster alternatives:

```powershell
# Phase 3 prototype (500 accounts, 6 months) — replaces generated data in the DB
uv run churnguard-generate --config config/generation.prototype.yaml --report reports/phase3_prototype_report.json

# Calibration check only (800 accounts, 24 months, no DB load)
uv run churnguard-generate --config config/generation.calibration.yaml --no-load --report reports/calibration_report.json
```

### Run the API and React frontend

**Easy one-command start (recommended):**

```powershell
.\scripts\start_app.ps1
```

Or double-click `scripts\start_app.bat`. It starts the FastAPI server on port 8000 and the Vite frontend on port 5173, waits until both respond, opens http://localhost:5173, and keeps running until you press **Ctrl+C** (or run `.\scripts\stop_app.ps1` / double-click `scripts\stop_app.bat`). Logs go to `%LOCALAPPDATA%\Temp\opencode\churnguard_*.log`. If a page ever shows “Cannot reach the Averta API”, the API server was stopped — re-run the start script and click Retry; the UI also retries transient network errors automatically and refetches on window focus.

Manual two-terminal start:

```powershell
# Terminal 1 — FastAPI (interactive docs at http://127.0.0.1:8000/docs)
uv run uvicorn churnguard.api.main:app --port 8000

# Terminal 2 — React frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** for the Revenue Command Center (`/`), Accounts / Account 360 (`/accounts`, `/accounts/:id`), Retention & Cohorts (`/cohorts`), and Model Lab (`/model`). The earlier Streamlit view remains available optionally via `uv run streamlit run src/churnguard/dashboard/app.py` (port 8501).

Frontend v2 uses Vite + React + TypeScript + Tailwind CSS v4 + Recharts + TanStack Query with a light premium fintech design and a **light/dark mode toggle** in the header (persists in `localStorage`, follows the OS preference on first visit). See [docs/FRONTEND.md](docs/FRONTEND.md) for the full feature tour and design system.

Environment variables: `CHURN_GUARD_SCORED_PATH` (default `data/processed/scored_accounts.parquet`), `CHURN_GUARD_MODEL_PATH` (default `models/model.joblib`), `CHURN_GUARD_DATASET_DIR` (default `data/processed`), `CHURN_GUARD_MODELING_REPORT` (default `reports/modeling_report.json`), `CHURN_GUARD_EXPLAINABILITY_REPORT` (default `reports/explainability_report.json`), `CHURN_GUARD_CORS_ORIGINS`, `AVERTA_STATIC_DIR` (optional built SPA directory for same-origin serving; defaults to `frontend/dist` when present), and `VITE_API_BASE_URL` for the frontend (`http://127.0.0.1:8000` in dev, `same-origin` for the production single-container build, or a full API URL). Ask Averta uses **OpenUI Gateway** (`https://api.thesys.dev/v1`) with `THESYS_API_KEY` and `OPENUI_MODEL` (default `google/gemini-4-hydrogen-free`; create a key with `npx @openuidev/cli@latest generate-api-key`). Advanced override: `AVERTA_LLM_API_KEY`, `AVERTA_LLM_BASE_URL`, `AVERTA_LLM_MODEL`. Without a key, Ask Averta runs in deterministic demo-template mode.

**API endpoints:**
- System: `GET /health`, `GET /model/info`
- Accounts: `GET /accounts` (filters `risk_band`, `plan`, `company_size`, `billing_cycle`, `min_probability`, `search`; sort `priority_desc`, `probability_desc`, `probability_asc`, `mrr_desc`, `renewal_asc`, `risk_rank_asc`; pagination `limit`, `offset`), `GET /accounts/{id}`, `GET /accounts/{id}/history`, `GET /accounts/{id}/explanation` (with plain-English summary and heuristic playbook)
- Portfolio: `GET /analytics/summary`, `GET /analytics/mrr-at-risk-history`, `GET /analytics/renewals`, `GET /analytics/segments`, `GET /analytics/risk-value-matrix`, `GET /analytics/retention-scenario`, `GET /analytics/risk-movers`, `GET /analytics/cohorts`
- Model Lab: `GET /model/report`, `GET /model/explain`, `GET /model/dataset`, `GET /model/threshold-analysis`, `GET /model/drift`
- Assistant (OpenUI): `GET /assistant/status`, `POST /assistant/ask` (non-streaming JSON), `POST /assistant/ask/stream` (SSE deltas from OpenUI Gateway; question + optional `demo` flag + bounded prior-turn history → OpenUI Lang)

### Full stack with Docker Compose

After generating artifacts locally (`data/processed/scored_accounts.parquet`, `data/processed/scored_history.parquet`, `models/model.joblib`, `reports/*.json`):

```powershell
docker compose up -d --build api frontend
```

API: http://localhost:8000/docs · React frontend: http://localhost:3000. The API container mounts `./data/processed`, `./models`, and `./reports` read-only; the frontend is a production Vite build served by nginx.

### Hosting the demo for free

The repository ships a **single-container demo** that serves the FastAPI endpoints and the built React SPA on the same origin (no database, no secrets, no CORS setup), using the compact synthetic snapshot in `deploy/demo_artifacts/` (~9 MB).

```powershell
# Build and run the production-style image locally (http://localhost:7860)
docker build -f Dockerfile.deploy -t averta-demo .
docker run --rm -p 7860:7860 averta-demo
```

**Deploy on Render (free):** sign in at render.com with GitHub → **New + → Blueprint** → select this repository → **Apply**. Render reads `render.yaml` and builds `Dockerfile.deploy` as the free web service `averta-retention-demo` (health check `/health`, auto-deploy on push). Free services sleep after ~15 minutes idle, so the first visit may take 30–60 seconds to wake.

See [docs/HOSTING.md](docs/HOSTING.md) for the full guide, including alternative Docker hosts (Hugging Face Spaces, Railway, Koyeb, Cloud Run), split hosting, environment variables, and troubleshooting. Ask Averta works out of the box in demo-template mode; to enable live AI answers add `AVERTA_LLM_API_KEY` (and optionally `AVERTA_LLM_BASE_URL` / `AVERTA_LLM_MODEL`) to the server environment — see [docs/OPENUI.md](docs/OPENUI.md).

## Tests and quality

```powershell
uv run pytest -m "not integration"   # unit tests only

# PostgreSQL integration tests require a disposable database ending in _test
$env:TEST_DATABASE_URL = "postgresql+psycopg://churnguard_user:change_me_locally@localhost:5433/churnguard_test"
uv run pytest                         # all tests

uv run ruff check .
uv run ruff format --check .
uv run mypy src tests
```

Current: **171 backend tests pass** against the Docker PostgreSQL 17 test database (unit + integration: schema/constraints, migrations up/down/up, seed, loader COPY/idempotency/sequences, chunked generation, analytics snapshot/label correctness, dataset export, generator, validation corruption, SHAP/segmentation, extended API/history/Model Lab/threshold/risk-movers/cohorts/drift endpoints, Ask Averta status/demo/stream/mocked-LLM/cloud-prompt/Gateway-error/response-cleaning tests, same-origin static serving, dashboard helpers). Ruff and mypy are clean. Frontend: `cd frontend; npm run build` passes TypeScript strict typecheck + Vite production build; routes are lazy-loaded so the initial JS bundle is ~319 kB (100 kB gzipped) plus a shared Recharts chunk. GitHub Actions CI (`.github/workflows/ci.yml`) runs backend lint/types/tests with a PostgreSQL 17 service and a separate `frontend-build` job.

## Project structure

```text
.
├── AGENTS.md · README.md · LICENSE (MIT) · pyproject.toml · uv.lock
├── alembic.ini · Dockerfile · docker-compose.yml · .env.example
├── .github/workflows/ci.yml
├── config/
│   ├── catalog.yaml · generation.yaml · generation.prototype.yaml
│   ├── generation.calibration.yaml · generation.example.yaml
│   └── modeling.yaml
├── database/migrations/versions/
│   ├── 0001_schema_v1.py
│   └── 0002_feature_set_v2.py
├── data/                  # git-ignored generated exports (train/val/test parquet, scored accounts)
├── models/                # git-ignored generated model artifact + metadata
├── reports/               # git-ignored generated JSON reports
├── frontend/              # React + Vite + TypeScript + Tailwind + Recharts app (primary UI)
│   ├── src/components/    # Layout, charts, CohortHeatmap, UI primitives
│   ├── src/pages/         # RevenueCommandCenter, AccountsExplorer, AccountDetail, Cohorts, ModelLab
│   └── Dockerfile · nginx.conf · README.md
├── docs/                  # specs, design decisions, phase reports, frontend doc, model/data cards
├── src/churnguard/
│   ├── config/            # env settings, generation YAML models/loader
│   ├── db/                # engine, health CLI, seed CLI, catalog/price models
│   ├── generation/        # simulator, records, metrics, chunked pipeline, CLI
│   ├── validation/        # dataset business-rule and temporal validator
│   ├── ingestion/         # transactional PostgreSQL loader with COPY fast path
│   ├── analytics/         # usage daily, churn episodes, snapshots + labels builder/CLI
│   ├── features/          # feature schema, split policy, Parquet export, EDA CLI
│   ├── modeling/          # training, evaluation, thresholding, artifacts, SHAP/explainability, scoring
│   ├── api/               # FastAPI service (accounts, analytics history, model reports, threshold lab)
│   └── dashboard/         # Legacy Streamlit view
└── tests/
    ├── unit/              # config, settings, logging, catalog, generator, metrics, validation, splits, ML/serving
    └── integration/       # constraints, migrations, seed, loader/CLI, analytics/snapshots/labels, export
```

## CLI commands

| Command | Purpose |
|---|---|
| `churnguard-db-health [--json]` | PostgreSQL connectivity, version, schemas, Alembic revision. |
| `churnguard-db-seed [--catalog ...]` | Idempotently seed sources, 3 plans, 6 prices. |
| `churnguard-generate --config ... [--chunk-size N] [--no-load] [--report ...] [--json]` | Generate, validate, measure, optionally load chunked full runs. |
| `churnguard-build-analytics [--json]` | Rebuild daily usage, churn episodes, v2 monthly snapshots, 60-day labels. |
| `churnguard-export-dataset [--json]` | Export versioned Parquet splits, manifest, EDA summary. |
| `churnguard-train [--config config/modeling.yaml] [--json]` | Train/select/evaluate models and save artifacts/reports. |
| `churnguard-explain [--json]` | SHAP + permutation importance + local explanations + segmentation. |
| `churnguard-score [--json]` | Score all history snapshots + build latest serving table with priority score, renewal date, risk delta, top driver. |

## Configuration

| File | Purpose |
|---|---|
| `config/generation.yaml` | Full calibrated generation model (15,000 accounts, 24 months) — business mix, 7 latent profiles/transitions, churn hazard, payments/dunning, reactivation, plan changes, label policy. |
| `config/generation.prototype.yaml` / `generation.calibration.yaml` | Inherit via `base:`; override population/window for the 500-account prototype and 800-account calibration check. |
| `config/catalog.yaml` | Plan catalog and baseline price book (USD, monthly/annual). |
| `config/modeling.yaml` | Model hyperparameters and illustrative threshold cost/capacity policy. |
| `.env` (git-ignored) | Local database credentials; `DATABASE_URL` takes precedence over `POSTGRES_*`. |

No secrets or local `.env` files are committed. The only committed generated files are the compact synthetic demo snapshot in `deploy/demo_artifacts/` (~9 MB: scored tables, model bundle, two JSON reports) used for the free read-only hosted demo; the full dataset, raw exports, and all other generated artifacts remain git-ignored.

## Limitations and notes

- All data is synthetic; metrics reflect recovering the simulator's structure, not real-world customer behavior.
- HistGradientBoosting is deliberately regularized; the initial train/validation PR-AUC gap (0.649 vs 0.119) narrowed to 0.228 vs 0.135. Its validation PR-AUC edge over Logistic Regression (0.135 vs 0.122) is modest, and Logistic Regression still has higher validation ROC-AUC (0.784 vs 0.763); this trade-off is documented in the model card. No post-hoc probability calibration layer is applied — treat scores as ranking signals.
- Cohort heatmap rates are observed 60-day churn by first-observed quarter, not contractual acquisition cohorts; cells with fewer than 25 observed accounts are suppressed.
- Drift monitoring is an offline PSI diagnostic on saved synthetic history, not a live production alarm.
- Renewal-boundary timing (`days_to_renewal`) is the dominant signal by design; real data would be noisier.
- Threshold costs ($2,400 missed churner / $150 outreach contact) and the 5% capacity reference are illustrative assumptions.
- Censored labels are never treated as negatives; retention scenarios are hypothetical and non-causal.
- Full 27.9M-event load took ~15 minutes via Python-streamed COPY for activity events + batched inserts; binary/file-based COPY could speed this up later.
- MLflow tracking is not enabled (optional Phase 10 enhancement); reproducibility is provided by configs, seeds, dataset fingerprint, saved metadata/report JSON, and tests.

## License

MIT — see [LICENSE](LICENSE). Averta is a synthetic portfolio project; all company names, accounts, and behavioral records are fictional.

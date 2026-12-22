# Proposed Technical Architecture

**Status:** Stack and layering approved in the Phase 0 design review (see `docs/DECISIONS_AND_OPEN_QUESTIONS.md`, decision D11).

## 1. Logical layers

1. **Source / Raw:** synthetic source outputs, generation metadata, provenance registry.
2. **Core operational database (`core` schema):** normalized InsightFlow accounts, users, plans and price book, subscriptions and periods, lifecycle events, activity events, invoices, payment attempts, support tickets.
3. **Analytics (`analytics` schema):** derived daily usage aggregate, churn episodes, monthly account snapshots, and validated business aggregates. All rebuildable from `core`.
4. **ML dataset layer:** labels, temporal splits, versioned dataset exports and manifests (`data/processed/`, git-ignored; metadata in `meta`).
5. **Serving layer:** prediction API and dashboard.
6. **Operations (`meta` schema):** provenance, generation runs, dataset versions, logs, tests, model/version metadata.

## 2. Approved stack

| Concern | Technology | Status |
|---|---|---|
| Language | Python 3.12+ | Selected |
| Packaging / environment | `pyproject.toml` + uv (`uv.lock`) | Selected (Phase 1) |
| Data manipulation | Pandas, NumPy | NumPy selected; Pandas added when first needed |
| Synthetic data | Faker + NumPy | Selected |
| Database | PostgreSQL | Selected |
| DB access | SQLAlchemy 2 + psycopg 3 | Selected |
| Migrations | Alembic | Selected |
| Config | Pydantic v2 + pydantic-settings + YAML | Selected (Phase 1) |
| Logging | Standard-library structured logging (JSON/text) | Selected (Phase 1) |
| Validation | SQL constraints + pytest + custom validation | Selected; Pandera only if justified later |
| ML baseline | scikit-learn: Dummy, Logistic Regression, HistGradientBoosting | Implemented (Phase 7) |
| Advanced ML | XGBoost or LightGBM | Not needed; HistGradientBoosting evaluated |
| Explainability | SHAP (TreeExplainer/linear), permutation importance, occlusion contributions, KMeans segmentation | Implemented (Phase 8) |
| API | FastAPI + uvicorn | Implemented (Phase 9) |
| Dashboard | Streamlit | Implemented (Phase 9) |
| Experiment tracking | MLflow | Optional, not enabled; JSON reports + metadata + dataset fingerprint used |
| Packaging | Dockerfile + Docker Compose: PostgreSQL, API, dashboard | Implemented |
| CI | GitHub Actions (`.github/workflows/ci.yml`) | Implemented |
| Data/ML tooling | pandas, pyarrow, joblib | Implemented (Phases 6–9) |

Avoid adding infrastructure merely to make the stack look impressive. Every dependency must have a clear purpose.

## 3. Repository layout (current + planned)

```text
.
├── AGENTS.md
├── README.md
├── pyproject.toml
├── uv.lock
├── alembic.ini               # Alembic config (no credentials; URL from settings)
├── docker-compose.yml        # Local PostgreSQL 17 service
├── .env.example
├── config/
│   ├── catalog.yaml          # Plan catalog + baseline price book (seed data)
│   ├── generation.yaml       # Full-run calibrated generation config
│   ├── generation.prototype.yaml
│   ├── generation.calibration.yaml
│   └── generation.example.yaml
├── database/
│   └── migrations/
│       ├── env.py
│       ├── script.py.mako
│       └── versions/0001_schema_v1.py
├── data/                     # git-ignored outputs
│   ├── raw/
│   ├── external/
│   ├── synthetic/
│   └── processed/
├── src/
│   └── churnguard/
│       ├── __init__.py
│       ├── logging.py
│       ├── config/           # settings, models, YAML loader (Phase 1)
│       ├── db/               # engine, health check, catalog models, seed (Phase 2)
│       ├── generation/       # simulator, metrics, chunked pipeline, CLI (Phases 3-4)
│       ├── validation/       # dataset business-rule/temporal validator (Phase 3)
│       ├── ingestion/        # transactional PostgreSQL loader + COPY fast path
│       ├── analytics/        # usage daily, churn episodes, snapshots, labels (Phase 5)
│       ├── features/         # schema, split policy, Parquet export, EDA (Phase 6)
│       ├── modeling/         # train/eval/threshold, artifact, SHAP/explain, score (Phases 7-8)
│       ├── api/              # FastAPI risk/explanations/analytics/scenario (Phase 9)
│       └── dashboard/        # Streamlit retention intelligence dashboard (Phase 9)
├── docs/
└── tests/
    ├── conftest.py
    ├── unit/                 # config, settings, logging, catalog
    └── integration/          # PostgreSQL schema, constraints, migrations, seed
```

Keep application code inside the importable `churnguard` package.

## 4. Data flow

```mermaid
flowchart LR
  CFG[config/generation.yaml] --> GEN[Chunked generator + validator]
  GEN --> CORE[(PostgreSQL core)]
  GEN --> META[(meta.generation_runs / dataset_versions)]
  CORE --> AN[Analytics builder: usage_daily, churn_episodes, snapshots, labels]
  AN --> EXP[Parquet export + manifest + EDA]
  EXP --> TRAIN[Train/select/evaluate: Dummy, Logistic, HistGB]
  TRAIN --> ART[models/model.joblib + metadata]
  ART --> EXPL[SHAP + permutation + occlusion + segmentation]
  ART --> SCORE[churnguard-score latest snapshot]
  SCORE --> API[FastAPI risk/explanation/analytics/scenario]
  API --> DASH[Streamlit dashboard]
```

Labels are generated independently from features. Features use only information available on or before the snapshot date. Retention scenarios are labelled hypothetical and non-causal.

## 5. Deployment approach

Local development uses Docker Compose PostgreSQL 17 (port 5433 in this environment because local PostgreSQL 18 uses 5432) plus native Python/uv processes. `Dockerfile` and Compose services for `api` and `dashboard` allow a reproducible full-stack demo after artifacts (`data/processed/scored_accounts.parquet`, `models/model.joblib`) are generated. Cloud deployment is not a project goal. Secrets belong in environment variables, `.env` is ignored by Git, and only `.env.example` is committed.

## 6. Redesign routing and serving (Signal frontend, 2026-12)

The application workspace now lives under `/app` (`/app`, `/app/accounts`, `/app/accounts/:accountId`, `/app/cohorts`, `/app/model`, `/app/assistant`, `/app/*` 404). Public marketing pages live at `/`, `/product`, `/model-and-data`, `/about`, `/updates`, with `/demo` redirecting to `/app`. API routes keep their original root paths (`/health`, `/accounts`, `/analytics/*`, `/model/*`, `/assistant/*`, `/docs`, `/redoc`, `/openapi.json`) so application routes no longer collide with JSON endpoints.

`src/churnguard/api/main.py` serves the SPA shell for marketing routes and `/app/*` with `Cache-Control: no-store` and `Vary: Accept`; HTML navigations to legacy app paths (`/accounts`, `/accounts/:id`, `/cohorts`, `/model`, `/assistant`) return `302` to `/app/...` preserving the query string. JSON requests are never redirected. `GET /accounts` now also returns filtered-set `aggregates` (additive), and `GET /accounts/export.csv` streams every filtered/sorted account for the Accounts CSV export. Ask Averta context is handled client-side via `/app/assistant?account=ID`.

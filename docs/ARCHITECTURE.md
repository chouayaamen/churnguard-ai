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
| ML baseline | scikit-learn | Proposed (Phase 7) |
| Advanced ML | XGBoost or LightGBM | Optional after baseline |
| Explainability | SHAP | Proposed (Phase 8) |
| API | FastAPI | Proposed (Phase 9) |
| Dashboard | Streamlit | Proposed (Phase 9) |
| Experiment tracking | MLflow | Proposed, later phase (Phase 10) |
| Packaging | Docker Compose: PostgreSQL in Phase 2; full stack in Phase 10 | Selected |
| CI | GitHub Actions | Optional (Phase 10) |
| Visualization | Matplotlib / Seaborn / Plotly | To decide when needed |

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
│       ├── generation/       # records, simulator, metrics, pipeline, CLI (Phase 3)
│       ├── validation/       # dataset business-rule/temporal validator (Phase 3)
│       ├── ingestion/        # transactional PostgreSQL loader (Phase 3)
│       ├── snapshots/        # Phase 5
│       ├── labeling/         # Phase 5
│       ├── features/         # Phase 6
│       ├── modeling/         # Phase 7
│       ├── explainability/   # Phase 8
│       ├── api/              # Phase 9
│       └── dashboard/        # Phase 9
├── docs/
└── tests/
    ├── conftest.py
    ├── unit/                 # config, settings, logging, catalog
    └── integration/          # PostgreSQL schema, constraints, migrations, seed
```

Keep application code inside the importable `churnguard` package.

## 4. Data flow

Synthetic generator -> source/raw outputs + `meta` records -> validation -> PostgreSQL `core` -> derived `analytics` (daily usage, churn episodes, monthly snapshots, 60-day labels) -> chronological feature dataset + manifest -> model training/evaluation -> model artifact -> FastAPI -> Streamlit dashboard.

Labels are generated independently from features. Features use only information available on or before the snapshot date.

## 5. Deployment approach

Start locally with PostgreSQL and the application. A Docker Compose PostgreSQL service makes local setup reproducible from Phase 2; full application containers arrive in Phase 10. Cloud deployment is not a first milestone. Secrets belong in environment variables, `.env` is ignored by Git, and only `.env.example` is committed.

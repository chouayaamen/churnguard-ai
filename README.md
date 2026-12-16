# ChurnGuard AI

**Project type:** Professional portfolio project  
**Fictional SaaS company:** InsightFlow (B2B SaaS Business Intelligence platform)  
**Domain:** Account-level churn prediction for B2B SaaS  
**Status:** Phase 2 (PostgreSQL schema, migrations, seed, health check) complete. Phase 3 (synthetic generation prototype) is next.

ChurnGuard AI is a reproducible churn prediction and retention intelligence system for the fictional B2B SaaS company **InsightFlow**. It generates a longitudinal synthetic dataset, stores operational data in PostgreSQL, builds monthly account snapshots and 60-day future churn labels, trains and evaluates temporal churn models, explains predictions, and exposes results through an API and dashboard.

> All generated company, user, and behavior records are **synthetic**. They are never presented as real customers.

## Prediction target

- **Unit of prediction:** one business account at one monthly reference date (`snapshot_date`).
- **Snapshot dates:** calendar month-end in UTC.
- **Target:** `churn_within_60d = 1` when an account active at snapshot `t` reaches effective churn in `(t, t + 60 days]`; `0` when the full window is observed with no churn; right-censored (unknown, never treated as `0`) when the window extends past the end of the observation period.
- **Effective churn:** the account's active subscription ends at the `end_date` of its final billing period with no renewal. A cancellation request is not churn; it may be revoked before service ends. Reactivation is a new subscription linked to the churned one.

## Approved design decisions

All Phase 0 design decisions (D1–D12) were approved on 2026-12-16 and are recorded in [docs/DECISIONS_AND_OPEN_QUESTIONS.md](docs/DECISIONS_AND_OPEN_QUESTIONS.md). Key points:

- 15,000 accounts acquired across a 24-month observation window (staggered entry, fully observed from creation).
- PostgreSQL schemas `meta`, `core`, and `analytics`; Alembic migrations; SQLAlchemy 2 + psycopg 3.
- Subscription history modelled as `subscriptions` + contiguous effective-dated `subscription_periods`; effective-dated `plan_prices`; one invoice per period with a `payment_attempts` history.
- Derived, rebuildable analytics tables stamped with `dataset_version_id`.
- Chronological model evaluation with a gap of at least 60 days between splits.

See [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) for the approved Schema v1 and [docs/ROADMAP.md](docs/ROADMAP.md) for the phased plan.

## Quickstart (Windows PowerShell)

Prerequisites: Python 3.12+ and [uv](https://docs.astral.sh/uv/).

```powershell
# 1. Install runtime and development dependencies into .venv
uv sync --extra dev

# 2. Create your local environment file and fill in local credentials
Copy-Item .env.example .env

# 3. Run unit tests (PostgreSQL integration tests are skipped if TEST_DATABASE_URL is unset)
uv run pytest -m "not integration"

# 4. Run linters and type checks
uv run ruff check .
uv run ruff format --check .
uv run mypy src tests
```

## Database setup (PostgreSQL)

Use **either** Docker Compose **or** an existing local PostgreSQL server.

### Option A — Docker Compose

```powershell
docker compose up -d postgres
```

The service uses `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_PORT` from `.env`. If a local PostgreSQL already listens on port 5432, set `POSTGRES_PORT=5433` in `.env` and update `DATABASE_URL` to use port 5433.

### Option B — Existing local PostgreSQL

Create a local role and two databases (one development database and one disposable test database whose name ends in `_test`):

```sql
CREATE USER churnguard_user WITH PASSWORD 'change_me_locally';
CREATE DATABASE churnguard OWNER churnguard_user;
CREATE DATABASE churnguard_test OWNER churnguard_user;
```

Adjust the password and `.env` values to match your local setup. `DATABASE_URL` takes precedence over the individual `POSTGRES_*` variables.

### Migrate, seed, and check health

```powershell
uv run alembic upgrade head          # create meta/core/analytics and Schema v1 objects
uv run churnguard-db-seed            # idempotent reference data from config/catalog.yaml
uv run churnguard-db-health          # connectivity, PostgreSQL version, schemas, Alembic revision
uv run churnguard-db-health --json   # machine-readable report
uv run alembic current               # show current revision (head: 0001_schema_v1)
```

Other useful commands: `uv run alembic downgrade base` removes the ChurnGuard schemas, and `uv run alembic upgrade head` recreates them.

### Run PostgreSQL integration tests

Integration tests require `TEST_DATABASE_URL` pointing at a **disposable** database whose name ends with `_test`. The suite refuses to run against any other database because it drops and recreates the ChurnGuard schemas.

```powershell
$env:TEST_DATABASE_URL = "postgresql+psycopg://churnguard_user:change_me_locally@localhost:5432/churnguard_test"
uv run pytest
```

The integration suite verifies the schema shape, indexes, exclusion constraints, all key `CHECK`/`UNIQUE`/foreign-key rules, a full upgrade → downgrade → upgrade cycle on a temporary database, seed idempotency, and the health-check CLI.

> Note: `TEST_DATABASE_URL` uses the same password placeholder as `.env.example`; replace it with your local password.

## Configuration

| Source | Purpose |
|---|---|
| `config/generation.yaml` | Validated synthetic-data generation settings (seed, 15,000 accounts, 24-month window, approved label policy, business mix). Values left as `null` are calibrated in the Phase 3 prototype. |
| `config/generation.example.yaml` | Reference copy kept in sync with `config/generation.yaml`. |
| `config/catalog.yaml` | InsightFlow plan catalog and baseline price book seeded into `core.plans` and `core.plan_prices`. |
| `.env` (git-ignored) | Local secrets. Copy from `.env.example`. `DATABASE_URL` wins; otherwise the URL is built from `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`. Optional: `LOG_LEVEL`, `LOG_JSON`. |

Configuration rules:

- Unknown YAML keys are rejected so typos fail loudly.
- Logging uses the standard library only: JSON lines to stderr by default (`LOG_JSON=true`), human-readable text when `false`.
- Never commit `.env`, credentials, or generated data.

## Project structure

```text
.
├── AGENTS.md
├── README.md
├── pyproject.toml
├── uv.lock
├── alembic.ini
├── docker-compose.yml
├── .env.example
├── config/
│   ├── catalog.yaml
│   ├── generation.yaml
│   └── generation.example.yaml
├── data/                  # git-ignored outputs (raw, external, synthetic, processed)
├── database/
│   └── migrations/
│       ├── env.py
│       ├── script.py.mako
│       └── versions/
│           └── 0001_schema_v1.py
├── docs/
├── src/
│   └── churnguard/
│       ├── __init__.py
│       ├── logging.py
│       ├── config/
│       │   ├── models.py      # Pydantic models for generation YAML
│       │   ├── loader.py      # YAML loading with actionable errors
│       │   └── settings.py    # Environment/.env settings and database URL
│       └── db/
│           ├── engine.py      # SQLAlchemy engine factory
│           ├── health.py      # churnguard-db-health CLI
│           ├── catalog.py     # catalog/price models and MRR formula
│           └── seed.py        # churnguard-db-seed CLI (idempotent upserts)
└── tests/
    ├── conftest.py
    ├── unit/                  # config, settings, logging, catalog
    └── integration/           # PostgreSQL schema, constraints, migrations, seed
```

Planned additions by phase: `src/churnguard/generation/`, `validation/`, `ingestion/`, `snapshots/`, `labeling/`, `features/`, `modeling/`, `explainability/`, `api/`, `dashboard/`.

## Documentation

- [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md) — business context, target definition, deliverables.
- [docs/DECISIONS_AND_OPEN_QUESTIONS.md](docs/DECISIONS_AND_OPEN_QUESTIONS.md) — approved decisions D1–D12 and deferred items.
- [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) — approved PostgreSQL Schema v1, lifecycle rules, ERD, volume estimates.
- [docs/DATA_PIPELINE.md](docs/DATA_PIPELINE.md) — generation, validation, snapshots, labels, features, splits.
- [docs/ML_SPEC.md](docs/ML_SPEC.md) — problem framing, evaluation, explainability.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — layers, stack, repository layout.
- [docs/ROADMAP.md](docs/ROADMAP.md) — phased plan and acceptance criteria.
- [docs/GLOSSARY.md](docs/GLOSSARY.md) — terminology.

## Current phase status

| Phase | Status |
|---|---|
| 0 — Specification and design review | Complete — schema, lifecycle, and decisions D1–D12 approved |
| 1 — Repository foundation | Complete — package, config, logging, tests, docs |
| 2 — PostgreSQL schema and migrations | Complete — migration `0001_schema_v1`, seed catalog, health check, Docker Compose, integration tests |
| 3 — Synthetic generation prototype | Next — 100–500 accounts, dynamic latent profiles, probabilistic churn, measured volume estimates |
| 4–10 — Full dataset, snapshots/labels, features, modeling, explainability, API/dashboard, polish | Planned |

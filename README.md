# ChurnGuard AI

**Project type:** Professional portfolio project  
**Fictional SaaS company:** InsightFlow (B2B SaaS Business Intelligence platform)  
**Domain:** Account-level churn prediction for B2B SaaS  
**Status:** Phase 3 (synthetic generation prototype, validation, PostgreSQL loader, measurement report) complete. Phase 4 (full 15,000-account dataset) is next.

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
- Dynamic latent behavior profiles + probabilistic churn hazard (no deterministic rule); calibrated in the Phase 3 prototype.

See [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) for Schema v1, [docs/PHASE3_PROTOTYPE_REPORT.md](docs/PHASE3_PROTOTYPE_REPORT.md) for the generator model and measured prototype results, and [docs/ROADMAP.md](docs/ROADMAP.md) for the phased plan.

## Quickstart (Windows PowerShell)

Prerequisites: Python 3.12+ and [uv](https://docs.astral.sh/uv/). Docker Desktop is optional (for the local PostgreSQL container).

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

## Synthetic data generation

```powershell
# Fast prototype: 500 accounts, 6 months. Generates, validates, measures, writes a report,
# and loads into PostgreSQL (replaces previously generated core/analytics rows atomically;
# plans/prices and provenance are preserved). Requires migrations + seed first.
uv run churnguard-generate --config config/generation.prototype.yaml --report reports/phase3_prototype_report.json

# Same generation without touching the database
uv run churnguard-generate --config config/generation.prototype.yaml --no-load

# 24-month calibration check (800 accounts, in memory only): 60-day churn prevalence + volume
uv run churnguard-generate --config config/generation.calibration.yaml --no-load --report reports/calibration_report.json

# Full-scale configuration (15,000 accounts, 24 months). NOT run yet — reserved for Phase 4.
uv run churnguard-generate --config config/generation.yaml
```

The generator uses a deterministic seed and configuration hash; the same inputs produce the same row content hash. It writes `meta.generation_runs` metadata (seed, config hash, generator version, row counts, config snapshot) on each load. See [docs/PHASE3_PROTOTYPE_REPORT.md](docs/PHASE3_PROTOTYPE_REPORT.md) for the model, measured timings, prevalence, overlap checks, and volume projections.

## Configuration

| Source | Purpose |
|---|---|
| `config/generation.yaml` | Full-run generation config: population, business mix, dynamic profile parameters/transitions, churn hazard, payments/dunning, reactivations, plan changes, label policy (15,000 accounts, 24 months). |
| `config/generation.prototype.yaml` | Inherits `generation.yaml` via `base:` and overrides to 500 accounts / 6 months. |
| `config/generation.calibration.yaml` | Inherits `generation.yaml` and overrides to 800 accounts / 24 months for the prevalence/volume calibration check. |
| `config/generation.example.yaml` | Reference copy kept in sync with `config/generation.yaml`. |
| `config/catalog.yaml` | InsightFlow plan catalog and baseline price book seeded into `core.plans` and `core.plan_prices`. |
| `.env` (git-ignored) | Local secrets. Copy from `.env.example`. `DATABASE_URL` wins; otherwise the URL is built from `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`. Optional: `LOG_LEVEL`, `LOG_JSON`. |

Configuration rules:

- Unknown YAML keys are rejected so typos fail loudly.
- A config can declare `base: <file>.yaml` to inherit and override another config relative to its own folder.
- Logging uses the standard library only: JSON lines to stderr by default (`LOG_JSON=true`), human-readable text when `false`.
- Never commit `.env`, credentials, or generated data/reports (`reports/` and `data/` are git-ignored).

## Run PostgreSQL integration tests

Integration tests require `TEST_DATABASE_URL` pointing at a **disposable** database whose name ends with `_test`. The suite refuses to run against any other database because it drops and recreates the ChurnGuard schemas.

```powershell
$env:TEST_DATABASE_URL = "postgresql+psycopg://churnguard_user:change_me_locally@localhost:5433/churnguard_test"
uv run pytest
```

The integration suite verifies the schema shape, indexes, exclusion constraints, key `CHECK`/`UNIQUE`/foreign-key rules, a full upgrade → downgrade → upgrade cycle on a temporary database, seed idempotency, health-check CLI, dataset loader atomicity/idempotency/sequence syncing, and the generation CLI end-to-end.

> Note: replace the placeholder password with your local password. On this machine the Docker container uses port 5433 because local PostgreSQL 18 uses 5432.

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
│   ├── generation.prototype.yaml
│   ├── generation.calibration.yaml
│   └── generation.example.yaml
├── data/                  # git-ignored outputs (raw, external, synthetic, processed)
├── reports/               # git-ignored generated JSON reports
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
│       ├── config/        # settings, generation YAML models/loader
│       ├── db/            # engine, health CLI, catalog/price models, seed CLI
│       ├── generation/    # records, generator, metrics, pipeline, CLI
│       ├── validation/    # business-rule and temporal dataset validator
│       └── ingestion/     # transactional batch PostgreSQL loader
└── tests/
    ├── conftest.py
    ├── unit/              # config, settings, logging, catalog, generator, metrics, validation
    └── integration/       # schema/constraints, migrations, seed, loader + CLI
```

Planned additions by phase: `src/churnguard/snapshots/`, `labeling/`, `features/`, `modeling/`, `explainability/`, `api/`, `dashboard/`.

## Documentation

- [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md) — business context, target definition, deliverables.
- [docs/DECISIONS_AND_OPEN_QUESTIONS.md](docs/DECISIONS_AND_OPEN_QUESTIONS.md) — approved decisions D1–D12 and deferred items.
- [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) — approved PostgreSQL Schema v1, lifecycle rules, ERD, volume estimates.
- [docs/PHASE3_PROTOTYPE_REPORT.md](docs/PHASE3_PROTOTYPE_REPORT.md) — generator model, measured prototype results, calibration, projections, limitations.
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
| 3 — Synthetic generation prototype | Complete — dynamic behavior/churn simulator, 15 validation corruption checks, measurement report, transactional loader, CLI; 500-account prototype loaded and 24-month calibration checked |
| 4 — Full synthetic dataset (15,000 accounts, 24 months) | Next — batched/streaming generation, PostgreSQL COPY optimization, full quality report |
| 5–10 — Snapshots/labels, features, modeling, explainability, API/dashboard, polish | Planned |

# Development Roadmap

Build in small, reviewable phases. Do not attempt all phases in one code-generation pass.

## Phase 0 — Specification and design review ✅ COMPLETE (approved 2026-12-16)
- Read all project documents.
- Identify inconsistencies and unresolved decisions.
- Propose final ERD and lifecycle definitions.
- Agree on data volume assumptions and initial scope.

**Acceptance:** user approves the schema and churn definition. *(Approved decisions D1–D12 are recorded in `docs/DECISIONS_AND_OPEN_QUESTIONS.md`; Schema v1 is in `docs/DATABASE_DESIGN.md`.)*

## Phase 1 — Repository foundation ✅ COMPLETE
- Python package structure (`src/churnguard`).
- Dependency management (`pyproject.toml`, `uv.lock`, dev extras).
- Configuration loading (Pydantic models + YAML loader for `config/generation.yaml`).
- Environment settings (`Settings`: `.env`/environment, database URL handling with masked logging).
- Standard-library structured logging (JSON or text).
- pytest setup, unit tests for config/settings/logging.
- `.gitignore`, basic documentation, updated decision and schema docs.

**Acceptance:** project installs, tests, lint, and type checks pass. *(Verified: 47 tests pass, Ruff clean, mypy clean.)*

## Phase 2 — PostgreSQL schema and migrations ✅ COMPLETE
- Schemas `meta`, `core`, `analytics` created by Alembic migration `0001_schema_v1` (explicit PostgreSQL DDL).
- Approved Schema v1 constraints, exclusion constraints (`btree_gist`), partial unique index, INCLUDE index, and query-pattern indexes.
- Alembic environment resolves the database URL from application settings (never stored in `alembic.ini`).
- Idempotent reference seeding (`churnguard-db-seed`) from `config/catalog.yaml`: 2 managed data sources, 3 plans, 6 prices; MRR formula tested.
- Database health check (`churnguard-db-health`) reports connectivity, PostgreSQL version, Alembic revision, and schemas.
- `docker-compose.yml` with a PostgreSQL 17 service (healthcheck, named volume, configurable port).
- Constraint and migration integration tests (28 constraint tests, full upgrade → downgrade → upgrade cycle, seed idempotency, health check).
- PostgreSQL integration test suite guarded by `TEST_DATABASE_URL` (database name must end with `_test`).

**Acceptance:** fresh database reaches head from migrations; constraints reject invalid data; seeding is idempotent. *(Verified against PostgreSQL 18.6: 100 tests pass, Ruff and mypy clean.)*

## Phase 3 — Synthetic generation prototype ✅ COMPLETE
- Implemented deterministic generator with dynamic latent behavior profiles (7 profiles, Markov transitions every 28 days, AR(1) engagement, weekday/month multipliers), probabilistic voluntary churn hazard, payment/dunning simulator, plan changes, support tickets, and linked reactivation subscriptions.
- Full-run configuration calibrated in `config/generation.yaml`; short `config/generation.prototype.yaml` (500 accounts, 6 months) and `config/generation.calibration.yaml` (800 accounts, 24 months) inherit via `base:`.
- 15-rule dataset validator plus 15 corruption tests (unit suite: 97 tests).
- Measurement report: row counts, events per active account-day, rolling 60-day churn proxy, univariate AUC overlap checks, full-scale projections.
- Transactional PostgreSQL loader with explicit IDs, identity-sequence sync, `meta.generation_runs` metadata, atomic rebuild, and missing-catalog error handling.
- `churnguard-generate` CLI (generate → validate → measure → report → load, `--no-load`, `--report`, `--json`).
- Prototype results: 500 accounts, 227,124 activity events, 5.06 events/active account-day, 4.29% rolling 60-day churn proxy, max single-feature |AUC| 0.622; loaded into Docker PostgreSQL 17 (12.35 s load, 30.3 MB activity table).
- 24-month calibration check: 800 accounts, 1.45M activity events, rolling 60-day churn prevalence **4.54%** vs 4.5% target; full-scale projection ≈ 27.1M activity events, ~4.77M active account-days.
- Details in `docs/PHASE3_PROTOTYPE_REPORT.md`.

**Acceptance:** same seed + config gives identical content hash; lifecycle invariants pass; volume/timing measured and projected; churn is learnable but not deterministic per single feature. *(Verified against Docker PostgreSQL 17.12: 145 tests pass; Ruff and mypy clean.)*

## Phase 4 — Full synthetic dataset
- Scale to 15,000 accounts and 24 months using the calibrated `config/generation.yaml`.
- Stream/chunk generation by account batch to avoid holding ~27M events in memory; write staging files or batches.
- Replace/complement row-wise `executemany` with PostgreSQL `COPY` for `activity_events` (and other large tables); measure load time and disk.
- Decide `activity_events` monthly range partitioning from measured volume/performance; add Alembic migration if justified.
- Record `meta.dataset_versions` for the full build (or link it in Phase 5).
- Generate full quality report: counts, distributions, churn prevalence by month/plan/size/cycle, reactivations, dunning/involuntary churn, data-quality checks.
- Confirm runtime and storage fit local machine (prototype load was ~12 s for 227k events via executemany; COPY should reduce the 27M-event load substantially).

**Acceptance:** full 15,000-account / 24-month dataset is reproducible from seed, loaded via batched/COPY transactions, row counts and churn statistics documented, referential integrity and business rules pass, no generated data committed, and load/runtime/disk measurements are recorded.

## Phase 5 — Snapshots and labels
- Monthly snapshots.
- 30/60/90-day features.
- 60-day future labels.
- Censoring logic.
- Temporal boundary tests.

**Acceptance:** leakage and censoring tests pass.

## Phase 6 — EDA and feature engineering
- Data quality report.
- Churn cohort analysis.
- Engagement and revenue analysis.
- Feature definitions and reproducible dataset export.

**Acceptance:** dataset is versioned and documented.

## Phase 7 — Modeling
- Baseline.
- Logistic Regression.
- Tree-based candidate.
- Temporal validation.
- Metrics and threshold analysis.

**Acceptance:** model comparison report with no random row split.

## Phase 8 — Explainability and segmentation
- Global and local explanations.
- SHAP if justified.
- Optional clustering.
- Business interpretation.

**Acceptance:** explanations are understandable and limitations are stated.

## Phase 9 — API and dashboard
- FastAPI prediction endpoints.
- Streamlit dashboard.
- Account risk ranking and explanation display.
- Analytics and filters.

**Acceptance:** local end-to-end demonstration works.

## Phase 10 — Tracking, packaging, and portfolio polish
- MLflow.
- Docker Compose.
- CI tests.
- Architecture diagrams.
- Model card / data card.
- Demo screenshots and LinkedIn write-up.

**Acceptance:** clean-clone setup works and project can be demonstrated confidently.

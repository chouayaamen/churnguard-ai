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

## Phase 3 — Synthetic generation prototype
- Generate a small sample first.
- Accounts, subscriptions, users, daily events, support, invoices.
- Reproducible seed and generation metadata.
- Batch loading.

**Acceptance:** sample generation is repeatable and validation passes.

## Phase 4 — Full synthetic dataset
- Scale to 15,000 accounts and 24 months.
- Tune event volume.
- Load PostgreSQL in batches.
- Generate quality reports.

**Acceptance:** counts, distributions, referential integrity, and business rules are documented.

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

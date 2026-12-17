# Development Roadmap — Final Status

All phases 0–10 are implemented and verified against Docker PostgreSQL 17.12 (164 tests pass; Ruff and mypy clean). Phase reports are in `docs/PHASE*_REPORT.md` and `docs/PHASE9_API_DASHBOARD.md`.

## Phase 0 — Specification and design review ✅ COMPLETE (approved 2026-12-16)
- Read all project documents, identified contradictions, proposed final ERD and lifecycle rules.
- **Acceptance:** approved decisions D1–D12 in `docs/DECISIONS_AND_OPEN_QUESTIONS.md` and Schema v1 in `docs/DATABASE_DESIGN.md`.

## Phase 1 — Repository foundation ✅ COMPLETE
- Python package (`src/churnguard`), `pyproject.toml`, `uv.lock`, Pydantic YAML config + `.env` settings, structured logging, pytest setup, tests, docs.
- **Acceptance:** editable install, tests, Ruff, mypy pass.

## Phase 2 — PostgreSQL schema and migrations ✅ COMPLETE
- Alembic migration `0001_schema_v1` with schemas `meta`, `core`, `analytics`, exclusion constraints (`btree_gist`), partial unique index, composite FK, INCLUDE index, query-pattern indexes.
- Idempotent seed (`churnguard-db-seed`) from `config/catalog.yaml`: 2 sources, 3 plans, 6 prices.
- Health check CLI, `docker-compose.yml` PostgreSQL service, integration tests (constraints, migrations up/down/up on temporary DB, seed, health CLI).
- **Acceptance:** verified.

## Phase 3 — Synthetic generation prototype ✅ COMPLETE
- Deterministic dynamic latent-profile + probabilistic hazard simulator, 15-rule validator, measurement report (events/active account-day, rolling 60-day churn proxy, univariate AUC overlap checks, projections), transactional PostgreSQL loader, `churnguard-generate` CLI.
- Prototype (500 accounts, 6 months): 227,124 activity events, 5.06 events/active account-day, 4.29% churn proxy, max single-feature |AUC| 0.622; loaded into PostgreSQL.
- Calibration (800 accounts, 24 months): 1.45M events, rolling 60-day churn prevalence 4.54% vs 4.5% target.
- Details: `docs/PHASE3_PROTOTYPE_REPORT.md`.

## Phase 4 — Full synthetic dataset ✅ COMPLETE
- Chunked pipeline (`--chunk-size 500`, 30 chunks) with deterministic continuing IDs, streaming chunk-size-independent content hash, per-chunk validation, per-chunk transactions, psycopg COPY fast path for `activity_events`, final `meta.generation_runs` + `meta.dataset_versions` records.
- Full run (15,000 accounts, 24 months): 27,916,080 activity events, 3,071 churn episodes (2,383 voluntary, 688 involuntary), 209 reactivations, 4.81M active account-days, 5.81 events/active account-day.
- Timings: generation 165.9 s, validation 34.0 s, load 903.7 s, total 1,103.6 s. Core data size ~3.64 GB.
- Details: `docs/PHASE4_FULL_DATASET_REPORT.md`.

## Phase 5 — Snapshots and labels ✅ COMPLETE
- Migration `0002_feature_set_v2` adds v2 feature columns.
- Transactional analytics builder (`churnguard-build-analytics`): `account_usage_daily` (4,493,137 rows), `churn_episodes` (3,071), month-end snapshots (163,333), labels (5,615 positive, 133,991 negative, 23,727 censored; 4.02% churn among labeled). Build 157.4 s.
- Tests verify every label against an independent D5 policy implementation, every snapshot feature against an independent as-of computation, idempotency, boundaries/censoring, and missing/unsupported parameter errors.
- Details: `docs/PHASE5_SNAPSHOTS_AND_LABELS_REPORT.md`.

## Phase 6 — EDA, feature engineering, dataset export, chronological splits ✅ COMPLETE
- `churnguard-export-dataset`: versioned Parquet files (`dataset_all`, `train`, `validation`, `test`), manifest with fingerprint/hashes/policy/features, EDA summary.
- Splits with 61-day embargo gaps: train 2023-02-28..2023-08-31 (20,986 rows), validation 2023-10-31..2024-02-29 (33,807), test 2024-04-30..2024-10-31 (70,506). Warm-up, embargo months, and censored rows excluded from modeling.
- Feature schema v2: 20 numeric + 4 categorical features; IDs/labels/snapshot date excluded; missing values documented.
- Details: `docs/PHASE6_EDA_AND_DATASET_REPORT.md`.

## Phase 7 — Modeling ✅ COMPLETE
- `churnguard-train`: Dummy prior, Logistic Regression, HistGradientBoosting; selection on validation PR-AUC; test evaluated once; validation-derived cost-optimal threshold and capacity reference; risk bands; monthly temporal stability; calibration; saved artifact/metadata/report/markdown.
- Selected HistGradientBoosting: validation ROC-AUC 0.7476 / PR-AUC 0.1193; test ROC-AUC 0.7484 / PR-AUC 0.1357 / Brier 0.0355 / precision 0.087 / recall 0.440 at threshold 0.0475; top-5% lift 3.71×.
- Honest limitation documented: HGB overfits training (train PR-AUC 0.649) and narrowly beats Logistic Regression on validation PR-AUC while Logistic has higher validation ROC-AUC/Brier.
- Details: `docs/PHASE7_MODELING_REPORT.md`, `docs/MODEL_CARD.md`.

## Phase 8 — Explainability and segmentation ✅ COMPLETE
- `churnguard-explain`: SHAP (TreeExplainer for HGB; exact linear SHAP for Logistic Regression), permutation importance, model-agnostic occlusion contributions, global/local reports, optional KMeans segmentation with usefulness rule.
- Top global features: days_to_renewal (dominant), events_30d, days_since_last_successful_payment, tenure/engagement, support/payment signals. Segmentation useful at k=2 (silhouette 0.456): 93.8% core segment churn 3.79%, 6.2% higher-risk segment churn 5.41%.
- Non-causal wording and limitations included throughout.
- Details: `docs/PHASE8_EXPLAINABILITY_REPORT.md`.

## Phase 9 — API and dashboard ✅ COMPLETE
- `churnguard-score` builds latest-snapshot scored table (12,138 accounts at 2024-12-31; high 2,348, medium 451, low 9,339).
- FastAPI endpoints for health, model info, ranked/filtered accounts, account detail, local explanations, analytics summary, hypothetical retention scenario; validation and 404 handling tested.
- Streamlit dashboard with KPIs, risk distribution, filters, account drill-down/explanation, scenario controls, breakdowns, disclaimers.
- Docker Compose `api` and `dashboard` services + `Dockerfile`.
- Details: `docs/PHASE9_API_DASHBOARD.md`.

## Phase 10 — Tracking, packaging, and portfolio polish ✅ COMPLETE (MLflow optional, not enabled)
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) with lint/format/type checks + unit/PostgreSQL integration tests.
- `Dockerfile`, full-stack `docker-compose.yml`, model card, data card, LinkedIn summary, architecture docs, phase reports, README.
- Reproducible artifact metadata/report JSON plus dataset fingerprint and seeds. MLflow tracking is documented as an optional enhancement and deliberately not installed to keep the dependency set lean.
- Demo screenshots were not captured headlessly; API/dashboard smoke tests and server startup verified.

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
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) with lint/format/type checks + unit/PostgreSQL integration tests + frontend build job.
- `Dockerfile` files (API and React frontend), full-stack `docker-compose.yml` (`postgres`, `api`, `frontend`), model card, data card, LinkedIn summary, architecture docs, phase reports, README.
- Reproducible artifact metadata/report JSON plus dataset fingerprint and seeds. MLflow tracking is documented as an optional enhancement and deliberately not installed to keep the dependency set lean.
- Demo screenshots were not captured headlessly; API/dashboard smoke tests and server startup verified.

## Phase 11 — React frontend v2 ✅ COMPLETE
- Replaced the default Streamlit-first experience with a custom **Vite + React + TypeScript + Tailwind CSS v4 + Recharts + TanStack Query** SPA (`frontend/`) using a light premium fintech design (bundled Inter/JetBrains Mono, navy/teal/risk palette, responsive sidebar layout, skeleton/error states, synthetic-data badges).
- **Revenue Command Center (`/`):** 5 KPI cards with prior-snapshot deltas, trend filters, 24-month stacked MRR-at-risk area chart, next-12-month renewal calendar, probability-bin × MRR-tier bubble matrix, segment risk charts/tables, Scenario Lab with 3×3 sensitivity grid and disclaimers.
- **Accounts (`/accounts`):** search/filter/sort/paginated table with risk pills, transparent priority score, renewal urgency, 30-day risk delta, top driver badge, CSV export.
- **Account 360 (`/accounts/:id`):** risk trend chart with decision threshold, engagement & billing trend chart/stat tiles, driver-contribution table/chart, plain-English summary, heuristic playbook, model context.
- **Model Lab (`/model`):** Performance (candidate comparison, test metrics, confusion matrix, calibration, monthly stability, threshold policy, risk bands, top-5% lift), interactive Threshold Lab (cost/capacity sliders with live precision/recall/contact/cost curves and cutoff comparisons), Explainability (SHAP + permutation + local SHAP/occlusion + segmentation), Data & Pipeline (lineage, 24-month split timeline, row counts, features, EDA), Limitations.
- **Backend extensions:** `churnguard-score` now writes full scored history (163,333 snapshots) and enriches the latest serving table with renewal date, priority score, 30-day risk delta, and top driver; new FastAPI endpoints for MRR-at-risk history, renewals, segments, risk-value matrix, account history, model reports/explain/dataset, and threshold analysis; CORS configured.
- **Verification:** 165 backend tests pass (Ruff/mypy clean); frontend strict TypeScript typecheck + Vite production build pass; live API + Vite dev server smoke-tested (HTTP 200) with the real full dataset; `frontend-build` CI job added.
- Details: `docs/FRONTEND.md`; frontend quickstart: `frontend/README.md`.

## Phase 12 — Model quality, monitoring, and retention product round → COMPLETE

- **Model regularization and calibration decision:** tuned Logistic Regression (`C=100`) and regularized HistGradientBoosting (`max_iter=200`, `learning_rate=0.04`, `max_leaf_nodes=7`, `min_samples_leaf=200`, `l2_regularization=10.0`). The HGB train/validation PR-AUC gap narrowed from 0.649 vs 0.119 to 0.228 vs 0.135; validation PR-AUC rose to 0.135 (Logistic 0.122), test ROC-AUC 0.765 / PR-AUC 0.160 / Brier 0.0349. Post-hoc isotonic/Platt calibration was evaluated on validation and intentionally **not** applied (validation-fitted isotonic degraded test PR-AUC); probabilities remain ranking signals. Selection rule unchanged: validation PR-AUC; test split not used to override it.
- **Threshold and risk-band policy:** cost-optimal threshold moved to 0.056062 (validation contact rate 22.0%; test precision 0.094 / recall 0.514 / predicted-positive rate 21.1%); capacity top-5% threshold 0.109525; medium-band lower cutoff uses the 60th validation quantile (0.051796) so the medium band remains informative. Test risk-band churn rates: low 2.22%, medium 5.95%, high 9.38%. Top-5% ranking lift 4.22×.
- **Rolling-origin walk-forward backtest:** 7 monthly folds over the test period, each retraining a fresh pipeline clone on observed history up to 61 days before the test month and scoring with the fixed threshold. Mean ROC-AUC 0.799, PR-AUC 0.198, Brier 0.0339, precision 0.099, recall 0.622. Reported in `reports/modeling_report.json`, `models/metadata.json`, the Phase 7 report, and Model Lab.
- **Backend analytics:** new `GET /analytics/risk-movers` (largest 30-day probability increases/decreases with previous/current probability), `GET /analytics/cohorts` (quarterly first-observed cohort × month-index observed churn heatmap with minimum-25-row cell suppression), and `GET /model/drift` (PSI feature drift, score drift, risk-band share shift, monthly score/observed-churn series). Model artifact, explainability report, and scored serving/history tables were regenerated with the regularized model.
- **Frontend v2.1:** Revenue Command Center adds Biggest 30-Day Risk Movers and clickable segment table rows; Accounts Explorer accepts URL filter parameters for drill-downs; new **Retention & Cohorts** page (`/cohorts`) with cohort churn heatmap and summary; Model Lab adds rolling-origin backtest card in Performance, new **Monitoring & Drift** tab, and updated honest limitation text; route-level lazy loading via `React.lazy` + `Suspense` (entry bundle ~319 kB / ~101 kB gzipped plus shared Recharts chunk).
- **Engineering polish:** added MIT `LICENSE`, new backend endpoint assertions in the ML/serving test suite (165 tests still pass), updated README/FRONTEND/MODEL_CARD/PHASE9/LinkedIn docs. Live-deployment, Playwright screenshots, and demo video remain optional future launch polish.

## Phase 13 — Signal redesign, marketing website, and application workspace (implemented in working tree, 2026-12; not yet committed/deployed)

- **Signal design system:** semantic `--av-*` app tokens + `--mk-*` marketing tokens, Inter Variable + JetBrains Mono, Light/Dark/System themes, table density preference, accessible primitives (buttons, inputs/selects, ARIA tabs, dialogs/drawers with focus trap, toasts, skeletons, error/empty states), CSS-variable charts, reduced-motion support.
- **Marketing website at `/`:** Home, Product, `/model-and-data`, About, Updates, `/demo` redirect; interactive bento dialogs, accessible proof-metric tabs, real product screenshots, honest claims, mobile navigation sheet, simplified footer.
- **Workspace under `/app`:** Revenue Command Center, Accounts Explorer, Account 360, Retention & Cohorts, Model Lab, Ask Averta, workspace 404; collapsible sidebar, 56 px topbar, command palette, preferences popover, preset views, snapshot chip.
- **Backend additions:** `/accounts` filtered-set `aggregates`; `GET /accounts/export.csv` streaming filtered CSV; `/app/*` SPA serving and HTML-only legacy redirects preserving query strings; SPA HTML never cached.
- **Applications details:** URL-addressable filters/sort/pagination, quick-view drawer with prev/next, read-only bulk actions (copy IDs, export selected), server-streamed filtered CSV, Account 360 tabbed record workspace with sortable drivers and risk timeline, cohort month-range + accessible heatmap details, Model Lab URL tabs/params, Ask Averta session persistence + contextual account flow, OpenUI account links under `/app/accounts`.
- **Quality:** Playwright + axe added; 43 E2E tests (journeys, URL round-trips, CSV downloads, redirects, cold-cache deep links, responsive overflow matrix at 360-1440 px, axe accessibility on 16 routes + dark theme). Backend unit tests for aggregates/export (117 unit tests pass locally; 172 collected incl. PostgreSQL integration for CI).
- **Docs:** README, frontend README, docs/FRONTEND, architecture/API/hosting/OpenUI notes, IMPLEMENTATION_STATUS.md, fresh v3 screenshots, and the five blueprint documents under docs/product, docs/design, docs/architecture.

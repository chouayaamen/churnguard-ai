<img src="frontend/public/favicon.svg" width="56" height="56" align="right" alt="Averta logo" />

# Averta

**The churn-risk briefing workspace for B2B SaaS revenue and customer-success teams.**

**Live demo:** [https://averta-demo.onrender.com](https://averta-demo.onrender.com) — read-only synthetic demo on Render's free tier (may take ~30-60 s to wake after idle).

**Formerly ChurnGuard AI.** The product name, UI, API title, and docs use **Averta**; internal identifiers — the Python package (`churnguard`), CLI commands (`churnguard-*`), environment variables (`CHURN_GUARD_*`), Docker container names, and the GitHub repository URL — keep their original names.

**Project type:** Professional portfolio project · **Fictional SaaS company:** InsightFlow (B2B SaaS Business Intelligence platform) · **Domain:** Account-level 60-day churn prediction and retention intelligence · **License:** MIT

**Status:** Complete redesign implemented on top of the original ML/data platform: Signal design system, public marketing website at `/`, the read-only workspace under `/app`, all six application surfaces rebuilt, backend aggregates + streaming CSV export, and automated Playwright/axe quality gates. **172 backend tests collected** (117 unit tests pass locally; the PostgreSQL integration tests run in CI), Ruff/mypy clean, frontend typecheck/build pass, and **43 Playwright E2E tests pass** (journeys, URL state, CSV, deep links, responsive overflow matrix at 360-1440 px, axe accessibility on 16 routes + dark theme). Nothing has been committed, pushed, or deployed from this working session — see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

> **Synthetic data only.** InsightFlow is fictional. Every account, user, event, invoice, and outcome is generated with Python, Faker, and NumPy (seed 42). Risk scores, drivers, playbooks, and scenarios describe model associations or hypothetical arithmetic — not causal effects or guaranteed outcomes.

---

## What Averta does

1. **Generates** a longitudinal synthetic B2B SaaS dataset — 15,000 accounts, 24 months, 27.9M activity events, invoices, payment retries, support tickets, plan changes, and churn episodes — deterministically.
2. **Loads** normalized operational data into PostgreSQL 17 (`meta`, `core`, `analytics`) with Alembic migrations, constraints, provenance, and dataset versions.
3. **Builds** leakage-safe monthly account snapshots and 60-day churn labels with right-censoring and effective-churn semantics.
4. **Exports** versioned chronological train/validation/test Parquet datasets with a 61-day embargo between splits.
5. **Trains** Dummy prior, Logistic Regression, and regularized HistGradientBoosting models; selects on validation PR-AUC; evaluates once on test; runs a 7-fold rolling-origin backtest; chooses validation-derived thresholds using illustrative costs and a capacity reference.
6. **Explains** predictions with SHAP, permutation importance, and model-agnostic baseline-replacement (occlusion) contributions, and monitors drift with Population Stability Index (PSI).
7. **Serves** a read-only decision-support workspace through FastAPI + a React SPA: Revenue Command Center, Accounts Explorer, Account 360, Retention & Cohorts, Model Lab, and Ask Averta.
8. **Tells the story** through a public marketing website (Home, Product, Model & data, About, Updates) built on the same design system and real snapshot metrics.
9. **Adds Ask Averta** — a grounded OpenUI generative-UI analyst. OpenUI Gateway streams OpenUI Lang validated against an allowlisted component library; without an API key, deterministic demo templates answer from the real analytics snapshot.

---

## Product surfaces & routes

### Marketing website (public)

| Route | Page |
|---|---|
| `/` | Home — hero, problem, interactive product bento, real proof metrics, Ask Averta highlight, architecture band, honest-by-design, final CTA |
| `/product` | Product overview — five capability sections with real app screenshots and deep links |
| `/model-and-data` | Model & data — architecture, splits, metrics, thresholds, explainability, backtest/drift, synthetic data and limits |
| `/about` | About Averta — project context, stack, synthetic data, open source, local run steps |
| `/updates` | Static "What's new" milestones |
| `/demo` | Redirect to `/app` |

### Application workspace (read-only)

| Route | Surface | Highlights |
|---|---|---|
| `/app` | **Revenue Command Center** | KPI strip, 24-month MRR-at-risk trend with URL-synced filters, 12-month renewal calendar, risk × value matrix, rising/falling risk movers, segment breakdown with drill-downs, hypothetical Scenario Lab |
| `/app/accounts` | **Accounts Explorer** | Server-side search/filter/sort/pagination, risk tabs with counts, preset views, active filter chips, quick-view drawer with prev/next, read-only bulk actions (copy IDs, export selected), server-streamed CSV of the full filtered set; every filter/sort/page lives in the URL |
| `/app/accounts/:accountId` | **Account 360** | Sticky header, five KPI cards, URL-addressable tabs (Overview, Drivers, Signals, Playbook, Context), risk trend, risk history timeline, sortable driver table, why-now summary, suggested playbook, Ask Averta context link |
| `/app/cohorts` | **Retention & Cohorts** | Observed 60-day churn heatmap with censoring and small-cell suppression, selectable 3-24 month window in the URL, accessible cell details, summary table, latest cohort tile |
| `/app/model` | **Model Lab** | URL tabs: Performance, Threshold Lab, Explainability, Monitoring & Drift, Data & Pipeline, Limitations; Threshold sliders and explain account also URL-addressable |
| `/app/assistant` | **Ask Averta** | SSE-streamed OpenUI answers, suggestions, session persistence, Stop/Clear, demo mode without a key, contextual account flow via `?account=ID` |
| `/app/*` | Application 404 | Friendly not-found screen inside the workspace shell |

### Developer / API surface (root, unchanged contracts + additive endpoints)

- `/health`, `/model/info`
- `/accounts` — filters `risk_band`, `plan`, `company_size`, `billing_cycle`, `min_probability`, `search`; sorts `priority_desc`, `probability_desc`, `probability_asc`, `mrr_desc`, `renewal_asc`, `risk_rank_asc`; `limit` 1-200, `offset` ≥ 0. **New additive field:** `aggregates` for the full filtered set (`total_mrr`, `mean_churn_probability`, `high_risk_accounts`, `medium_risk_accounts`, `low_risk_accounts`, `high_risk_mrr`).
- **New:** `GET /accounts/export.csv` — same filters + `sort`; streams every matching account as CSV (`Content-Disposition: attachment; filename="averta_accounts_2024-12-31.csv"`).
- `/accounts/{id}`, `/accounts/{id}/history`, `/accounts/{id}/explanation?top_n=8`
- `/analytics/summary`, `/analytics/mrr-at-risk-history`, `/analytics/renewals`, `/analytics/segments`, `/analytics/risk-value-matrix`, `/analytics/risk-movers`, `/analytics/cohorts`, `/analytics/retention-scenario`
- `/model/report`, `/model/explain`, `/model/dataset`, `/model/threshold-analysis`, `/model/drift`
- `/assistant/status`, `POST /assistant/ask`, `POST /assistant/ask/stream`
- `/docs`, `/redoc`, `/openapi.json`

**Legacy HTML redirects:** browser navigations to `/accounts`, `/accounts/:id`, `/cohorts`, `/model`, `/assistant` return `302` to `/app/...` preserving the query string (and `/demo` → `/app`). API JSON requests are never redirected. SPA HTML is served with `Cache-Control: no-store` and `Vary: Accept`; the SPA also calls API endpoints with `cache: "no-store"`.

---

## Screenshots (Signal redesign, snapshot 2024-12-31)

Fresh captures live in `docs/screenshots/v3-*.png` and `frontend/public/screenshots/*.png` (used by the marketing site).

| | |
|---|---|
| **Marketing home** — hero, real product window, proof metrics<br>![Marketing home](docs/screenshots/v3-marketing-home.png) | **Revenue Command Center (dark)** — KPI strip, MRR at risk, Scenario Lab<br>![Overview dark](docs/screenshots/v3-overview-dark.png) |
| **Accounts workspace** — filters, dense table, risk pills, quick view, CSV<br>![Accounts](docs/screenshots/v3-accounts-light.png) | **Account 360** — risk trend, drivers, signals, playbook, context<br>![Account 360](docs/screenshots/v3-account-light.png) |
| **Retention & Cohorts** — observed churn heatmap with suppression and censoring<br>![Cohorts](docs/screenshots/v3-cohorts-light.png) | **Model Lab · Threshold Lab** — cost/capacity controls + precision/recall/cost curves<br>![Threshold Lab](docs/screenshots/v3-model-threshold-light.png) |
| **Model Lab · Explainability** — global SHAP/permutation + local explanations<br>![Explainability](docs/screenshots/v3-model-explainability-light.png) | **Ask Averta** — deterministic demo-template OpenUI answer (no API key)<br>![Ask Averta](docs/screenshots/v3-assistant-light.png) |

Additional fresh captures: `v3-overview-light.png`, `v3-account-drivers-light.png`, `v3-model-performance-light.png`, `v3-model-drift-light.png`, `v3-marketing-product.png`, `v3-marketing-model-data.png`. The original v2 captures (`01_...` through `12_...`) are kept as history.

---

## Architecture at a glance

```text
Averta (single origin / single-container demo)
├─ /                         Marketing SPA routes (Home, Product, Model & data, About, Updates, /demo → /app)
├─ /app, /app/*             Read-only React workspace (Overview, Accounts, Account 360, Cohorts, Model Lab, Ask Averta)
├─ /docs, /redoc, /openapi.json
├─ /accounts, /analytics/*, /model/*, /assistant/*, /health   FastAPI JSON/SSE API
└─ 302 redirects            HTML navigations for legacy SPA paths → /app/...
```

- **Frontend:** React 19, TypeScript 7, Vite 8, React Router 7 (`useTransitions={false}` to keep URL/UI in sync with lazy routes), TanStack Query 5, Tailwind CSS v4, Recharts 3, `@openuidev/react-lang`, lucide-react, zod, Inter Variable + JetBrains Mono Variable. Marketing Home + app shell are in the entry bundle (~122 kB gzipped); secondary marketing pages and all chart/assistant routes are lazy-loaded.
- **Design system ("Signal" · Iris palette):** semantic tokens `--av-*` (light neutral workspace / near-black dark), `--mk-*` (ink + paper marketing), single violet accent `#7c3aed` / `#a78bfa`, rose/amber/slate risk semantics (no green; low risk is slate `#64748b` / `#94a3b8`), 8 px action geometry, 12 px cards, 16 px dialogs, 20 px product window, Light/Dark/System themes + table density in Preferences (`localStorage` keys `averta-theme`, `averta-density`, `averta-sidebar`), reduced-motion support.
- **Backend:** FastAPI + Uvicorn serving precomputed artifacts from `deploy/demo_artifacts/` (no database in the serving path); full pipeline uses PostgreSQL 17, SQLAlchemy 2, Alembic, Parquet/joblib artifacts.
- **Assistant:** OpenUI Gateway (`THESYS_API_KEY`, `OPENUI_MODEL`) with deterministic demo templates when no key is configured. Contextual account questions use the existing `?account=ID` flow appending the account context to the question client-side (no breaking API change).

Detailed docs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/FRONTEND.md](docs/FRONTEND.md), [docs/OPENUI.md](docs/OPENUI.md), [Product Vision](docs/product/PRODUCT_VISION.md), [Information Architecture](docs/product/INFORMATION_ARCHITECTURE.md), [Design System](docs/design/DESIGN_SYSTEM.md), [Reference Decisions](docs/design/REFERENCE_DECISIONS.md), [Implementation Roadmap](docs/architecture/IMPLEMENTATION_ROADMAP.md), [Implementation Status](IMPLEMENTATION_STATUS.md).

---

## Quickstart (Windows PowerShell)

Prerequisites: Python 3.12+ and [uv](https://docs.astral.sh/uv/). Docker Desktop is optional; on the original development machine PostgreSQL 17 runs in Docker on port **5433** because local PostgreSQL 18 uses port 5432.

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
uv run churnguard-generate --config config/generation.yaml --chunk-size 500 --report reports/phase4_full_report.json
uv run churnguard-build-analytics --json
uv run churnguard-export-dataset --json
uv run churnguard-train --json
uv run churnguard-explain --json
uv run churnguard-score --json
```

See the phase reports in `docs/` for timings and validation details.

### Run the API and React frontend

**One-command local start (recommended):**

```powershell
.\scripts\start_app.ps1   # or double-click scripts\start_app.bat
```

It starts the FastAPI server on port 8000 and the Vite frontend on port 5173, waits for both, and opens http://localhost:5173. Logs go to `%LOCALAPPDATA%\Temp\opencode\churnguard_*.log`.

Manual two-terminal start:

```powershell
# Terminal 1 — FastAPI (interactive docs at http://127.0.0.1:8000/docs)
uv run uvicorn churnguard.api.main:app --port 8000

# Terminal 2 — React frontend
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** for the marketing home, or **http://localhost:5173/app** for the workspace. Legacy paths such as `/accounts`, `/accounts/:id`, `/cohorts`, `/model`, and `/assistant` redirect to `/app/...` on the server build (and via client-side redirects in Vite dev).

### Environment variables

| Variable | Purpose |
|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT`, `DATABASE_URL` | Local PostgreSQL pipeline |
| `CHURN_GUARD_SCORED_PATH`, `CHURN_GUARD_MODEL_PATH`, `CHURN_GUARD_DATASET_DIR`, `CHURN_GUARD_MODELING_REPORT`, `CHURN_GUARD_EXPLAINABILITY_REPORT` | Serving artifact paths (defaults under `data/`, `models/`, `reports/`) |
| `CHURN_GUARD_CORS_ORIGINS` | Comma-separated CORS origins |
| `AVERTA_STATIC_DIR` | Built SPA directory for same-origin serving (default `frontend/dist` when present) |
| `VITE_API_BASE_URL` | Frontend API base: unset (`http://127.0.0.1:8000` in dev / same origin in prod), `same-origin`, or a full URL |
| `THESYS_API_KEY`, `OPENUI_MODEL` | OpenUI Gateway live assistant (default `google/gemini-4-hydrogen-free`). Without a key, Ask Averta uses demo templates. |
| `AVERTA_LLM_API_KEY`, `AVERTA_LLM_BASE_URL`, `AVERTA_LLM_MODEL` | Advanced override for a custom OpenAI-compatible endpoint |

Never commit a populated `.env`; `.env` is gitignored and no secrets are required for the demo or automated tests.

---

## Testing & quality

```powershell
# Backend
uv run pytest tests/unit                  # 117 unit tests (local run)
uv run pytest -m "not integration"        # unit only via marker
$env:TEST_DATABASE_URL = "postgresql+psycopg://churnguard_user:change_me_locally@localhost:5433/churnguard_test"
uv run pytest                             # all 172 collected tests incl. PostgreSQL integration (CI)
uv run ruff check .
uv run ruff format --check .
uv run mypy src tests

# Frontend
cd frontend
npm run typecheck
npm run build
npx playwright install chromium           # first run only
npm run test:e2e                          # 43 Playwright tests: E2E, URL state, CSV, redirects, responsive overflow matrix, axe a11y, dark theme
```

- E2E tests use a deterministic local server (`frontend/e2e/serve.mjs`, port 3100) serving the built SPA + demo artifacts with live-LLM env vars blanked, so no network, API key, or database is required.
- CI (`.github/workflows/ci.yml`) has three jobs: `quality-and-tests` (Ruff, format, mypy, pytest with PostgreSQL 17 service), `frontend-build` (typecheck + production build), and `e2e` (Python runtime + Playwright Chromium + full E2E/axe/overflow suite; uploads reports on failure).

### Local demo container

```powershell
docker build -f Dockerfile.deploy -t averta-demo .
docker run --rm -p 7860:7860 averta-demo
# http://localhost:7860/ (marketing) · http://localhost:7860/app (workspace)
```

The single container uses the committed ~9 MB synthetic snapshot in `deploy/demo_artifacts/`; no database or secrets are needed. See [docs/HOSTING.md](docs/HOSTING.md) for Render Blueprint and alternative hosts. **Nothing was pushed or deployed during the redesign session.**

---

## Key results (full synthetic dataset, seed 42)

| Metric | Result |
|---|---|
| Synthetic core rows | 15,000 accounts · 163,105 users · 15,209 subscriptions · 105,994 periods/invoices · 112,233 lifecycle events · **27,916,080 activity events** · 35,365 support tickets · 116,126 payment attempts |
| Churn episodes (24 months) | 3,071 (2,383 voluntary, 688 involuntary); 209 reactivations; 47 accounts with >1 episode |
| Snapshots / labels | 163,333 month-end snapshots: 5,615 positive, 133,991 negative, 23,727 censored; 4.02% churn among labeled |
| Modeling splits (rows / churn) | train 20,986 / 4.06%; validation 33,807 / 3.83%; test 70,506 / 3.84% |
| Selected model | Regularized HistGradientBoostingClassifier (validation PR-AUC **0.1350** vs Logistic 0.1223, Dummy 0.0383) |
| Test performance | ROC-AUC **0.765**, PR-AUC **0.160** (3.84% base), Brier 0.0349, precision 0.094 / recall 0.514 at validation threshold; top-5% risk ranking lifts churn capture **4.22×** |
| Rolling-origin backtest | 7 monthly walk-forward folds (61-day embargo, retrained each fold): mean ROC-AUC **0.799**, mean PR-AUC **0.198**, mean Brier 0.0339 |
| Threshold policy (illustrative) | Cost-optimal threshold 0.0561 (test recall 0.514, precision 0.094, 21.1% contact rate); capacity top-5% threshold 0.1095; bands: low < 0.0518 ≤ medium < 0.0561 ≤ high |
| Serving (snapshot 2024-12-31) | 12,138 scored accounts; 2,703 high risk (22.3%, $562,437 MRR exposure); 425 medium risk; 9,010 low risk; total MRR $3.53M |
| Drift | Score PSI 0.101 (moderate); strongest feature drift `tenure_days` 1.66 as the synthetic panel matures (offline diagnostic) |

---

## Documentation

- **Blueprints:** [Product Vision](docs/product/PRODUCT_VISION.md) · [Information Architecture](docs/product/INFORMATION_ARCHITECTURE.md) · [Design System](docs/design/DESIGN_SYSTEM.md) · [Reference Decisions](docs/design/REFERENCE_DECISIONS.md) · [Implementation Roadmap](docs/architecture/IMPLEMENTATION_ROADMAP.md)
- **Status:** [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) — phases, files changed, tests run, known issues, next steps
- **Engineering:** [ARCHITECTURE.md](docs/ARCHITECTURE.md) · [DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) · [FRONTEND.md](docs/FRONTEND.md) · [OPENUI.md](docs/OPENUI.md) · [HOSTING.md](docs/HOSTING.md) · [PHASE9_API_DASHBOARD.md](docs/PHASE9_API_DASHBOARD.md) · [ROADMAP.md](docs/ROADMAP.md)
- **Model & data:** [MODEL_CARD.md](docs/MODEL_CARD.md) · [DATA_CARD.md](docs/DATA_CARD.md) · [DECISIONS_AND_OPEN_QUESTIONS.md](docs/DECISIONS_AND_OPEN_QUESTIONS.md) · [GLOSSARY.md](docs/GLOSSARY.md)
- **Phase reports:** `docs/PHASE3_...` through `docs/PHASE8_...` (generation, loading, snapshots/labels, EDA, modeling, explainability)

---

## License & disclaimer

MIT License — see [LICENSE](LICENSE). All company, user, and behavioral records are synthetic. Averta is a read-only decision-support demonstration, not a production risk engine, CRM, or financial system.

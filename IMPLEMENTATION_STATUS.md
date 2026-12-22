# Averta Redesign - Implementation Status

**Last updated:** 2026-12-22
**Blueprint:** `docs/product/*`, `docs/design/*`, `docs/architecture/IMPLEMENTATION_ROADMAP.md`
**Deployment status:** committed as `2019691` ("Redesign Averta with Signal design system, marketing site, and /app workspace"), pushed to `origin/main`, auto-deployed by Render, and verified live at https://averta-demo.onrender.com on 2026-12-22.
**Preservation rules honored:** pre-existing uncommitted work was preserved and extended; legacy Streamlit dashboard and ML artifacts were not modified; demo data remains synthetic snapshot `2024-12-31`; `.env`, `frontend/dist`, node_modules, and Playwright artifacts were not committed.

## 1. Phase summary

| Phase | Status | Outcome |
|---|---|---|
| 0 - Hardening & test harness | **Complete** | WIP deep-link fix preserved + routing/caching finalized; 390 px overflow fixed; URL-state sync; ARIA tabs/labels; duplicate assistant suggestions removed; Playwright + axe + deterministic local server + CI e2e job added |
| 1 - Tokens & primitives | **Complete** | Signal tokens (`--av-*`, `--mk-*`), Light/Dark/System themes + density, typography floors, Button/Input/Select/Tabs/Dialog/Drawer/Toast/Skeleton/Error/Empty/InfoNote/RangeField/KpiCard etc., chart primitives, OpenUI restyled via tokens + `/app/accounts` links |
| 2 - Routing & app shell | **Complete** | `/` marketing + `/app/*` workspace, legacy HTML redirects (query-preserving), sidebar/rail/drawer, topbar/breadcrumbs/snapshot chip, command palette, preferences popover, landing v0 elevated to full Home |
| 3 - Accounts Explorer | **Complete** | Dense URL-driven table, search/filters/sort/pagination, preset views, chips, quick-view drawer with prev/next, read-only bulk bar, copy IDs, filtered server CSV + selected CSV, empty state |
| 4 - Account 360 | **Complete** | Sticky header, 5 KPIs, URL tabs Overview/Drivers/Signals/Playbook/Context, risk trend, timeline, sortable driver table, why-now, playbook, Ask Averta context link, invalid/404 states, return-to-list query preserved |
| 5 - Overview & Cohorts | **Complete** | Actionable KPI strip, filtered MRR-at-risk trend, renewals, movers, risk × value matrix, segment breakdown with drill-downs, URL-synced Scenario Lab; cohort month-range selector, accessible heatmap cells/details, summary, latest cohort, worklist link |
| 6 - Model Lab | **Complete** | URL tabs (`performance\|threshold\|explainability\|drift\|data\|limitations`), Performance cards/tables/backtest, Threshold Lab URL params + API + reset + copy link, Explainability account param, Drift, Data & Pipeline, Limitations |
| 7 - Ask Averta | **Complete (page + contextual flow)** | Demo/live status, single suggestion set, SSE streaming, OpenUI rendering, Clear/Stop, session persistence, `?account=ID` context chip + auto-context questions, info cards. Dockable everywhere-drawer deferred (deliberate scope decision) |
| 8 - Marketing website | **Complete** | Home, Product, `/model-and-data`, About, Updates, marketing 404, `/demo` redirect; real fresh screenshots, original pulse artwork, bento dialogs, accessible proof-stat tabs, mobile sheet, simplified footer |
| 9 - QA, docs & launch readiness | **Complete for working tree** | Typecheck/build, 117 backend unit tests, Ruff/mypy/format, 43 Playwright tests incl. responsive matrix at 6 widths + axe on 16 routes + dark theme; README/docs/frontend README/screenshots/status updated. Deployment intentionally not performed |

**Current phase:** **Complete and deployed.** Commit `2019691` is on `origin/main`; Render built and released it; live smoke checks pass. GitHub Actions CI was `in_progress` when checked during the deploy; see the repository Actions tab for final status.

**Live deployment verification (2026-12-22):** root HTML title is now "Averta - Churn risk briefing workspace"; `GET /accounts?limit=1` returns the new `aggregates`; Playwright live smoke passed for marketing Home, Product, Model & data, About, workspace Overview KPIs, cold deep link `/app/accounts/12136`, clean "Account not found" state for `/app/accounts/999999`, legacy `/accounts?risk_band=high&sort=priority_desc` redirect, Accounts search + CSV download, Ask Averta demo answer with "Demo templates · no API key", and no horizontal overflow across 9 routes at 390 px.

## 2. Implemented features

### Backend / API
- `src/churnguard/api/main.py`
  - SPA shell serving for marketing routes (`/`, `/product`, `/model-and-data`, `/about`, `/updates`) and `/app`, `/app/*` with `Cache-Control: no-store`, `Vary: Accept`.
  - HTML-only legacy redirects: `/accounts`, `/accounts/:id`, `/cohorts`, `/model`, `/assistant` → `/app/...` preserving query string; `/demo` → `/app`; JSON API requests are never redirected.
  - New `GET /accounts/export.csv` streaming every filtered/sorted account (header always emitted, including empty results; `Content-Disposition: attachment; filename="averta_accounts_<snapshot>.csv"`).
  - Existing root API paths and contracts preserved.
- `src/churnguard/api/service.py`
  - Shared `_ordered_accounts` for list + export.
  - Additive `aggregates` in `GET /accounts` (`total_mrr`, `mean_churn_probability`, `high_risk_accounts`, `medium_risk_accounts`, `low_risk_accounts`, `high_risk_mrr`; zeroed/`null` for empty set).
  - `iter_account_exports` yields summaries for CSV export.
- `tests/unit/test_ml_serving.py`: static/routing/redirect/header tests updated; new `test_accounts_aggregates_and_filtered_csv_export` (aggregate consistency, pagination sum check, filters, empty result, CSV order/filter, empty CSV header).

### Frontend foundation
- `frontend/src/index.css` — full Signal token system (light/dark app tokens, marketing ink/paper tokens, contrast-safe heatmap levels, legacy aliases for OpenUI/chart compatibility), typography utilities, component classes inside `@layer components`, animations, reduced-motion rules.
- `frontend/src/lib/theme.ts` — Light/Dark/System resolution, pre-paint-compatible `averta-theme`, OS media listener fix, density helpers (`averta-density`).
- `frontend/src/lib/format.ts` — clean formatting utilities (fixed mojibake symbols), humanized feature labels, CSV helper.
- `frontend/src/lib/api.ts` — preserved `no-store` fetch hardening + friendly non-JSON errors; added `apiUrl`, `exportAccountsCsv`, `AccountsAggregates` type.
- `frontend/src/lib/marketingFacts.ts` — single source of truth for static marketing numbers (snapshot 2024-12-31).
- `frontend/src/lib/navigation.ts`, `usePageMeta.ts`.
- `frontend/src/components/ui.tsx` — accessible primitives: Button, IconButton, Badge, RiskPill, DeltaChip, Card, SectionHeading, KpiCard, StatTile, Skeleton, LoadingCards, ErrorState, EmptyState, InfoNote, SelectField, RangeField, Tabs (ARIA + arrows; `panels` controls `aria-controls`), Dialog, Drawer (focus trap/Esc/scroll lock), ToastProvider/useToast, PageHeader, Spinner.
- `frontend/src/components/charts.tsx` — 13 shared Recharts primitives with CSS-variable colors, tables/tooltips.
- `frontend/src/components/CohortHeatmap.tsx` — contrast-safe 5-level heat scale, accessible interactive cells, live detail region.
- `frontend/src/components/Shell.tsx` — AppShell sidebar/rail/drawer, workspace status, topbar/breadcrumbs/snapshot chip, command palette (Ctrl/Cmd+K, `/`, live account ID search, views, actions), preferences popover.
- `frontend/src/components/MarketingLayout.tsx`, `MarketingBits.tsx` — marketing header/footer/mobile sheet, ProductWindow, SignalArtwork, CheckList, MarketingCta, section heads.
- `frontend/src/lib/openuiLibrary.tsx` — allowlisted schemas unchanged; account links now `/app/accounts/:id`; scroll wrappers keyboard-focusable; tokens inherit Signal styling.
- `frontend/src/App.tsx`, `main.tsx`, `index.html` — routes, lazy app + secondary marketing pages, `useTransitions={false}` to fix URL/UI desync with React 19.3 lazy routes, theme pre-paint script, title/meta.

### Application pages
- `RevenueCommandCenter.tsx`, `AccountsExplorer.tsx`, `AccountDetail.tsx`, `Cohorts.tsx`, `ModelLab.tsx`, `Assistant.tsx`, `AppNotFound.tsx` — all rebuilt with URL-synchronized state, loading/error/empty states, responsive internal-scroll tables, accessible tabs/dialogs/drawers, real API data.

### Marketing pages
- `pages/marketing/Home.tsx`, `Product.tsx`, `ModelData.tsx`, `About.tsx`, `Updates.tsx`, `MarketingNotFound.tsx` — full marketing site with real proof metrics, screenshots, bento dialogs, proof tabs, architecture band, honest-by-design, limits, local setup, etc.

### Test infrastructure & CI
- `frontend/playwright.config.ts`, `frontend/e2e/serve.mjs`, `frontend/e2e/helpers.ts`, five spec files (`marketing-and-routing`, `accounts`, `account-and-cohorts`, `model-lab`, `assistant-shell`, `responsive-a11y`).
- `frontend/package.json` scripts `test:e2e`, `test:e2e:report`; dev deps `@playwright/test`, `@axe-core/playwright`; lockfile updated.
- `.github/workflows/ci.yml` — new `e2e` job (uv Python runtime + Node + Chromium + Playwright, artifact upload on failure); existing backend + frontend-build jobs retained.
- `.gitignore` — Playwright report/test-results dirs ignored.

### Documentation & screenshots
- `README.md`, `frontend/README.md`, `docs/FRONTEND.md` rewritten for the Signal redesign.
- `docs/ARCHITECTURE.md`, `docs/HOSTING.md`, `docs/PHASE9_API_DASHBOARD.md`, `docs/OPENUI.md`, `docs/ROADMAP.md`, `docs/DECISIONS_AND_OPEN_QUESTIONS.md` updated (routing, API additions, implementation notes, decisions D32-D36).
- Blueprint documents (untracked, from previous step): `docs/product/PRODUCT_VISION.md`, `INFORMATION_ARCHITECTURE.md`, `docs/design/DESIGN_SYSTEM.md`, `REFERENCE_DECISIONS.md`, `docs/architecture/IMPLEMENTATION_ROADMAP.md`.
- Fresh screenshots: `docs/screenshots/v3-*.png` (14) and `frontend/public/screenshots/*.png` (14, used by the marketing site). Old `01_...`-`12_...` screenshots retained as history.
- Removed obsolete legacy files `frontend/src/components/Layout.tsx` and `ThemeToggle.tsx` (superseded by `Shell.tsx` / `theme.ts`; no imports remained).

## 3. Files changed / added

**Modified (tracked):** `.github/workflows/ci.yml`, `.gitignore`, `README.md`, `docs/ARCHITECTURE.md`, `docs/FRONTEND.md`, `docs/HOSTING.md`, `docs/PHASE9_API_DASHBOARD.md`, `docs/OPENUI.md`, `docs/ROADMAP.md`, `docs/DECISIONS_AND_OPEN_QUESTIONS.md`, `frontend/README.md`, `frontend/index.html`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/App.tsx`, `frontend/src/main.tsx`, `frontend/src/index.css`, `frontend/src/lib/api.ts`, `frontend/src/lib/format.ts`, `frontend/src/lib/openuiLibrary.tsx`, `frontend/src/components/charts.tsx`, `frontend/src/components/ui.tsx`, `frontend/src/components/CohortHeatmap.tsx`, `frontend/src/pages/RevenueCommandCenter.tsx`, `AccountsExplorer.tsx`, `AccountDetail.tsx`, `Cohorts.tsx`, `ModelLab.tsx`, `Assistant.tsx`, `src/churnguard/api/main.py`, `src/churnguard/api/service.py`, `tests/unit/test_ml_serving.py`.

**Deleted (obsolete, unused):** `frontend/src/components/Layout.tsx`, `frontend/src/components/ThemeToggle.tsx`.

**Added:** `IMPLEMENTATION_STATUS.md`; `docs/architecture/`, `docs/design/`, `docs/product/` blueprints; `docs/screenshots/v3-*.png`; `frontend/playwright.config.ts`; `frontend/e2e/*`; `frontend/public/screenshots/*.png`; `frontend/src/components/Shell.tsx`, `MarketingLayout.tsx`, `MarketingBits.tsx`; `frontend/src/lib/theme.ts`, `marketingFacts.ts`, `navigation.ts`, `usePageMeta.ts`; `frontend/src/pages/AppNotFound.tsx`; `frontend/src/pages/marketing/*`.

No changes were made to model artifacts, dataset artifacts, database migrations, `deploy/demo_artifacts/`, the Streamlit dashboard, or existing secrets/config files.

## 4. Tests executed & results

| Check | Command | Result |
|---|---|---|
| Backend unit tests | `uv run pytest tests/unit -p no:cacheprovider -q` | **117 passed**, 1 warning (30.7 s) |
| Backend test collection | `uv run pytest --collect-only -q` | **172 tests collected** (unit + 55 PostgreSQL integration tests) |
| Integration tests | `uv run pytest` (needs `TEST_DATABASE_URL`) | **Not run locally** (no disposable PostgreSQL configured in this session); CI job runs them with a PostgreSQL 17 service |
| Ruff lint | `uv run --no-sync ruff check .` | **All checks passed** |
| Ruff format check | `uv run --no-sync ruff format --check .` | **125 files already formatted** |
| Mypy | `uv run --no-sync mypy src tests` | **Success: no issues found in 68 source files** |
| Frontend typecheck | `npx tsc --noEmit` | **Pass** (exit 0) |
| Frontend production build | `npm run build` | **Pass** (Vite 8; entry `index-*.js` 395.24 kB / **122.40 kB gzip**; lazy chunks: `Assistant` 221.07 kB / 68.36 gzip, `charts` 87.92 kB / 23.06 gzip, `LineChart` 417.23 kB / 117.59 gzip only on chart routes, marketing secondary pages 1.4-18.6 kB) |
| Playwright E2E + responsive + axe | `npm run test:e2e` | **43 passed** (3.9 min): 20 journey/behaviour tests, 6 responsive width matrices × 16 routes (no document overflow), 16 light axe route checks + 1 dark-theme axe check (serious/critical = 0) |

Deterministic E2E server (`frontend/e2e/serve.mjs`) blanks `THESYS_API_KEY`, `OPENAI_API_KEY`, `AVERTA_LLM_API_KEY` (space → stripped to empty) so Ask Averta always uses demo templates; no external network or API key is used by tests.

## 5. Known issues / limitations / assumptions

- **Deployment completed:** commit `2019691` pushed to `origin/main`; Render auto-deployed and the live URL now serves the redesign. CI status was still `in_progress` when checked.
- **Backend integration tests** were not executed locally; they require a disposable PostgreSQL database ending in `_test`. CI runs the full suite as before. New unit tests cover aggregates + CSV export.
- **Cross-browser:** Playwright suite runs Chromium only. Firefox/WebKit smoke tests and Lighthouse were not run; performance is measured from the Vite production build output only.
- **Live OpenUI Gateway inference** is not exercised in tests (no key on the demo); deterministic demo templates and mocked backend tests remain the verified path.
- **Contextual Ask Averta** is implemented as `/app/assistant?account=ID` with a context chip and automatic account reference in the question, not as a dockable side drawer on every page (deferred enhancement; no assistant API change).
- **Saved views** are built-in presets + URL state; custom user-saved/shared views are deferred (no auth/storage by design).
- **Marketing home length** is ~7,424 px at 1440 px (blueprint target ~7,000 px); acceptable but can be trimmed later.
- **GitHub the brand icon** from lucide-react v1.94 is not available; the header uses a `Code2` glyph with an accessible "Averta on GitHub" label.
- **Account 360 back link** preserves the list query via React Router location state; a direct deep link falls back to `/app/accounts` (no history state).
- **Local `.env` may contain live-LLM keys**; always blank the key variables when running the demo locally for deterministic tests (as `e2e/serve.mjs` does). No secret values were read or printed.
- Legacy Streamlit dashboard is intentionally untouched and not linked from the new UI.
- Blueprint path decision implemented: marketing model page is `/model-and-data`, freeing `/model` as the legacy redirect to `/app/model`.

## 6. Remaining tasks / next exact steps

1. **Done:** committed `2019691` on `main`, pushed to `origin/main`, Render auto-deployed, and live smoke checks passed (see verification note above).
2. **CI verification:** confirm the new `e2e` job (and existing backend/frontend jobs) pass on GitHub Actions for commit `2019691`; the run was `in_progress` at last check.
3. **Optional follow-ups:** dockable Ask Averta side drawer; custom localStorage saved views; Firefox/WebKit + Lighthouse runs; minor home-page trimming; custom domain/monitoring if desired.

## 7. Assumptions recorded

- The workspace lives under `/app`; marketing Model & data uses `/model-and-data` (from the approved blueprint recommendations).
- API contract changes are additive only (`aggregates`, `/accounts/export.csv`); no DB or data artifact changes.
- `BrowserRouter` uses `useTransitions={false}` to avoid stuck transitions with React 19.3 + Suspense/lazy routes.
- Marketing metrics are static facts from snapshot `2024-12-31` (`src/lib/marketingFacts.ts`), matching the live API.
- No pricing/login/customers/auth pages were invented.

## 8. Post-launch refinements (2026-12-22)

- `77ad569` - Workspace sidebar brand logo now returns to the public landing page (`/`) instead of `/app`; E2E coverage added in `e2e/assistant-shell.spec.ts`.
- `d1be1dc` - Removed `Updates` and `Docs` from the marketing top navigation (desktop + mobile sheet), with E2E assertions in `e2e/marketing-and-routing.spec.ts`. The `/updates` route, footer "What's new"/"API reference" links and backend `/docs` remain.
- **Iris palette** - Replaced teal/green with violet accent `#7c3aed` (light) / `#a78bfa` (dark), violet-to-navy logo/favicon, violet marketing pulse `#a78bfa -> #60a5fa`, and slate low-risk semantics (`#64748b` / `#94a3b8`) so no green remains in tokens, charts, risk pills, marketing art, or OpenUI rendered tones. Fresh `docs/screenshots/v3-*.png` and `frontend/public/screenshots/*.png` re-captured. See D37.

# Averta — Frontend (Signal redesign)

**Status:** implemented in this working session (see `IMPLEMENTATION_STATUS.md`). This document supersedes the earlier frontend-v2 feature tour while keeping the same product surfaces.

## Design language — "Signal"

- **Positioning:** ink-dark precision + neutral data surfaces + one violet signal accent + risk color only for risk. Palette direction: **Iris** (no green anywhere).
- **App light theme:** canvas `#f7f8fa`, surface `#ffffff`, subtle `#f3f5f8`, muted `#edf1f5`, ink `#0b1f33` / secondary `#45576c` / tertiary `#56687d`, borders `#dfe5ec` / `#c7d1dc`, accent `#7c3aed` (hover `#6d28d9`, active `#5b21b6`, soft `#f5f3ff`, border `#ddd6fe`), risk rose `#e11d48` / amber `#d97706` / slate low-risk `#64748b` (text `#475569`, soft `#f1f5f9`, border `#cbd5e1`), focus ring `#7c3aed`.
- **App dark theme (`html.dark`):** canvas `#08090a`, surface `#0f1113`, subtle `#15181b`, muted `#1b1f24`, elevated `#1c2126`, ink `#f7f8f8` / `#b3bcc8` / `#8b95a3`, borders `#24282e` / `#343a42`, accent `#a78bfa` (hover `#c4b5fd`, on-accent `#1e1338`), risk `#fb7185` / `#fbbf24` / `#94a3b8` (low-risk soft `#1e293b`, border `#334155`).
- **Marketing:** ink `#06121f` hero/architecture/final CTA/footer, paper `#ffffff` / soft `#f6f9fb`, guide hairlines `#e3edf3`, navy `#061b31`, slate `#4f6178`, muted `#56687d`, on-ink muted `#a3b6cc`, violet accent `#6d28d9` (light) / `#a78bfa` (on ink) with blue `#60a5fa` pulse end-stop, original **signal-pulse** artwork derived from the Averta logo crossbar.
- **Logo & favicon:** violet-to-navy gradient (`#a78bfa → #6d28d9 → #0b1f33`); no teal/green remains in tokens, charts, risk pills, marketing art or the OpenUI component tones (tone name `emerald` is retained for schema compatibility but renders slate).
- **Typography:** Inter Variable for UI/display, JetBrains Mono Variable for IDs, hashes, code, and keyboard hints. Marketing hero `clamp(2rem, 5.5vw, 3.75rem)` weight 640, section H2 `clamp(1.75rem, 3.2vw, 2.5rem)`, app page H1 22 px, KPI values 28 px (36 px for hero numbers), body/table data 13-14 px, uppercase micro-labels 11-12 px.
- **Geometry:** 8 px buttons/inputs, 12 px cards, 16 px dialogs/drawers, 20 px marketing product window, pills only for status/filter chips. Cards are border-first; shadows are reserved for popovers/dialogs/product windows.
- **Motion:** 100-160 ms micro-interactions (`cubic-bezier(0.25, 0.46, 0.45, 0.94)`), 200 ms popovers, 280 ms drawers; no ambient loops in the workspace; `prefers-reduced-motion` disables animations/transitions and JS scrolling uses `auto`.

The full token/component specification is in `docs/design/DESIGN_SYSTEM.md`.

## Routes

### Marketing website

| Route | Page |
|---|---|
| `/` | Home — hero, problem, interactive product bento with dialogs, real proof metrics (accessible stat tabs), Ask Averta highlight, "Under the hood" architecture band, honest-by-design, final CTA |
| `/product` | Product overview — sticky anchor subnav + five capability sections with real screenshots and deep links |
| `/model-and-data` | Model & data — metrics strip, splits/model architecture, thresholds, explainability, backtest & drift, synthetic data & limits |
| `/about` | About Averta — project context, stack, synthetic data statement, open source, local run snippets |
| `/updates` | Static milestone log |
| `/demo` | Redirect to `/app` |

### Application workspace (`/app`)

| Route | Surface | Key features |
|---|---|---|
| `/app` | **Revenue Command Center** | Five KPI cards with prior-snapshot context; MRR-at-risk trend (24 months, plan/size/cycle filters in URL); Renewal Calendar; Biggest 30-day Risk Movers (rising/falling tabs, account links); Risk × Value matrix; Segment breakdown (Plan/Size/Billing tabs, drill-down links to `/app/accounts?<dimension>=...`); Scenario Lab (band, coverage, success rate; hypothetical badge + disclaimer; URL-synced) |
| `/app/accounts` | **Accounts Explorer** | Search (debounced, URL `search`), risk tabs with counts, plan/company-size/billing filters, sort menu (6 supported API sorts), view selector with presets (`High-risk renewals`, `Enterprise at risk`, `Starter watchlist`, `Top priority`), active filter chips, Reset, server-side pagination (10/25/50/100), filtered-set aggregates footer (MRR, high-risk accounts/MRR, avg probability), dense table with risk pills/priority bar/renewal urgency/30-day delta/top driver, quick-view drawer with previous/next, row selection → read-only bulk bar (copy IDs, export selected CSV, clear), server-streamed "Export CSV" of every filtered account |
| `/app/accounts/:accountId` | **Account 360** | Sticky header with back link (preserves list query via location state), rank/snapshot/synthetic badge, five KPI cards, URL tabs: **Overview** (why-now summary, risk trend vs threshold, top driver chart, risk history timeline, snapshot facts), **Drivers** (bar chart + sortable contribution table + non-causal note), **Signals** (stat tiles + dual-axis usage/logins chart), **Playbook** (heuristic suggestion cards + read-only disclaimer), **Context** (attributes, thresholds, bands, priority heuristic); "Ask about this account" links to `/app/assistant?account=ID`; invalid ID/404 friendly states |
| `/app/cohorts` | **Retention & Cohorts** | Month-range selector (3/6/9/12/18/24, URL `months`), four KPI cards, heatmap with contrast-safe sequential rose scale, selectable keyboard-accessible cells with live details text, legend explaining suppression/censoring, cohort summary table, latest cohort tiles, worklist links |
| `/app/model` | **Model Lab** | Model banner + URL tabs (`tab=performance\|threshold\|explainability\|drift\|data\|limitations`); Performance (candidate comparison, test metrics, confusion matrix, calibration, monthly stability, rolling-origin backtest, threshold policy, test bands & top-5% lift); Threshold Lab (cost/capacity sliders in URL, API recompute, curves + test cutoff table, reset, copy scenario link); Explainability (global SHAP, permutation importance, local SHAP + occlusion account selector in URL, segmentation); Monitoring & Drift (score PSI, monthly risk vs observed churn, band share shift, feature PSI chart + 24-row feature table); Data & Pipeline (manifest, lineage, serving metadata, splits, generated row counts, feature groups, docs links); Limitations (9 cards + evidence links) |
| `/app/assistant` | **Ask Averta** | Demo/live status banner, single set of suggested questions, SSE streaming, OpenUI rendered answers, Stop/Clear, session persistence (`sessionStorage`), contextual account chip + auto-context when `?account=ID`, demo templates with no API key, info cards (how it works, guardrails, enable live AI) |
| `/app/*` | Application 404 | Links to Overview, Accounts, Ask Averta |

## Application shell

- **Sidebar:** logo + "Demo" tag (clicking the Averta brand returns to the public landing page `/`), static "InsightFlow demo / Synthetic portfolio" indicator, search/command trigger, Workspace nav (Overview, Accounts, Retention & Cohorts, Model Lab, Ask Averta), Views section with preset links, live model/snapshot status from `/health`, API docs + GitHub links. Expanded 248 px, collapsible to a 60 px rail (state persisted in `averta-sidebar`); off-canvas drawer below 1024 px.
- **Topbar:** 56 px; mobile menu button, breadcrumb/page context, snapshot chip (`Snapshot 2024-12-31`), Ask Averta link, Preferences popover (Light/Dark/System + table density).
- **Command palette:** `Ctrl/Cmd + K` or `/` opens; groups Navigate, Accounts (live `/accounts?search=` lookup when typing digits), Views, Actions (copy current URL, theme preferences, API docs, Ask Averta, shortcuts hint, GitHub); arrow/Enter/Esc keyboard support; focus restored on close.
- **State ownership:** URL search params are the source of truth for filters, sort, pagination, tabs, scenario/threshold parameters, cohort range and selected explain account. `useTransitions={false}` on `BrowserRouter` keeps URL updates synchronous with the rendered UI when lazy routes/Suspense are involved.

## Automated tests (Playwright + axe)

See `frontend/e2e/*.spec.ts` and `frontend/playwright.config.ts`:

- `marketing-and-routing.spec.ts` — home → live demo journey, marketing pages, mobile sheet, legacy redirects, API contract + export, cold-cache deep links and 404/error states.
- `accounts.spec.ts` — search/filters/sort/pagination URL round-trip, preset views, filter chips, quick-view drawer, filtered + selected CSV downloads, empty state recovery.
- `account-and-cohorts.spec.ts` — Account 360 tabs/sorting/back-navigation/cross-links; cohort range, heatmap details, summary, worklist link.
- `model-lab.spec.ts` — performance content, Threshold Lab API/URL/reload/reset/copy, explainability/drift/data/limitations deep links, invalid tab fallback.
- `assistant-shell.spec.ts` — Ask Averta demo answer/clear/session persistence/account context; command palette; Light/Dark/System + density; sidebar/mobile drawer; collapsible rail.
- `responsive-a11y.spec.ts` — no horizontal overflow on 16 routes at 360/390/768/1024/1280/1440 px; axe WCAG A/AA serious/critical = 0 on 16 routes and dark-theme primary routes.

Run with `cd frontend && npm run test:e2e` (builds SPA, serves local deterministic demo API on port 3100 with live-LLM keys blanked).

## Verification (latest local run)

- `tsc --noEmit` + `vite build`: pass. Entry chunk ~122 kB gzipped; marketing Home + app shell are initial; secondary marketing pages and all chart/OpenUI pages are lazy chunks (`charts` ~23 kB gzip shared, `Assistant` ~68 kB gzip, `LineChart` ~118 kB gzip loaded only on chart routes).
- Playwright: **43 passed** (including all six responsive widths, axe checks, dark theme).
- Backend unit tests for the new aggregates + CSV export are in `tests/unit/test_ml_serving.py`.

## Known limitations / notes

- Ask Averta contextual account questions append account context to the question on the client; no new assistant API field was introduced.
- Saved views are built-in presets + URL state; custom user-saved views and shared persistence are intentionally deferred (no auth/backend storage).
- No write/mutation actions exist by design. Playbooks remain suggestions.
- All data is synthetic; all figures come from the demo snapshot `2024-12-31`.

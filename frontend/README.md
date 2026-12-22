# Averta — React Frontend (Signal redesign)

React 19 + TypeScript + Vite 8 SPA for the Averta churn-risk briefing workspace. It serves both the public marketing website (`/`) and the read-only application workspace (`/app`).

## Stack

- Vite 8 + React 19 + TypeScript 7
- React Router 7 (`useTransitions={false}` for predictable URL/UI sync with lazy routes)
- TanStack Query 5
- Tailwind CSS v4 with the **Signal** semantic token layer (`src/index.css`)
- Recharts 3, lucide-react, zod, `@openuidev/react-lang` (Ask Averta)
- Inter Variable + JetBrains Mono Variable bundled via Fontsource
- Playwright + `@axe-core/playwright` for E2E, responsive overflow, and accessibility checks

## Run locally

1. Start the FastAPI backend from the repository root on port 8000:

   ```powershell
   uv run uvicorn churnguard.api.main:app --port 8000
   ```

2. In `frontend/`:

   ```powershell
   npm install
   npm run dev
   ```

3. Open http://localhost:5173:

   - `/` — marketing home
   - `/product`, `/model-and-data`, `/about`, `/updates`
   - `/app` — workspace (Overview)
   - `/app/accounts`, `/app/accounts/12136`, `/app/cohorts`, `/app/model`, `/app/assistant`

The API base URL defaults to `http://127.0.0.1:8000` in dev. Override with `VITE_API_BASE_URL` (`same-origin` for the single-container build, or a full URL). Legacy paths (`/accounts`, `/accounts/:id`, `/cohorts`, `/model`, `/assistant`) redirect to `/app/...` on the server build and via client routes in dev.

## Build / typecheck / test

```powershell
npm run typecheck
npm run build
npm run preview

npx playwright install chromium   # first run only
npm run test:e2e                  # 43 Playwright tests
```

`npm run test:e2e` builds the SPA, starts a deterministic local server on port 3100 (`e2e/serve.mjs`) using `../deploy/demo_artifacts` with live-LLM env vars blanked, and runs:

- user journeys (marketing → demo, Overview → Accounts → Account 360, Cohorts, Model Lab, Ask Averta)
- URL-state round-trips, CSV downloads (filtered + selected), legacy redirects, cold-cache deep links, API contract checks
- responsive overflow matrix at 360/390/768/1024/1280/1440 px across 16 routes
- axe WCAG A/AA checks (serious/critical = 0) on 16 routes plus dark-theme primary routes

## Routes

### Marketing

| Route | Page |
|---|---|
| `/` | Home — hero, product showcase bento, proof metrics, Ask Averta, architecture, honest-by-design |
| `/product` | Product overview — five capability sections with real screenshots |
| `/model-and-data` | Model & data — methodology, metrics, thresholds, explainability, drift, limits |
| `/about` | About the project, stack, synthetic data, local run steps |
| `/updates` | Static milestone log |
| `/demo` | Redirect to `/app` |

### Workspace (`/app`)

| Route | Surface | URL state |
|---|---|---|
| `/app` | Revenue Command Center | `plan`, `size`, `cycle`, `movers`, `segment`, `scenario_band`, `coverage`, `success` |
| `/app/accounts` | Accounts Explorer | `search`, `risk_band`, `plan`, `company_size`, `billing_cycle`, `sort`, `limit`, `offset`, `preview` |
| `/app/accounts/:accountId` | Account 360 | `tab=overview\|drivers\|signals\|playbook\|context` |
| `/app/cohorts` | Retention & Cohorts | `months=3..24` |
| `/app/model` | Model Lab | `tab=performance\|threshold\|explainability\|drift\|data\|limitations`, `cost_fn`, `cost_fp`, `capacity`, `account` |
| `/app/assistant` | Ask Averta | optional `account=ID` context; conversation persisted in `sessionStorage` (`averta-assistant-session`) |
| `/app/*` | Workspace 404 | — |

## Shell & state

- Collapsible sidebar (248 px expanded / 60 px rail / mobile drawer), workspace indicator "InsightFlow demo · Synthetic", primary nav, built-in preset views, live model/snapshot status from `/health`.
- Command palette (`Ctrl/Cmd + K` or `/`): navigate, live account search by ID, preset views, actions (copy current URL, preferences, API docs, Ask Averta, shortcuts, GitHub).
- Preferences popover: Light / Dark / System theme + Comfortable / Compact table density. Persisted in `localStorage` keys `averta-theme` and `averta-density`; inline script in `index.html` applies them before first paint. Sidebar state uses `averta-sidebar`.
- Marketing site shares the same tokens/type/motion; the ink hero (`#06121f`) and paper sections are fixed by design and include a mobile navigation sheet.

## Design system

See `docs/design/DESIGN_SYSTEM.md`. Key code locations:

- `src/index.css` — `--av-*` app tokens (light + `html.dark`), `--mk-*` marketing tokens, Tailwind v4 theme mapping, component classes (inside `@layer components` so utilities can override), reduced-motion rules.
- `src/components/ui.tsx` — Button, IconButton, Badge, RiskPill, DeltaChip, Card, SectionHeading, KpiCard, StatTile, Skeleton, LoadingCards, ErrorState, EmptyState, InfoNote, SelectField, RangeField, Tabs (ARIA tablist + arrow keys), Dialog, Drawer (focus trap, Esc, scroll lock), ToastProvider, PageHeader, Spinner.
- `src/components/charts.tsx` — shared Recharts primitives using CSS variables (dark-mode aware).
- `src/components/Shell.tsx`, `MarketingLayout.tsx`, `MarketingBits.tsx`, `CohortHeatmap.tsx`, `Logo.tsx`.
- `src/pages/marketing/*` and `src/pages/*`.

No new UI framework, icon library, or font family was added. OpenUI rendered components keep the existing allowlisted schemas (`src/lib/openuiLibrary.tsx`) and now link to `/app/accounts/:id`.

All data is synthetic; scores, drivers, playbooks, and scenarios describe model associations or hypothetical arithmetic, not causal effects.

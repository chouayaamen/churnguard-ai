# Averta — React Frontend (Frontend v2)

**Status:** Implemented (2026-12-17). The primary user interface is now a custom **React + TypeScript + Vite + Tailwind CSS + Recharts** single-page application in `frontend/`. The earlier Streamlit dashboard remains in `src/churnguard/dashboard/` as a lightweight legacy view.

## Why a real frontend

The first UI proved the data and model flow but used default Streamlit styling and a single generic view. Frontend v2 is designed for two specific audiences chosen for the portfolio:

1. **Revenue Managers / leadership** — a *Revenue Command Center* focused on MRR exposure, upcoming renewals, biggest 30-day risk movers, risk × value concentration, clickable segment risk, and a clearly labelled hypothetical scenario lab; a *Retention & Cohorts* heatmap shows observed churn by cohort age.
2. **Recruiters / Data Scientists** — a *Model Lab* focused on model comparison, calibration, monthly stability, a rolling-origin walk-forward backtest, interactive threshold economics, SHAP and occlusion explanations, segmentation, PSI drift monitoring, dataset lineage, and honest limitations.

An **Accounts Explorer + Account 360** flow connects both audiences to individual accounts and the model's local explanations. Requests can pre-filter the explorer via URL query parameters.

## Design language — "premium fintech analytics"

- Canvas: warm off-white `#f4f6f9` with subtle teal radial glow; crisp white cards with 1px slate borders, soft shadows, 16–20px radii.
- Ink/navy `#0b1f33`, brand teal `#0f766e`, risk palette: rose `#e11d48` (high), amber `#d97706` (medium), emerald `#059669` (low).
- Typography: bundled **Inter Variable** for UI and **JetBrains Mono Variable** for identifiers; tabular numerals for money, probabilities, and metrics.
- Consistent UI primitives: KPI cards, risk pills, delta chips, stat tiles, tabs, select/range fields, skeleton shimmer loaders, actionable error states with retry.
- **Light & dark themes:** a header toggle (`frontend/src/components/ThemeToggle.tsx`, sun/moon) switches the `dark` class on `<html>`, persists the choice in `localStorage` (`averta-theme`), and otherwise follows the OS `prefers-color-scheme` on first visit. An inline script in `frontend/index.html` applies the theme before first paint. Design tokens (`--color-canvas`, `--color-surface`, `--color-ink-*`, `--color-line`, brand/risk palettes) are CSS variables in `frontend/src/index.css`; `html.dark` overrides them (plus the status palette and chart variables), so all pages, Recharts axes/lines/bars/tooltips, and the cohort heatmap follow the theme automatically.
- Responsive layout: fixed sidebar on desktop, compact scrolling navigation + stacked cards on smaller screens.
- Every screen carries a "Synthetic data" badge and non-causal framing where relevant.
- Brand mark: custom **Averta** logo - a stylized "A" with a signal-pulse crossbar on a teal-to-navy rounded tile (`frontend/src/components/Logo.tsx`), also used as the browser favicon (`frontend/public/favicon.svg`).

## Routes and features

### `/` — Revenue Command Center

- **KPI strip:** Active accounts, Total MRR, High-risk MRR exposure, MRR at risk (high + medium), Renewing next 3 months, each with prior-snapshot delta chips / contextual subtext.
- **Trend filters:** plan, company size, billing cycle; filters drive the MRR-at-risk history. Displays observed 60-day churn for the latest fully observed two-month window and the prior fully observed window (partially censored months are excluded to avoid biased rates).
- **MRR at Risk Over Time:** 24-month stacked area chart (low / medium / high-risk MRR) with detailed tooltip including total MRR and observed 60-day churn (censored months show `n/a`).
- **Renewal Calendar:** next 12 calendar months of current-MRR renewals, stacked as high-risk vs other risk MRR, with tooltips for accounts, MRR, and high-risk share.
- **Risk × Value Matrix:** bubble matrix by probability bin (0–1%, 1–2%, 2–3.5%, 3.5–5%, ≥5%) and current MRR tier (`<$100`, `$100–$499`, `≥$500`); bubble size = accounts, color = average risk, count labels inside bubbles, rich tooltip.
- **Segment Risk Breakdown:** Plan / Company size / Billing toggle; observed churn rate bar chart + table of latest accounts, MRR, high-risk MRR, and observed churn rate. **Clicking any table row opens the Accounts explorer pre-filtered to that segment** (e.g. `/accounts?plan=starter`).
- **Biggest 30-Day Risk Movers:** Rising / Falling toggle listing the top 8 accounts by change in predicted 60-day churn probability versus the prior monthly snapshot, with previous → current probability, delta chip, MRR, renewal date, top driver, and risk pill; each account links to Account 360.
- **Scenario Lab:** target band, contact coverage slider, assumed success rate slider; live contacted accounts, contacted MRR, simulated monthly/annualized MRR preserved; 3×3 sensitivity table (coverage × success rate) with the active cell highlighted; prominent hypothetical / non-causal disclaimer.

### `/accounts` — Accounts Explorer

- Search by account ID; filters for plan, company size, billing cycle, risk band quick tabs (with counts), and sort options: priority score, probability high→low / low→high, MRR, soonest renewal.
- Default sort uses a **transparent priority heuristic**:
  `priority_score = 100 × (0.60 × churn_probability + 0.25 × MRR / max_MRR + 0.15 × (1 − min(days_to_renewal, 365) / 365))`.
- Table columns: rank badge + account context, churn probability + risk pill, priority progress bar/score, MRR, renewal date with days-to-renewal urgency, 30-day risk delta chip, top model risk driver with contribution, row click-through to Account 360.
- Pagination (10/25/50/100 rows), reset filters, CSV export of the displayed table.
- **URL-driven filters:** `search`, `risk_band`, `plan`, `company_size`, `billing_cycle`, and `sort` can be passed as query parameters (used by drill-downs and a "Open high-risk accounts" shortcut on the Cohorts page); Reset clears them.

### `/cohorts` — Retention & Cohorts

- **Cohort churn heatmap:** quarterly cohorts by the quarter of each account's first observed monthly snapshot, with columns M0–M11 for months since first snapshot. Cell color scales with observed 60-day churn rate; each cell shows its rate or a suppressed/blank marker.
- **Honest missingness:** cells with fewer than 25 observed accounts are suppressed (`·`) instead of showing noisy 0%/100% rates; censored or not-yet-observed cells are blank (`–`). Partially observed final snapshot months (whose 60-day label window has not fully closed) are excluded from observed-rate calculations across cohorts, segments, monthly history, and drift series — only fully observed months are shown.
- **Cohort summary table, KPI tiles, and latest-cohort tile** (cohort count, accounts in cohorts, overall observed churn, peak observed cell, latest cohort's first observable month).
- Notes explain that cohorts approximate panel entry from the first observed snapshot (not contractual signing date), and censored snapshots are excluded from denominators.

### `/accounts/:accountId` — Account 360

- Header with account ID, risk pill, plan/billing/size/industry context and synthetic badge.
- KPI cards: churn probability + threshold, current MRR, next renewal date + days, priority score, risk change vs prior snapshot.
- **Risk Trend:** line chart of predicted probability per monthly snapshot with validation-derived decision threshold reference line and risk-colored markers; rich tooltip.
- **Engagement & Billing Signals:** stat tiles for active days/logins/features, support tickets, and failed payments; combined chart of active days (area, left axis) and logins (line, right axis) across snapshots with detailed tooltip.
- **Risk Driver Breakdown:** baseline-replacement contribution bar chart + table (account value, training baseline, probability if baseline, contribution in probability points) and non-causal disclaimer.
- **Why This Account, Why Now:** plain-English generated summary sentences (probability/band/threshold, renewal timing, risk delta, top contributors).
- **Suggested Playbook:** heuristic suggestions with urgency badges (renewal call, billing health check, support follow-up, adoption/enablement, check-in), rationale, action, and heuristic/non-causal disclaimer.
- **Account & Model Context:** plan, billing, size, industry, tenure, snapshot date, decision threshold, risk band cutoffs, info note.

### `/model` — Model Lab

- Overview header with selected deployment model, snapshot, scored accounts, API docs link, synthetic badge.
- **Performance tab:** candidate comparison table (Dummy, Logistic Regression, regularized HistGradientBoosting: train/validation ROC-AUC, PR-AUC, Brier) + train/validation PR-AUC chart; honest regularization/Logistic trade-off note; test metrics at validation threshold; confusion matrix tiles; calibration curve; monthly test stability chart (ROC-AUC left, PR-AUC right); **rolling-origin walk-forward backtest card** (mean ROC-AUC/PR-AUC/Brier/precision/recall/F1, dual-axis fold chart, and per-fold table); cost-optimal threshold policy; test risk band summary; top-5% ranking precision/recall/lift.
- **Threshold Lab (interactive):** sliders for cost of missed churner ($500–$5,000), outreach contact cost ($25–$500), and CS capacity reference (top 1–20%). Calls `GET /model/threshold-analysis`; shows cost-optimal threshold, validation/test precision/recall/F1/contact rate at the cost-optimal and capacity cutoffs, precision/recall/contact-rate vs threshold chart with reference lines, validation expected-cost curve, and a "How to Read This" panel.
- **Explainability tab:** global SHAP mean |value| bar chart (log-odds, grouped back to original features) and permutation importance chart; local account selector for top test-snapshot accounts with SHAP contribution bars and an independent baseline-replacement occlusion chart; optional KMeans segmentation summary (k, silhouette, usefulness rule, segment table, feature profile) and notes.
- **Monitoring & Drift tab:** score PSI drift tile with drift level and thresholds; reference → current mean predicted risk; high-risk band share shift; monitored snapshot count. Dual-line score/observed-churn trend chart across all 24 monthly snapshots (`GET /model/drift`); reference vs current window cards with risk-band share comparison; PSI horizontal bar chart with conventional 0.10 / 0.25 reference lines and a full feature table (type, PSI, drift level, reference/current summary); callout explaining why `tenure_days` shifts most as the synthetic panel matures; offline-diagnostic disclaimer.
- **Data & Pipeline tab:** dataset version label/id, observation window, seed/generator/chunks, feature & label schema, dataset fingerprint and config hash (monospace), synthetic core row counts, chronological split timeline across 24 monthly cells (train/validation/test/excluded with legend) and split table, feature groups (numeric/categorical chips + excluded columns), EDA highlights (observed rows, censoring, missing values, churn by plan/size/billing), churned vs retained feature means table, documentation links, serving/snapshot metadata and priority-score definition.
- **Limitations tab:** synthetic-data disclosure, model regularization trade-off, renewal-timing dominance, calibration/threshold assumptions, non-causal warnings, offline drift caveats, monthly sample-size caveat, exploratory segmentation, operational constraints, and portfolio context.

### `/assistant` — Ask Averta (OpenUI generative UI)

- Grounded generative-UI analyst built with **OpenUI** (`@openuidev/react-lang`) and **OpenUI Gateway**. Ask a question in plain English; FastAPI sends a compact grounded analytics context + the OpenUI Gateway config prompt, Gateway streams OpenUI Lang (validating/correcting it against the library), and the renderer builds the answer live from Averta's components (`frontend/src/lib/openuiLibrary.tsx`): `KpiRow`, `DataTable`, `BarChart`, `TrendChart`, `RiskAccounts`, `Callout`, `FollowUps`, `Heading`, `TextBlock`, `Stack`.
- Conversation thread with SSE streaming (`POST /assistant/ask/stream`), progressive `<Renderer isStreaming>`, a Stop button that aborts the stream (and closes the upstream request), suggested-question chips, follow-up buttons inside rendered answers, and Account 360 deep links. Completed turns are sent back to the model as their OpenUI Lang programs (last 3 turns). Light/dark themes apply automatically via design tokens.
- `GET /assistant/status` reports whether a live model is configured; without `THESYS_API_KEY` the page shows a setup hint and answers with deterministic demo templates built from the real analytics data (no model call, streamed as a single delta + done). With a key, inference goes through OpenUI Gateway at `https://api.thesys.dev/v1` on `OPENUI_MODEL` (default `google/gemini-4-hydrogen-free`). Gateway error messages are shown verbatim with a short fix hint.
- Full architecture, prompt generation, guardrails, and tests: `docs/OPENUI.md`.

## Backend extensions for the frontend

- `churnguard-score` now scores **all 163,333 historical snapshots** (`data/processed/scored_history.parquet`) and enriches the latest-snapshot serving table with renewal date, priority score, 30-day risk delta, top risk driver, and its contribution.
- `churnguard-train` now writes a `rolling_origin_backtest` block (7 walk-forward folds over test-period months, retraining on expanding observed history up to 61 days before each fold) into `reports/modeling_report.json` and summarizes it in metadata.
- New read-only FastAPI endpoints:
  - `GET /analytics/mrr-at-risk-history` (optional plan/size/billing filters) — monthly accounts, MRR, risk-band MRR/accounts, mean probability, observed churn rate, label counts.
  - `GET /analytics/renewals` (filters + `months`) — next-months renewal buckets with accounts, MRR, high-risk MRR/share, mean probability.
  - `GET /analytics/segments` — latest risk/MRR exposure by plan, company size, billing cycle, industry, plus observed historical churn rates.
  - `GET /analytics/risk-value-matrix` — probability-bin × MRR-tier bubble matrix cells.
  - `GET /accounts` extended: `billing_cycle`, `search`, sort options `priority_desc`, `renewal_asc`, `risk_rank_asc`; account items include renewal date, priority score, risk delta, top driver.
  - `GET /accounts/{id}/history` — account monthly score/context/engagement/billing/label history.
  - `GET /accounts/{id}/explanation` extended with `summary_sentences` and `playbook_suggestions`, plus playbook disclaimer.
  - `GET /model/report`, `GET /model/explain`, `GET /model/dataset` — saved modeling report, explainability report, dataset manifest/EDA/documentation map.
  - `GET /model/threshold-analysis` — validation/test cutoff curves and metrics for arbitrary cost and capacity inputs (computed from saved split predictions).
  - `GET /analytics/risk-movers` (`direction=up|down`, `limit`, optional plan/size/billing filters) — accounts with the largest 30-day probability increase or decrease versus the prior snapshot, with previous/current probability, delta, renewal context, and top driver.
  - `GET /analytics/cohorts` (`max_months` 3–24) — quarterly first-observed cohort × month-index observed churn heatmap, with per-cell and per-cohort counts and low-sample suppression (minimum 25 observed rows).
  - `GET /model/drift` — PSI feature drift between train and test windows on saved scored history, score-distribution drift, risk-band share shift, monthly mean risk vs observed churn series, and reference/current window metadata.
  - `GET /assistant/status`, `POST /assistant/ask`, `POST /assistant/ask/stream` — Ask Averta (OpenUI Gateway): safe model-configuration status, grounded non-streaming JSON answers, and SSE streaming of OpenUI Lang deltas (or deterministic demo templates without a key).
- CORS configured for Vite dev (`localhost:5173`, `127.0.0.1:5173`), Docker frontend (`3000`), and legacy Streamlit (`8501`), overridable via `CHURN_GUARD_CORS_ORIGINS`.
- Config environment variables: `CHURN_GUARD_SCORED_PATH`, `CHURN_GUARD_MODEL_PATH`, `CHURN_GUARD_DATASET_DIR`, `CHURN_GUARD_MODELING_REPORT`, `CHURN_GUARD_EXPLAINABILITY_REPORT`.

## How to run

**One-command local start (recommended):**

```powershell
.\scripts\start_app.ps1
```

Double-click `scripts\start_app.bat` works too. The script starts the FastAPI backend and Vite frontend, waits for both health checks, opens http://localhost:5173, and prints log locations. Keep the window open; press **Ctrl+C** to stop both servers, or run `.\scripts\stop_app.ps1` (or double-click `scripts\stop_app.bat`) from another terminal. The UI retries transient network errors automatically and refetches on window focus; if the API was stopped and restarted, click Retry on any card that was showing “Cannot reach the Averta API”.

**Manual two-terminal start:**

```powershell
# Terminal 1 — API (from repository root)
uv run uvicorn churnguard.api.main:app --port 8000

# Terminal 2 — Vite dev server
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Interactive API docs: http://127.0.0.1:8000/docs.

Production build check:

```powershell
cd frontend
npm run typecheck
npm run build
```

Docker full stack:

```powershell
docker compose up -d --build api frontend
```

Frontend: http://localhost:3000. The frontend calls the API at `VITE_API_BASE_URL` (Docker build arg default `http://localhost:8000`).

## Production / same-origin mode

For the single-container hosted demo, build the SPA with `VITE_API_BASE_URL=same-origin` and serve `frontend/dist` from FastAPI via `AVERTA_STATIC_DIR`. In that mode `API_BASE` is empty, API calls and the API docs link are relative to the page origin, and browser navigations (`Accept: text/html`) to `/`, `/accounts`, `/accounts/{id}`, `/cohorts`, `/model`, and `/assistant` receive the SPA shell while JSON fetches (`Accept: application/json`) reach the API even on shared paths such as `/accounts`. Local split dev is unchanged (Vite on 5173, API on 8000). See `docs/HOSTING.md`.

## Verification and limitations

- Backend: **171 Python tests pass** (including history endpoints, account history, summary/playbook, segments, matrix, modeling/explain/dataset endpoints, threshold analysis, risk movers, cohorts, drift, Ask Averta status/demo/stream/mocked-LLM/cloud-prompt/Gateway-error tests, same-origin static serving, CORS, and priority sorting); Ruff and mypy clean.
- Frontend: `npm run build` passes TypeScript strict type-check + Vite production build; dev server serves HTTP 200 and was smoke-tested against the live API. CI includes a `frontend-build` job.
- No screenshots were captured automatically; the UI is best viewed live via the commands above.
- Routes are lazy-loaded with `React.lazy` + `Suspense`, splitting the bundle into page chunks and a shared Recharts chunk. The initial entry chunk is ~319 kB (~101 kB gzipped); the Recharts vendor chunk is ~507 kB (~138 kB gzipped) and only loads when a chart page opens.
- All data is synthetic; explanations, playbooks, and scenarios are decision-support illustrations, not causal evidence.

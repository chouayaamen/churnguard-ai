# Decisions and Open Questions

**Status:** Phase 0 design review approved by the project owner on 2026-12-16. Decisions D1–D12 below are binding for migrations, data generation, snapshots, and labels. Deferred items are listed in Section 3 with the phase in which they must be resolved.

## 1. Confirmed project decisions

| Area | Decision |
|---|---|
| Project | Averta |
| Fictional company | InsightFlow |
| Domain | B2B SaaS / Business Intelligence |
| Customer population | Startups, small, medium, large businesses |
| Plans | Starter, Professional, Enterprise |
| Billing | Monthly and annual |
| Prediction unit | Business account |
| Prediction horizon | 60 days after reference snapshot |
| Data strategy | Synthetic longitudinal core; public data only as cited methodology references or optional external benchmarks (no row-level merging) |
| Dataset target | 15,000 accounts |
| History | 24 months |
| Database | PostgreSQL |
| Generation | Python + Faker + NumPy |
| Granularity | Monthly snapshots + daily events |
| Ambition | Professional portfolio quality |

## 2. Approved design decisions (D1–D12)

### D1 — Effective churn definition

A subscription is **active on date `d`** iff one of its billing periods covers `d`: `start_date <= d < end_date`.

**Effective churn date `E`** = `end_date` of the final subscription period, with no next period starting at `E`. Service is active through `E - 1` and ends at the start of `E` (00:00 UTC).

- **Monthly subscriptions:** churn takes effect at the end of the current monthly billing period.
- **Annual subscriptions:** churn takes effect at the contract anniversary (end of the annual period).
- **Voluntary churn:** follows a `cancellation_requested` event. A request may be revoked (`cancellation_revoked`) before `E`; a request is never churn by itself.
- **Involuntary churn:** payment dunning is exhausted; service ends at the termination date, which is the final period's `end_date` (may shorten the period).
- **Expiration:** a term ending without renewal **is** effective churn; a term ending with renewal is not churn.
- **Not churn by themselves:** downgrade, upgrade, plan change, renewal, or a cancelled request that is revoked.
- Early termination with penalty is out of scope for v1.

### D2 — Reactivation and multiple churn episodes

- An account can have multiple sequential subscriptions; each subscription churns at most once.
- **Reactivation** is represented by a new `subscriptions` row with `reactivated_from_subscription_id` referencing the churned subscription. Historical churn rows are never mutated.
- A reactivated account becomes eligible for snapshots again while active.

### D3 — Subscription periods and plan changes

- `subscription_periods` stores contiguous, non-overlapping, effective-dated intervals `[start_date, end_date)`.
- Each period pins a `plan_price_id`, which fixes its plan, billing cycle, and price.
- Upgrades and downgrades take effect at a billing-period boundary only: close the current period and open a new one.
- Mid-cycle plan changes and proration are out of scope for v1.
- Renewal periods starting on or before `observation_end_date` are generated even when their `end_date` falls after the observation window.

### D4 — Snapshot calendar and feature windows

- Snapshot dates are **calendar month-ends in UTC** (`DATE` values).
- A snapshot exists only for accounts active on `snapshot_date`; the covering period determines the active subscription, plan, billing cycle, and days to renewal.
- An `N`-day feature window covers UTC business dates in **`(t − N days, t]`** (equivalently `t − N + 1` through `t`, inclusive). Lifetime features are cumulative as of `t`.
- Events are included only if their UTC business date is `<= t`.

### D5 — Label interval and right censoring

For snapshot date `t` and horizon 60 days, using only lifecycle facts and `observation_end_date`:

1. **Positive** (`label_status = 'positive'`, `churn_within_horizon = TRUE`) if the account has an observed effective churn date `E` with `t < E <= t + 60`. `target_churn_date` is the earliest such `E`.
2. **Negative** (`label_status = 'negative'`, `churn_within_horizon = FALSE`) if no churn occurs in the window and `t + 60 <= observation_end_date`.
3. **Censored** (`label_status = 'censored'`, `churn_within_horizon = NULL`, `target_churn_date = NULL`) otherwise.

A reactivation inside the window does not change a positive label. Censored rows are never used as negatives in training or evaluation.

### D6 — Account population and observation window

- The 15,000 accounts are acquired over the 24-month observation window with staggered, (lightly) seasonal entry. Every account is observed from creation; there are no pre-window legacy accounts.
- Observation window defaults: `2023-01-01` through `2024-12-31` (24 calendar months), stored per build in `meta.dataset_versions`.
- Configuration validates that the window covers whole calendar months and matches `history_months`.

### D7 — Pricing and MRR

- `plan_prices` is an effective-dated price book per `(plan_id, billing_cycle)` with non-overlapping `[effective_from, effective_to)` ranges.
- `price_amount` is the amount charged per billing period (1 month for monthly, 12 months for annual). Single currency: USD; no FX.
- `mrr = round(price_amount / billing_period_months, 2)` using half-up rounding.
- Price changes apply at renewal only; each period pins the applicable `plan_price_id`. MRR is derived, never entered directly on operational tables.

### D8 — Invoices and payments

- Exactly one invoice per subscription period, issued on the period start date with the pinned period price.
- `payment_attempts` records each full-amount attempt (`succeeded` / `failed`); no partial payments, refunds, or credits in v1.
- "Invoice paid as of `t`" = a successful attempt exists on or before `t`.
- At most one successful attempt per invoice; no attempts after success.

### D9 — Usage aggregate

`analytics.account_usage_daily` is a **derived** table with one row per `(account_id, usage_date)` and fixed count columns per activity event type plus `active_users`. It is rebuilt from `core.activity_events` and is never an independent source of truth.

### D10 — Public data and provenance

- The v1 core dataset is 100% synthetic.
- Public datasets/research may be cited as methodology references or used as a separate external benchmark only after provenance is verified and registered in `meta.data_sources`; no row-level merging into the synthetic core.
- The generator run, seed, config hash, and dataset version are recorded in `meta.generation_runs` and `meta.dataset_versions`.

### D11 — Technology stack

| Concern | Decision |
|---|---|
| Language | Python 3.12+ |
| Packaging / environment | `pyproject.toml` + uv (`uv.lock`) |
| Config validation | Pydantic v2 + pydantic-settings + YAML |
| DB access | SQLAlchemy 2 |
| Migrations | Alembic |
| PostgreSQL driver | psycopg 3 (`psycopg[binary]`) |
| Synthetic data | Faker + NumPy |
| Tests / quality | pytest, Ruff, mypy |
| Logging | Standard-library structured logging (JSON or text) |
| Local PostgreSQL | Docker Compose PostgreSQL service in Phase 2 |
| API / Dashboard / Tracking | FastAPI, Streamlit, MLflow as proposed (later phases) |
| Full app containers / CI | Phase 10 |

### D12 — Synthetic behavior and churn dynamics (approved direction)

- Dynamic latent behavior profiles with gradual transitions over time (not static segments, not deterministic rules).
- Probabilistic churn hazard driven by interacting signals: renewal proximity, engagement trend, payment friction, support friction, adoption, plan/segment, seasonality, and randomness.
- Target overall 60-day churn prevalence approximately 3–6% (calibrated in Phase 3; configurable), with meaningful overlap between churned and retained accounts.
- Latent generator state (true propensity, profile labels) is never loaded into `core` or `analytics` feature tables.

## 3. Deferred decisions — final resolution status

| Item | Resolved in | Final resolution |
|---|---|---|
| Exact event-rate, behavior-profile parameters, churn prevalence, seasonality, price points | Phase 3 | Calibrated values in `config/generation.yaml`: baseline activity rate 7.0, 60-day churn target 4.5%, hazard intercept -4.0, etc. 24-month calibration check measured 4.54% rolling 60-day churn prevalence; full dataset measured 4.02% among observed labeled snapshots. |
| Full-scale generation/load strategy (streaming/chunking, COPY) | Phase 4 | Implemented 30 × 500-account chunks with streaming chunk-size-independent hash, per-chunk transactions, psycopg COPY for `activity_events`, batched inserts for other tables. Full run: generation 166 s, validation 34 s, load 904 s. |
| Partitioning of `activity_events` | Phase 4 | Not partitioned: full table is 3.55 GB for 27.9M rows and analytics build completed in 157 s with existing indexes; partitioning remains a documented option if query volume grows. |
| Warm-up handling of the first month's snapshots | Phase 6 | `2023-01-31` snapshots (660 rows) excluded from modeling splits because of short feature history. |
| Exact train/validation/test dates | Phase 6 | Train 2023-02-28..2023-08-31; validation 2023-10-31..2024-02-29; test 2024-04-30..2024-10-31. Embargo gaps are 61 days (>60-day horizon); 2023-09-30 and 2024-03-31 are excluded gap months. |
| Business cost and Customer Success capacity assumptions for thresholds and risk bands | Phase 7 | Documented as **illustrative** assumptions in `config/modeling.yaml`: missed churner $2,400 vs outreach contact $150; capacity reference top 5%; validation-derived cost threshold 0.0475 and risk bands; must be replaced with real cost data before operational use. |
| Clustering go/no-go | Phase 8 | Useful at k=2 (silhouette 0.456): 93.8% core segment churn 3.79% vs 6.2% higher-risk segment churn 5.41%; retained as an exploratory report only, not forced into the serving product. |
| Public benchmark selection | Phase 6/10 | No public dataset merged; dataset is 100% synthetic with provenance in `meta.data_sources`. Public benchmarks remain optional future comparisons after provenance verification. |
| CI provider and MLflow deployment details | Phase 10 | GitHub Actions CI workflow added (lint, format, mypy, PostgreSQL integration tests). MLflow not enabled (optional enhancement; JSON reports + artifact metadata + dataset fingerprint provide reproducibility). |

## 4. Frontend v2 decisions (approved after initial delivery)

| ID | Decision | Resolution |
|---|---|---|
| D13 | Frontend stack | **Vite + React + TypeScript + Tailwind CSS v4 + Recharts + TanStack Query**, replacing the Streamlit-first UI; the Streamlit app remains as a legacy optional view. |
| D14 | Primary audiences | **Revenue Manager / leadership** (Revenue Command Center: exposure, renewals, risk×value matrix, scenario lab) and **Recruiter / Data Scientist** (Model Lab: performance, interactive threshold economics, SHAP/segmentation, lineage, limitations), with shared Accounts / Account 360 drill-down. |
| D15 | Visual direction | **Light premium fintech analytics**: off-white canvas, white cards, navy ink, teal brand accent, emerald/amber/rose risk palette, bundled Inter + JetBrains Mono, tabular numerals, responsive sidebar layout. |
| D16 | Priority score | Transparent ordering heuristic: `100 × (0.60 × churn_probability + 0.25 × MRR / max_MRR + 0.15 × (1 − min(days_to_renewal, 365) / 365))`; documented as a heuristic, not a model output or causal estimate. |
| D17 | Serving history | `churnguard-score` scores all historical snapshots into `data/processed/scored_history.parquet` and enriches the latest serving table with renewal date, priority score, 30-day risk delta, top driver and contribution. |

## 5. Model and product improvement decisions (v2 round)

| ID | Decision | Resolution |
|---|---|---|
| D18 | Overfitting remediation | Regularize HistGradientBoosting (7 leaves, min 200 rows/leaf, L2 10.0, lr 0.04, 200 iterations) and tune Logistic Regression (`C=100`); compare on validation only. HGB remains selected by the pre-registered validation PR-AUC rule (0.1350 vs 0.1223) with a much smaller train/validation gap (0.2275 vs 0.1350); Logistic still has higher validation ROC-AUC (0.7840 vs 0.7628) and this trade-off stays documented. |
| D19 | Probability calibration | Test isotonic and Platt calibration fit on validation, but do **not** ship a post-hoc calibration layer: validation-fitted isotonic reduced test PR-AUC and ROC-AUC while barely changing Brier, and choosing a calibrator by test performance would be leakage. Calibration curve and "ranking signal" caveat remain; recalibration is a real-data prerequisite. |
| D20 | Rolling-origin backtest | Add an expanding-window walk-forward backtest over observed test-period months: for each fold, train on observed snapshots at or before `fold_date − 61 days`, fit a fresh clone of the selected pipeline, and score that test month with the fixed validation threshold. Report per-fold and mean ROC-AUC/PR-AUC/Brier/precision/recall/F1; explain that fold averages differ from the static split because training data grows and is more recent. |
| D21 | Risk band policy after retuning | Keep the cost-optimal threshold as the high-risk cutoff and set the medium-band lower cutoff to the 60th percentile of validation scores (`medium_band_quantile: 0.60`) so the medium band stays informative after the threshold moved. |
| D22 | Risk movers | Rank latest-snapshot accounts by `risk_delta_30d` (probability change versus the prior monthly snapshot when the gap is ≤45 days) in both directions; label as descriptive change in predicted risk, not causal deterioration. |
| D23 | Cohort analysis definition | Quarterly cohorts are approximated by each account's first observed monthly snapshot (panel entry), not contractual signing date. Cells show observed 60-day churn among positive/negative labels (censored excluded); cells with fewer than 25 observed accounts are suppressed, and unobservable cells are blank rather than zero. |
| D24 | Drift monitoring | Use Population Stability Index (PSI) comparing train-window and test-window distributions on saved scored history, with conventional 0.10/0.25 reference thresholds, plus score-drift and monthly mean-risk vs observed-churn series. Explicitly an offline diagnostic, not a live production alarm; `tenure_days` drift is expected as the synthetic panel matures. |
| D25 | Engineering and UX polish | Lazy-load frontend routes, accept URL query parameters for Accounts Explorer filters, make segment table rows clickable drill-downs, add a Retention & Cohorts page, and add an MIT `LICENSE`. |
| D26 | App rename and logo | Product/display name changed from ChurnGuard AI to **Averta** across the UI, API title, scripts, README, docs, and reports. New custom brand mark: stylized "A" with a signal-pulse crossbar on a teal-to-navy tile (`frontend/src/components/Logo.tsx`), reused as the favicon (`frontend/public/favicon.svg`). Internal identifiers (Python package `churnguard`, CLI `churnguard-*`, `CHURN_GUARD_*` env vars, Docker container names, repository URL) are intentionally unchanged. |
| D27 | Dark mode | Added a persisted light/dark theme toggle in the header (`ThemeToggle.tsx`; `localStorage` key `averta-theme`; OS `prefers-color-scheme` default; pre-paint inline script in `index.html`). Theme is driven by a `dark` class on `<html>` plus CSS-variable token overrides in `index.css`; Recharts and heatmap colors use CSS variables so charts adapt without re-rendering. Also fixed observed-churn display semantics: monthly/segment/cohort rates only use fully observed snapshot months (label window closed by dataset end) so partially censored months with only known churners no longer show misleading rates such as 100%. |
| D28 | Free hosting architecture | Host the read-only demo as one same-origin container (`Dockerfile.deploy`): a multi-stage build compiles the React SPA with `VITE_API_BASE_URL=same-origin`, and FastAPI serves the SPA and API from `AVERTA_STATIC_DIR` (SPA-shell middleware for HTML navigations; JSON routes unchanged for `Accept: application/json`). Commit a compact ~9 MB synthetic runtime snapshot in `deploy/demo_artifacts/` so free hosts can build from GitHub without PostgreSQL; deploy via `render.yaml` free Blueprint (or any Docker host, including Hugging Face Spaces). Threshold Lab artifacts now load lazily and the account lookup / cohort / drift projections were slimmed (~350 MB RSS) to fit 512 MB free instances. |
| D29 | Analytics caching and request serialization | Deterministic analytics service methods use a per-instance LRU-style cache (48 entries) and a process-wide lock that releases unused allocator pages after each computation. This prevents a page's concurrent requests from stacking memory spikes on the 512 MB free tier and makes repeat loads near-instant on the 0.1 CPU instance. |
| D30 | Ask Averta with OpenUI | Add a grounded generative-UI analyst (`/assistant`) using OpenUI (`@openuidev/react-lang` 1.3, `zod` v4, `@openuidev/cli` generating `assistant_prompt.txt`). The model receives a compact deterministic analytics context and an allowlisted component library (`KpiRow`, `DataTable`, `BarChart`, `TrendChart`, `RiskAccounts`, `Callout`, `FollowUps`, `Heading`, `TextBlock`, `Stack`) and returns OpenUI Lang. Provider-agnostic OpenAI-compatible Chat Completions via `AVERTA_LLM_API_KEY` / `AVERTA_LLM_BASE_URL` / `AVERTA_LLM_MODEL` (Thesys Gateway fallbacks `THESYS_API_KEY` / `OPENAI_API_KEY`). Without a key the backend builds deterministic demo-template answers from the real analytics data (`demo: true`), so tests, local dev, and the free hosted demo work without secrets or cost. Non-streaming v1; 600-char questions; 12 requests/min per IP; no raw HTML or DB writes; synthetic, non-causal framing. |
| D31 | OpenUI Gateway + streaming upgrade (via OpenUI skill) | Installed the OpenUI skill (`npx skills add thesysdev/skills`, committed under `.agents/skills/openui` + `skills-lock.json`). Upgraded Ask Averta following its existing-app guide: inference defaults to OpenUI Gateway (`https://api.thesys.dev/v1`) using `THESYS_API_KEY` + `OPENUI_MODEL=google/gemini-4-hydrogen-free` (free model, created with the CLI), with the Gateway (`cloud: true`) system prompt (`]]>openui:config` + library spec + promptOptions + app instructions) so Autofix validates/corrects streamed OpenUI Lang; `reasoning_effort: low` + `max_tokens: 4096` for the reasoning free model; SSE streaming endpoint `/assistant/ask/stream` relayed to a hand-built chat UI with progressive `<Renderer isStreaming>` and a Stop button; prior completed turns sent back as raw OpenUI Lang (last 3 turns / 6 messages); Gateway error messages shown verbatim with fix hints; prompt options exported to `assistant_prompt_options.json` via `npm run openui:prompt`. Demo templates remain when no key is configured; advanced `AVERTA_LLM_*` override kept. |

## 6. Redesign decisions (Signal, 2026-12)

| ID | Decision | Resolution |
|---|---|---|
| D32 | Workspace URL architecture | Move the SPA workspace under `/app/*`; marketing pages at `/`, `/product`, `/model-and-data`, `/about`, `/updates`, `/demo` → `/app`. API paths stay at root. HTML navigations to legacy app paths redirect to `/app/...` preserving query strings; JSON requests are never redirected. |
| D33 | Signal design system | Adopt the blueprint tokens (`--av-*` light/dark, `--mk-*` marketing), Inter Variable + JetBrains Mono, 8 px actions / 12 px cards / 16 px dialogs / 20 px product window, Light/Dark/System themes + density in Preferences, accessible primitives, reduced motion. |
| D34 | Accounts aggregates + filtered CSV | Extend `GET /accounts` additively with filtered-set `aggregates`; add `GET /accounts/export.csv` streaming every filtered/sorted account. Frontend footer shows filtered aggregates; Export CSV uses the server endpoint; selected-row export stays client-side. |
| D35 | Router transitions with lazy routes | Render `BrowserRouter` with `useTransitions={false}` so URL updates and rendered route content stay in sync with React 19.3 + Suspense/lazy route chunks. |
| D36 | Contextual Ask Averta | Account context is passed client-side (`/app/assistant?account=ID` chip; the account reference is appended to the question when absent). No assistant API contract change; deterministic demo templates pick up the account ID. |

| D37 | Colour palette - Iris | Replace the teal/green Signal accent with **Iris** violet (light `#7c3aed`, hover `#6d28d9`, active `#5b21b6`; dark `#a78bfa`, hover `#c4b5fd`, on-accent `#1e1338`), marketing pulse `#a78bfa -> #60a5fa`, logo/favicon violet-to-navy (`#a78bfa -> #6d28d9 -> #0b1f33`). Replace the low-risk emerald semantics with slate (`#64748b` / `#94a3b8`, soft `#f1f5f9` / `#1e293b`) so no green remains in UI tokens, charts, risk pills, marketing art or OpenUI rendered tones (`emerald` tone name kept for schema compatibility and rendered slate). Fresh v3 screenshots re-captured with Iris. |

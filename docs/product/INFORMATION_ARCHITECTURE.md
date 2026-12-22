# Averta - Information Architecture

**Status:** Proposed blueprint for approval. No application code is changed by this document.
**Companion documents:** [Product Vision](PRODUCT_VISION.md) · [Design System](../design/DESIGN_SYSTEM.md) · [Reference Decisions](../design/REFERENCE_DECISIONS.md) · [Implementation Roadmap](../architecture/IMPLEMENTATION_ROADMAP.md)

> **Evidence convention**
> - **Observed** = verified in the live app, source routes, API contract, or research artifacts.
> - **Recommended** = proposed structure in this blueprint.
> - **Decision needed / Unknown** = must be confirmed before implementation.
>
> Route paths in this document are **recommendations**. Today the app owns `/`, `/accounts`, `/accounts/:accountId`, `/cohorts`, `/model`, `/assistant` plus `/docs`, `/redoc` and `* -> /` (Observed).

---

## 1. IA at a glance (Recommended)

Averta becomes one product with **two shells sharing one origin and one design system**:

```
averta (single origin, single-container deploy)
|
+-- PUBLIC MARKETING WEBSITE (/)                     static SPA routes, no auth
|   +-- /                    Home
|   +-- /product             Product overview (anchored capability sections)
|   +-- /model-and-data      Model & data (transparency, synthetic data, limitations)
|   +-- /about               Project, stack, open source, contact via GitHub
|   +-- /updates             (optional) What's new / changelog
|   +-- /demo                Redirect -> /app
|
+-- LIVE APPLICATION (/app)                           read-only demo workspace
|   +-- /app                 Revenue Command Center (overview)
|   +-- /app/accounts        Accounts Explorer
|   +-- /app/accounts/:id    Account 360
|   +-- /app/cohorts         Retention & Cohorts
|   +-- /app/model           Model Lab (sub-views via ?tab=)
|   +-- /app/assistant       Ask Averta
|   +-- /app/*               404 inside the app shell
|   +-- overlays             Command palette, account quick-view, Ask drawer (no route change except optional query)
|
+-- DEVELOPER / API SURFACE (root, API contract unchanged)
|   +-- /docs                Swagger UI (FastAPI built-in)
|   +-- /redoc               ReDoc (FastAPI built-in)
|   +-- /openapi.json        OpenAPI 3.1 contract
|   +-- /health              Health + serving summary
|   +-- /accounts, /analytics/*, /model/*, /assistant/*   JSON/SSE API
|
+-- REDIRECTS (HTML navigations only)
    /accounts, /accounts/:id, /cohorts, /model, /assistant  ->  /app + same sub-path
```

### 1.1 Why the app moves under `/app` (Recommended)

| Reason | Evidence |
|---|---|
| The marketing home needs `/`; today `/` is the Revenue Command Center (Observed). | `frontend/src/App.tsx`, live audit |
| App URLs currently collide with JSON API URLs (`/accounts`, `/accounts/:id`), which caused the Account 360 deep-link cache bug where a JSON fetch could receive the cached SPA HTML (Observed). | `research/averta-full-application-audit/REPORT.md` §10.1 |
| Moving SPA routes under `/app` lets the server reserve root paths for the API, docs, and public marketing pages without per-path `Accept` negotiation for the app. | `src/churnguard/api/main.py` SPA middleware |
| A single origin keeps the free single-container deployment (`Dockerfile.deploy`, `render.yaml`) and avoids CORS/subdomain work. | D28, audit §3.2 |
| Marketing links, app deep links, docs, and assistant citations can share one clean `/app/...` namespace. | This blueprint |

**Guardrails**
- API endpoints keep their current root paths and contracts (`GET /accounts`, `GET /accounts/{id}`, etc.).
- `/docs`, `/redoc`, `/openapi.json`, `/health` stay at the root and are linked from marketing and app.
- HTML requests (`Accept: text/html`) to legacy app paths redirect to `/app/...`; API requests to `/accounts` are never redirected.
- `/app/*` serves the SPA shell; unknown marketing paths render the marketing 404 page; unknown `/app/*` paths render the app-shell 404.
- The existing cache hardening (no-store + `Vary: Accept` on SPA documents; `cache: "no-store"` on API fetches) remains in force as defence in depth.

---

## 2. Marketing website sitemap (Recommended)

The marketing site is a **focused product-story site**, not a clone of a large SaaS catalogue. It uses a small number of routes with anchored sections, grounded in Stripe's editorial storytelling patterns but limited to Averta's actual scope (see `REFERENCE_DECISIONS.md`).

### 2.1 Route inventory

| # | Path | Page | Priority | Purpose / primary conversion | Primary CTA | Notes |
|---|---|---|---|---|---|---|
| M1 | `/` | **Home** | P0 | Explain Averta in one viewport; show real product; route to live demo, product detail, and proof | **Open live demo** (`/app`); secondary **Explore the product** (`/product`) | Light editorial body with ink-dark hero; sections: Hero, Problem, Product bento/overview, Proof metrics, Ask Averta highlight, Architecture dark band, Synthetic-data trust, Final CTA |
| M2 | `/product` | **Product overview** | P0 | Complete capability story for Revenue Command Center, Accounts & Account 360, Retention & Cohorts, Model Lab, Ask Averta; anchored subnav | **Open live demo** (`/app`) | Sticky in-page subnav with anchors: `#command-center`, `#accounts`, `#cohorts`, `#model-lab`, `#ask-averta`; each section = outcome heading + real screenshot/annotation + 3-4 capabilities + link to open the live surface |
| M3 | `/model-and-data` | **Model & data** | P0 | Technical credibility: model approach, evaluation metrics, threshold economics, explainability, drift, synthetic data, limitations; links to Model Lab, Model Card, Data Card, API docs | **Inspect Model Lab** (`/app/model`); secondary **Read API docs** (`/docs`) | Product-page grammar (eyebrow, outcome headline, proof metrics, alternating bands); clearly label metrics as of snapshot `2024-12-31`; no claims of production readiness |
| M4 | `/about` | **About the project** | P1 | Context: what Averta is, why InsightFlow is fictional, that data is synthetic, portfolio/project nature, stack, license, how to run locally, GitHub link | **View on GitHub**; secondary **Open live demo** | No invented team bios/contact forms; link to GitHub issues/profile via existing README link (`github.com/chouayaamen/churnguard-ai`) |
| M5 | `/updates` | **What's new** | P2 (optional) | Lightweight, static changelog: Frontend v2, Cohorts & Drift, Ask Averta OpenUI, future releases | **Open live demo** | Content sourced from `ROADMAP.md` / release notes; no dynamics, no auto-rotating carousel |
| M6 | `/demo` | **Demo redirect** | P1 | Stable short link used in README/social posts | Redirects to `/app` | Client-side or server 302; preserves `?utm_*`-style query only if needed; no page UI |

### 2.2 Deliberately absent marketing routes (Recommended)

| Route | Status | Rationale |
|---|---|---|
| `/pricing` | **Not built in v1** | Averta has no commercial offer or billing (Observed). Stripe's pricing page is a pattern only; do not fabricate tiers, fees, or plans. Revisit only if a real offer exists. |
| `/login`, `/signup`, `/contact-sales` | **Not built** | No auth, no sales team, no forms backend. Primary CTA is the live demo; secondary is GitHub. |
| `/customers`, `/case-studies` | **Not built** | No real customers. Use the synthetic InsightFlow portfolio evidence and real product metrics instead. Never invent logos or testimonials. |
| `/blog`, `/resources` hub, `/careers`, `/company` | **Not built** | No editorial engine or team pages. Resources are links in the footer to docs, model card, data card, architecture, GitHub. |
| `/legal/privacy`, `/legal/terms` | **Not built unless required** | No data collection beyond anonymous page serving; no cookies/analytics observed. License is MIT (`LICENSE`). If hosting adds logging/tracking, add a minimal privacy note then. |
| `/docs` (custom marketing docs) | **Reuse existing** | FastAPI Swagger at `/docs` and ReDoc at `/redoc`; long-form docs stay in the GitHub repository. |

### 2.3 Home page section plan (Recommended)

| # | Section | Role | Content grounded in real evidence | Visual treatment |
|---|---|---|---|---|
| 1 | **Hero** | Positioning + conversion | Eyebrow proof ("Synthetic InsightFlow portfolio · 12,138 scored accounts · snapshot 2024-12-31"); H1 "Know which accounts are slipping - before renewal."; subhead; primary CTA **Open live demo**, secondary **Explore the product**; real app product window (dark theme Command Center or Account 360) | Ink-dark canvas `#06121f`, hairline grid guides, original violet "signal pulse" line art, product window with soft shadow |
| 2 | **The problem** | Tension | "Churn dashboards show a score. They rarely show the revenue at stake, the reason, and what to check next." | Light editorial band; two-column copy + 3 compact proof cards (exposure -> reason -> next review) |
| 3 | **Product bento** | Breadth | 5-6 interactive cards: Revenue Command Center, Accounts & Account 360, Retention & Cohorts, Model Lab, Ask Averta, API & lineage. Each opens an accessible detail dialog (description, 3-5 checkmarked capabilities, CTA "Open live view", real metric/screenshot) | White canvas, 1px hairline borders, 12-16 px radius cards, violet accent on dialog CTA; no copy of Stripe's illustrations |
| 4 | **Proof metrics** | Credibility | 4 selectable metrics using real values: 12,138 scored accounts / $3.53M MRR; 2,703 high-risk accounts / $562K high-risk MRR (16.0%); ROC-AUC 0.765 / PR-AUC 0.160; 4.22x top-5% churn capture lift; 7 backtest folds (mean ROC-AUC 0.799). Include a "Synthetic data" note. | One active metric at a time with a simple chart/visual below; interactive but keyboard accessible; no autoplay |
| 5 | **Ask Averta** | Differentiator | Grounded OpenUI generative UI; 10 allowlisted components; deterministic demo templates; live-model optional | Product window / chat mock using real demo answer ("High-risk MRR by segment") |
| 6 | **Under the hood** | Technical depth | Pipeline Generate -> Validate -> Snapshots & Labels -> Train & Backtest -> Explain -> Score -> Serve; PostgreSQL 17, FastAPI, Parquet, scikit-learn HistGradientBoosting, SHAP, React, OpenUI; 171 backend tests (README) | Ink-dark band matching Linear's dark-mode discipline; node diagram + short terminal snippet; no fake infrastructure metrics |
| 7 | **Honest by design** | Trust | Synthetic data only; censored labels excluded from churn rates; cells with <25 accounts suppressed; non-causal contributions/playbooks; hypothetical scenario; ranking-signal caveat | Soft band with three to four short commitment cards + link to `/model-and-data` |
| 8 | **Final CTA** | Conversion | "Explore the live demo." + "No sign-up. Read-only. Synthetic data." Buttons: Open live demo / View on GitHub | Soft surface band; compact; no fake pricing |
| 9 | **Footer** | Navigation / trust | Product, Project, Resources, Data notes groups (<= 20 links); MIT license; "Synthetic data" + snapshot date | Ink or soft surface, hairline column rules |

### 2.4 `/product` page outline (Recommended)

Sticky subnav: `Overview · Revenue Command Center · Accounts & Account 360 · Retention & Cohorts · Model Lab · Ask Averta`. Each capability section uses the same grammar:

1. Eyebrow label (capability name).
2. Outcome headline + one-sentence value.
3. Real product screenshot or composed visual (not stock photography) with 2-4 annotation callouts on desktop.
4. Three to five capability bullets grounded in observed features.
5. Metric or "what it answers" strip.
6. Text link: "Open Revenue Command Center in the demo ->" deep-linking to `/app/...`.

### 2.5 `/model-and-data` (Model & data) page outline (Recommended)

- Hero: eyebrow "Model transparency"; H1 "A churn model you can interrogate."; subhead with selected model, snapshot, and synthetic-data statement; CTA "Inspect Model Lab" + "API docs".
- Metric strip: ROC-AUC 0.765 · PR-AUC 0.160 (base 3.84%) · precision 9.4% / recall 51.4% at threshold 5.6% · Brier 0.0349 · top-5% lift 4.22x · PSI 0.101 moderate.
- Sections: "How the score is built" (24 features, chronological splits with 61-day embargo, regularized HistGradientBoosting, validation-only selection); "Thresholds are a business choice" (cost $2,400 FN / $150 FP, capacity 5%, validation-derived bands low <5.18%, medium 5.18-5.61%, high >=5.61%); "Why this account?" (SHAP, permutation, baseline-replacement, non-causal note); "What changes over time" (rolling-origin backtest, PSI drift, expected `tenure_days` shift); "Synthetic data & limits" (15,000 accounts, 27.9M activity events, 163,333 snapshots, censoring, ranking-signal caveat, no fairness evaluation, single currency).
- Links: `/app/model`, `/docs`, GitHub `docs/MODEL_CARD.md`, `docs/DATA_CARD.md`.

### 2.6 Marketing navigation hierarchy (Recommended)

**Desktop header (64 px, ink-dark over hero, solid/soft on scroll):**

```
[Averta logo]    Product   Model & data   About   Updates(optional)   Docs↗        [GitHub]  [Open live demo ->]
```

- Maximum 4-5 text links + 1 secondary icon/text link + 1 primary button.
- No mega-menu with 30+ products. `Product` is a single link to `/product`; a small dropdown is not needed in v1. (If later needed, a compact 2-column menu with 5 capability links + 1 CTA is the maximum.)
- `Docs↗` opens `/docs` (API reference); architecture/model docs are linked from `/model-and-data` and the footer/GitHub.
- Active page marked by text color + subtle underline or dot; hover/focus states use violet accent.

**Mobile header (56 px):** logo + menu button (44x44 target). Opens an accessible full-screen/slide-over sheet with large 18 px rows, close button, pinned **Open live demo** CTA at the bottom. `aria-expanded`, focus trap, `Esc` closes, body scroll locked.

**Footer columns (4 groups, <= 20 links):**

| Group | Links |
|---|---|
| Product | Product overview (`/product`), Model & data (`/model-and-data`), Open live demo (`/app`), API docs (`/docs`) |
| Project | About (`/about`), GitHub repository, Architecture, Roadmap / What's new (`/updates`) |
| Evidence | Model card, Data card, Limitations (`/model-and-data#limits`), Changelog/Updates |
| Notes | Synthetic InsightFlow portfolio, Snapshot `2024-12-31`, MIT License, Built with FastAPI + React |

All external GitHub docs links must point to real files in the repository; no placeholder links.

---

## 3. Application sitemap

### 3.1 Route inventory (Recommended)

| # | Path | Page / surface | Data sources (Observed APIs) | Priority | Notes |
|---|---|---|---|---|---|
| A1 | `/app` | **Revenue Command Center** | `/health`, `/analytics/summary`, `/analytics/mrr-at-risk-history`, `/analytics/renewals`, `/analytics/risk-movers`, `/analytics/risk-value-matrix`, `/analytics/segments`, `/analytics/retention-scenario` | P0 | App home; snapshot freshness chip; drill-down links into A2 |
| A2 | `/app/accounts` | **Accounts Explorer** | `/accounts` (search, risk_band, plan, company_size, billing_cycle, min_probability, sort, limit, offset), `/analytics/summary` (band counts) | P0 | URL-driven query state; built-in preset views; quick-view drawer |
| A3 | `/app/accounts/:accountId` | **Account 360** | `/accounts/{id}`, `/accounts/{id}/history`, `/accounts/{id}/explanation?top_n=8` | P0 | Invalid ID -> inline invalid state; 404 -> clean "Account not found"; back to `/app/accounts` preserving list query where possible |
| A4 | `/app/cohorts` | **Retention & Cohorts** | `/analytics/cohorts?max_months=12` (3-24 allowed) | P1 | URL param `months`; heatmap drill-downs if supported; link to high-risk accounts |
| A5 | `/app/model` | **Model Lab** | `/model/info`, `/model/report`, `/model/explain`, `/model/dataset`, `/model/drift`, `/model/threshold-analysis` | P1 | Sub-view via `?tab=performance\|threshold\|explainability\|drift\|data\|limitations`; threshold params `cost_fn`, `cost_fp`, `capacity`; explain `account` |
| A6 | `/app/assistant` | **Ask Averta** | `/assistant/status`, `POST /assistant/ask/stream` (SSE) | P1 | Optional `?q=` prefill and `?account=` context (context may be passed as prompt text in v1); history kept in memory/session |
| A7 | `/app/*` | **Not found (app shell)** | none | P1 | Friendly full-page state inside shell: "This page doesn't exist" + links to Overview / Accounts / Ask Averta |
| A8 | Redirect `/app/settings`? | **Not in v1** | localStorage only | Deferred | Theme (Light/Dark/System) and density live in a Preferences popover in the shell. A full settings page is unnecessary without users/workspaces. |

### 3.2 Global surfaces inside `/app` (no dedicated route)

| Surface | Trigger | Purpose | Data | Notes |
|---|---|---|---|---|
| **Sidebar** | Persistent >= 1024 px; drawer < 1024 px | Primary navigation + snapshot/model status | `/health` | Collapsible to icon rail at 1024-1279 px; expanded 248 px at >= 1280 px; state persisted in localStorage |
| **Command palette** | `Ctrl/Cmd + K` or search field in sidebar/topbar | Jump to page, search account ID, run preset view, ask Averta, toggle theme | `/accounts?search=...`, `/health` | Keyboard-first; fuzzy match; groups: Navigate / Accounts / Views / Actions; `Esc` closes; focus restored |
| **Account quick-view drawer** | Preview icon/button on a table row or risk mover (hover/focus reveals) | Triage accounts without leaving the list; previous/next within current page/filtered set; "Open full account" | `/accounts/{id}`, `/history`, `/explanation` | Reuses Account 360 sections in compact form; deep-linkable optional `?preview=:id`; focus trap, Esc closes |
| **Ask Averta drawer** (later phase) | "Ask Averta" button on Account 360 / command palette | Contextual question about current page/account | `/assistant/ask/stream` | Carries visible context chip ("Asking about Account #12136"); can expand to `/app/assistant`; no auto-send |
| **Preferences popover** | Utility button (theme icon / avatar-less menu) | Theme: Light / Dark / System; table density: Comfortable / Compact | `localStorage["averta-theme"]`, `averta-density` | Reuses existing theme mechanism; no user profile |
| **Toasts** | Export complete, copy link/IDs, errors | Non-blocking feedback | client-side | Optional in early phases; required for copy/export actions |
| **Snapshot/freshness chip** | Overview header, Model Lab, sidebar footer | "Snapshot 2024-12-31 · Synthetic data" + refresh action | `/health`, TanStack Query invalidation | Do not imply live streaming data; snapshot date is the truth |

### 3.3 Built-in Accounts views (Recommended presets, no persistence required)

These appear in the Accounts view selector, the sidebar "Views" section (optional), and the command palette. They are **URLs** into `/app/accounts` using existing API filters (Observed: `risk_band`, `plan`, `company_size`, `billing_cycle`, `sort`, `search`; `min_probability` exists in API and can be surfaced).

| View name | URL parameters | Answers |
|---|---|---|
| All accounts | `/app/accounts?sort=priority_desc` | Full ranked book |
| High-risk renewals | `/app/accounts?risk_band=high&sort=renewal_asc` | Nearest high-risk renewals first |
| Top priority | `/app/accounts?sort=priority_desc&limit=25` | Default triage list |
| Enterprise at risk | `/app/accounts?risk_band=high&plan=enterprise&sort=mrr_desc` | Largest high-risk enterprise revenue |
| Starter watchlist | `/app/accounts?risk_band=high&plan=starter&sort=probability_desc` | Highest-probability Starter accounts |
| Rising risk (movers) | Overview section / `/app/accounts?risk_band=high&sort=probability_desc` (approximation) | Accounts with elevated risk; exact mover list stays on Overview unless API filter is added |

Saved/custom views: **not in v1 backend scope**. If added later: localStorage personal saved views (name + query string) with an explicit "Saved in this browser" label; shared views require auth/backend (Deferred, Decision P4).

### 3.4 URL state specification (Recommended)

| Page | Parameter | Values / format | Default | Notes |
|---|---|---|---|---|
| Accounts | `search` | string (<= 50 chars, account ID search) | empty | Debounced input writes URL with `replace`; filter clicks use `push` |
| Accounts | `risk_band` | `high \| medium \| low` | `all` | Tab filter |
| Accounts | `plan` | `enterprise \| professional \| starter` | `all` | Select |
| Accounts | `company_size` | `large_enterprise \| medium_business \| small_business \| startup` | `all` | Select |
| Accounts | `billing_cycle` | `annual \| monthly` | `all` | Select |
| Accounts | `min_probability` | 0..1 | none | Optional advanced filter if surfaced in UI |
| Accounts | `sort` | `priority_desc \| probability_desc \| probability_asc \| mrr_desc \| renewal_asc \| risk_rank_asc` | `priority_desc` | Column headers map to sort param (ascending variants for probability only today; do not invent others) |
| Accounts | `limit` | 10, 25, 50, 100 | `25` | Rows per page |
| Accounts | `offset` | integer >= 0 | `0` | Reset to 0 when any filter/search/sort/limit changes |
| Accounts | `preview` | account id | none | Opens quick-view drawer (optional) |
| Account 360 | path `:accountId` | positive integer | - | Non-numeric -> "Invalid account"; missing -> "Account not found" (no retry) |
| Command Center | `plan`, `size`, `cycle` | same values / `all` | `all` | Drive MRR-at-risk history and segment context? (v1: at least MRR-at-risk filters; keep naming consistent) |
| Command Center | `movers` | `up \| down` | `up` | Risk movers direction |
| Command Center | `segment` | `plan \| size \| cycle` | `plan` | Segment breakdown dimension |
| Command Center | `scenario_band`, `coverage`, `success` | band; 0.1-1 step .05; 0-.5 step .05 | `high`, `1`, `0.2` | Scenario Lab; validate against API bounds |
| Model Lab | `tab` | `performance \| threshold \| explainability \| drift \| data \| limitations` | `performance` | Deep-linkable sub-views |
| Model Lab | `cost_fn`, `cost_fp`, `capacity` | API bounds (500-5000 step 100; 25-500 step 25; 0.01-0.2 step 0.01 in UI) | `2400`, `150`, `0.05` | Threshold Lab; only meaningful with `tab=threshold` |
| Model Lab | `account` | account id from explain list | first option | Explainability local account selection |
| Cohorts | `months` | integer 3-24 | `12` | Maps to API `max_months` |
| Ask Averta | `q` | string <= 600 | empty | Optional prefill; avoid auto-submitting on load |
| Ask Averta | `account` | account id | none | Context chip; appended to grounded prompt/context (see Roadmap) |

Rules: invalid/unknown param values fall back to defaults without crashing; unknown extra params are ignored; URL writes use `replace` for high-frequency changes (search typing, sliders) and `push` for discrete navigation/filter commits; copy-link actions include the current query string.

### 3.5 Account 360 back-navigation and "return to list"

When arriving from Accounts, the back link should return to `/app/accounts` with the previous list query preserved (e.g., via `location.state.from` or a `from` query param). If opened directly, the link goes to `/app/accounts`. Do not rely on browser history alone (direct links have none).

---

## 4. Navigation hierarchy (Recommended)

### 4.1 Marketing shell (public)

```
Header:  Logo(/)
         Product(/product)  Model & data(/model-and-data)  About(/about)  Updates(/updates, optional)  Docs(/docs, external-style)
         GitHub(external icon/link)  [Open live demo ->](/app)
Mobile:  Logo + Menu button -> full-screen sheet: same links + pinned [Open live demo] button
Footer:  Product | Project | Evidence | Notes  + MIT License + synthetic-data/snapshot note
```

- The marketing header is **not sticky over the entire page** in the Linear/Stripe sense? Recommendation: sticky but compact (64 px) with translucent ink background only after scroll; on the hero it sits on ink; on light sections it becomes light with a hairline border. One consistent behavior across breakpoints.
- Subnav on `/product` (and optionally `/model-and-data`): a 48 px sticky anchor bar with horizontally scrollable chips on mobile, active section indicator, `Docs`/`Open demo` at the end.
- Breadcrumbs on marketing subpages are not needed; the logo returns home.

### 4.2 App shell (workspace)

```
+--------------------------------------------------------------+-----------------------------+
| Sidebar (248 px expanded / 60 px rail / drawer on <1024)     | Topbar (56 px)              |
|  Averta logo  [collapse]                                     |  Breadcrumb / page title    |
|  Workspace chip: "InsightFlow demo" · Synthetic               |  Context: snapshot chip      |
|  [ Search...                         Ctrl K ]                |  Ask Averta (drawer, later)  |
|                                                              |  Preferences (theme/density) |
|  WORKSPACE                                                   |                              |
|   Overview            /app                                   |                              |
|   Accounts            /app/accounts                          |                              |
|   Retention & Cohorts /app/cohorts                           |                              |
|   Model Lab           /app/model                             |                              |
|   Ask Averta          /app/assistant                         |                              |
|                                                              |                              |
|  VIEWS (built-in presets, collapsible)                       |                              |
|   High-risk renewals                                          |                              |
|   Enterprise at risk                                          |                              |
|   Top priority                                               |                              |
|                                                              |                              |
|  -------- bottom --------                                    |                              |
|  Live model: HistGradientBoosting · snapshot 2024-12-31      |                              |
|  API docs ↗   GitHub ↗                                        |                              |
+--------------------------------------------------------------+-----------------------------+
| Main content: max width none; padded 16 / 24 / 32 px; page header + sections               |
+--------------------------------------------------------------+-----------------------------+
```

**Sidebar rules**
- Expanded 248 px at >= 1280 px; icon rail 60 px (tooltips + accessible labels) at 1024-1279 px, user can expand (remembered); off-canvas sheet < 1024 px with overlay, focus trap, Esc close.
- Active item: `--av-bg-muted` pill/row + violet left indicator/icon; `aria-current="page"`.
- Workspace chip is informational ("InsightFlow demo · Synthetic") - **no fake workspace switcher dropdown**. If a dropdown is added later it can only contain real items (e.g., theme, docs).
- `Views` are deep links (no save/delete UI until persistence exists). Optional "Save this view" in Accounts may appear only after persistence is implemented (Phase 3+ / localStorage, labelled personal).
- Bottom status block reads `/health`; on error shows a quiet "API unavailable" state with retry rather than a fake "Live".

**Topbar rules**
- 56 px tall, sticky, translucent surface with 1px bottom border and backdrop blur only when content scrolls under it.
- Left: breadcrumb on Account 360 (`Accounts / Account #12136`) or page title; mobile shows menu button + truncated page title.
- Right (>= 640 px): snapshot/freshness chip (`Snapshot 2024-12-31`), Ask Averta button (opens `/app/assistant` in v1; drawer in later phase), Preferences popover button (theme + density). No fake avatar, no notifications bell, no multi-user controls.
- On mobile: menu button, page title, a single "more" or preferences button; snapshot chip moves into the page header content.

**Command palette (Ctrl/Cmd+K)** groups:
1. **Navigate:** Overview, Accounts, Retention & Cohorts, Model Lab, Ask Averta, Product site (marketing home).
2. **Accounts:** typing digits/queries searches `/accounts?search=...` (live, max 50 chars) and shows top matches with Account 360 links.
3. **Views:** built-in preset views (see 3.3).
4. **Actions:** toggle theme, open API docs, copy current URL, ask Averta about the current page/account (later phase).
No actions that do not exist today (no "Create", "Assign", "Delete").

**Keyboard shortcuts (Recommended, documented in palette footer / `?` sheet):**

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + K` | Open command palette |
| `/` | Focus account search (when not typing in a field) |
| `G` then `O` / `A` / `C` / `M` / `S` (optional) | Go to Overview / Accounts / Cohorts / Model Lab / Ask Averta |
| `T` (optional) | Toggle light/dark (in addition to Preferences) |
| `Esc` | Close palette/dialog/drawer/popover |
| Arrow keys / Enter | Navigate and activate menu, tab, combobox, and palette items |

Do not implement shortcut chording in v1 unless it stays cheap; `Ctrl/Cmd+K`, `/`, `Esc`, and standard widget keyboard behavior are the must-haves.

### 4.3 App 404 and error hierarchy

| Condition | Surface | Copy | Action |
|---|---|---|---|
| Invalid account ID (`/app/accounts/abc`) | Inline page card | "Invalid account - The account ID in the URL is not valid." | Button: Back to accounts |
| Account not found (API 404) | Inline page card | "Account not found - Account #999999 was not found in the current snapshot." | Back to accounts; **no Retry** |
| Account API/network error | Inline page card | "Account unavailable - <friendly message>" | Retry + Back to accounts |
| Unknown `/app/*` route | App shell 404 | "We couldn't find that page." + links | Overview / Accounts / Ask Averta |
| Unknown marketing URL | Marketing 404 | "Page not found." | Home / Product / Open live demo |
| API unavailable | Global banner + per-section error cards | "The Averta API can't be reached right now." | Retry |
| Snapshot/model unavailable | Overview/Model Lab | Existing `ErrorState` pattern, humanized | Retry |
| Assistant not configured | Ask Averta banner (existing) | "Demo templates - no API key" + setup hint | Suggested questions still work |
| Assistant stream error | Inline in conversation turn | Gateway/error message + fix hint (per D31) | Retry question |

---

## 5. Page responsibilities

### 5.1 Marketing pages

| Page | Primary question it answers | Must include | Must not include | Primary CTA | Success signal |
|---|---|---|---|---|---|
| **Home `/`** | What is Averta and why should I care? | H1 + subhead + CTAs + real product visual; problem; capability bento; real proof metrics; Ask Averta; architecture; honest-by-design; final CTA; footer | Fake logos/testimonials/pricing; autoplay carousels; stock photos; unsupported claims | Open live demo (`/app`) | Visitor opens `/app` or `/product` |
| **Product `/product`** | What can I do inside Averta? | 5 capability sections with real visuals, capabilities, "what it answers", deep link to live surface; sticky anchor subnav | Feature lists for nonexistent capabilities (alerts, CRM sync, auth, export of everything) | Open live demo / Open specific live view | Click-through to `/app` surface |
| **Model & data `/model-and-data`** | Can I trust the model and the numbers? | Metrics, split/threshold policy, explainability, drift/backtest, synthetic data + limits; links to Model Lab, `/docs`, model/data cards | Production-readiness claims, fairness/compliance claims, "calibrated probability" claims | Inspect Model Lab (`/app/model`) | Opens Model Lab or docs |
| **About `/about`** | What is this project and how was it built? | Purpose, fictional company note, synthetic data, stack, license, repo link, how to run | Unverifiable personal claims, contact forms, team pages | GitHub repo | Opens GitHub |
| **Updates `/updates`** (optional) | What changed recently? | Dated entries from real roadmap history (Frontend v2, v2.1, Ask Averta, upcoming redesign) | Auto-rotating carousel, fake announcements | Open live demo | Reads / opens demo |

### 5.2 Application pages

| Page | Primary question | Above-the-fold answer | Depth / evidence | Primary actions | States to design |
|---|---|---|---|---|---|
| **Overview `/app`** | Where is our revenue at risk and what changed? | Snapshot chip + 5 KPI tiles (Active accounts, Total MRR, High-risk MRR exposure, MRR at risk, Renewing next 3 months) + "what changed" movers summary | MRR at risk over time; Renewal calendar; Risk movers (rising/falling); Risk x Value matrix; Segment breakdown; Scenario Lab | Adjust filters/scenario (URL-synced), drill to Accounts/Account 360, refresh | loading skeletons, empty filter results, API error, stale snapshot |
| **Accounts `/app/accounts`** | Which accounts should I look at and how do I slice them? | Filter bar (search, risk tabs, plan/size/cycle, sort, reset, export) + result count + dense table | Rows: rank, account + plan/cycle/size, probability, risk band, priority, MRR, renewal + urgency, risk delta, top driver; footer aggregation; pagination | Filter/sort/search, preset view, preview drawer, open Account 360, export CSV of filtered set, copy IDs | loading rows, zero results (with "Clear filters"), API error, invalid URL params |
| **Account 360 `/app/accounts/:id`** | Why is this account risky and what should we review? | Sticky header: Account #, risk band, plan/billing/size/industry, MRR, renewal, probability, rank; tabs/anchors | Overview (KPIs + why-now + trend), Drivers (table + chart + contributor context), Signals (usage/support/payments), Playbook (suggested actions), Context (model/snapshot/threshold/bands) | Ask Averta about account (later), back to list, navigate next/prev (from drawer), open Model Lab "How scores work" | loading skeleton, 404 not found, invalid ID, API error, partial section error (history/explanation) |
| **Retention & Cohorts `/app/cohorts`** | How does observed churn evolve by cohort age? | 4 KPI tiles + month-range control + heatmap legend | Heatmap (8 cohorts x M0-M11 default), summary table, latest cohort tile, worklist link | Change month range (URL), hover/focus cells for details, open summary table, open high-risk accounts | suppressed/blank cells explained, no data for short cohort, API error |
| **Model Lab `/app/model`** | How does the model perform, and what are its economics and limits? | Model banner + subnav tabs + performance summary when `tab=performance` | Performance, Threshold Lab, Explainability, Monitoring & Drift, Data & Pipeline, Limitations | Change tabs/params (URL), adjust threshold sliders, select explain account, copy link, chart/table view | tab loading, threshold recompute loading/error, no local explanation, API error |
| **Ask Averta `/app/assistant`** | Can I ask a plain-English follow-up? | Status banner (demo/live) + composer + suggested questions + explanation of grounded OpenUI | Streamed answer cards (KPI/table/chart/callout/follow-ups/account cards), conversation history, info cards (how it works, guardrails, enable live AI) | Ask question, click suggested/follow-up, stop stream, clear, open account card, expand to full page | idle/empty, streaming, stopped, error, rate-limited, not configured (demo), clear |

### 5.3 Content & microcopy ownership

- **Snapshot/freshness:** Every app page that shows data must state the snapshot date in the topbar/page header; marketing metrics must state the same date/source.
- **Disclaimers:** Keep synthetic-data and non-causal wording adjacent to the affected UI (drivers, playbook, scenario, assistant answers, drift), not only in a footer. Shorten wording where possible without losing meaning.
- **Terminology consistency (Recommended):**
  - "High risk / Medium risk / Low risk" (not "critical" or other invented tiers).
  - "60-day churn probability" (not "likelihood score").
  - "Priority score (heuristic)" whenever the number is shown.
  - "Scenario Lab - hypothetical" (not "forecast").
  - "Suggested playbook" (not "tasks" or "actions" that imply workflow).
  - "Ask Averta" (not "AI assistant" in nav; can describe it as a grounded analyst).
  - "InsightFlow demo portfolio · Synthetic" for the workspace context.

---

## 6. User journeys

### J1 - Recruiter / portfolio reviewer: "Is this real and can I try it fast?" (Recommended)

```
Search / GitHub / LinkedIn
  -> Marketing Home (/)
     sees outcome headline, real product window, live proof metrics (< 10 s)
  -> [Open live demo] -> /app (no sign-up)
     Overview loads: snapshot chip, 5 KPIs, MRR exposure, risk movers
  -> clicks top risk mover -> /app/accounts/12136 (Account 360)
     sees 34.9% probability, renewal in 12 days, +32.0 pts change,
     top driver "Days since last successful payment", playbook, model context
  -> asks Ask Averta (either /app/assistant or later drawer)
  -> optionally visits /model-and-data marketing page or /app/model -> Limitations
  -> GitHub star / share URL
```

Key requirements: fast cold start message for Render free tier (e.g., subtle "waking the demo" state), demo answers work without API key, all deep links survive reload, no horizontal overflow on mobile.

### J2 - Revenue Manager: weekly exposure review (Recommended)

```
/app (Overview)
  -> scans KPI strip (Active accounts, Total MRR, High-risk MRR exposure, MRR at risk, Renewing next 3 months)
  -> filters MRR-at-risk trend to a plan; shares URL with finance colleague
  -> spots rising high-risk MRR in Renewal Calendar (next 3 months)
  -> switches Risk movers to Rising; clicks Account #12136
  -> Account 360: Reads "Why This Account, Why Now", checks Risk Driver Breakdown and Suggested Playbook
  -> Back to overview / Accounts preset "High-risk renewals" -> exports filtered CSV / copies IDs
  -> Scenario Lab: changes band/coverage/success rate, copies hypothetical link (with disclaimer)
```

Key requirements: URL-synced filters and scenario; chart-to-accounts drill-downs; clear freshness/snapshot; numbers consistent across pages (single API truth).

### J3 - CSM: triaging a book of accounts (Recommended)

```
/app/accounts?risk_band=high&sort=renewal_asc (preset "High-risk renewals")
  -> scans table: rank, probability, renewal urgency, MRR, top driver
  -> opens quick-view drawer on row (preview icon)
     -> reads summary, driver highlights, playbook
     -> Next account in drawer (retains table scroll & filter)
  -> opens full Account 360 for one account; uses "Ask Averta" (later) to summarise
  -> returns to list with filters intact (back link preserves query)
  -> selects rows -> Export CSV (filtered set) / Copy IDs
```

Key requirements: dense but readable table, keyboard/row preview, quick-view drawer, URL state, no context loss.

### J4 - Data Scientist / technical reviewer: "Should I trust this model?" (Recommended)

```
GitHub README or /model-and-data (marketing)
  -> reads metrics + limitations; clicks "Inspect Model Lab" -> /app/model
  -> Performance: candidate comparison, test metrics, calibration, monthly stability, rolling-origin backtest
  -> Threshold Lab: adjusts missed-churner cost / outreach cost / capacity -> watches metrics and curves recompute; URL captures params
  -> Explainability: selects an account -> SHAP + baseline-replacement explanations
  -> Monitoring & Drift: score PSI 0.101, tenure_days drift explanation
  -> Data & Pipeline: dataset version, seed, splits, row counts, feature groups
  -> Limitations: reads non-causal, calibration, sample-size, segmentation, operational caveats
  -> compare with /docs (OpenAPI) and GitHub MODEL_CARD/DATA_CARD
```

Key requirements: URL-addressable tabs and parameters, honest labels, tables readable at 13 px+, export/copy for evidence, mobile at least readable (not necessarily full analysis).

### J5 - Any user: ad-hoc question via Ask Averta (Recommended)

```
Entry points: /app/assistant (nav), suggested question, command palette ("Ask Averta"),
              later: contextual drawer from Account 360 / Accounts
  -> live demo: banner explains "Demo templates - no API key"; suggestions work deterministically
  -> types/chooses "Which segments carry the most high-risk MRR?"
  -> SSE streams answer rendered as heading, KPI row, chart, tables, callout, follow-ups
  -> clicks follow-up "Show the top rising-risk accounts"
  -> clicks an account card -> Account 360
  -> Clear resets conversation; refresh does not persist history in v1 (session persistence recommended later)
```

Key requirements: remove duplicate suggestion buttons; clear demo/live status; streaming/Stop/error states; citations/links where supported; no free-form HTML injection outside OpenUI library.

### J6 - Mobile quick check (Recommended)

```
Mobile browser -> / (marketing) -> Open live demo -> /app
  -> 56 px topbar + hamburger opens drawer nav (no horizontal page overflow)
  -> KPIs stack single column; charts full-width; risk movers become compact list cards (not a 960 px table)
  -> Accounts: search + filter sheet; table scrolls only inside its container with sticky first column;
     or row-card mode <= 640 px
  -> Account 360: header + KPI cards stack; tabs sticky; drivers table fits via card rows
  -> Ask Averta: single-column chat, composer pinned safely above safe-area
```

Key requirements: no document-level horizontal overflow at 360/390; 44 px touch targets on marketing and key app controls; readable tables (no 9 px type to force fit).

### J7 - First-time marketing visitor explores depth via bento & proof (Recommended)

```
/ hero -> scroll to bento -> opens "Model Lab" card dialog (accessible modal)
  -> reads checklist + real metric (ROC-AUC 0.765) -> [Open Model Lab] -> /app/model?tab=performance
  -> back -> Proof metrics tab "Top-5% churn capture lift" -> sees 4.22x caption + chart -> /model-and-data for detail
  -> final CTA -> /app
```

---

## 7. Legacy redirects and URL compatibility (Recommended)

| Old app path (HTML navigation) | New destination | Handling |
|---|---|---|
| `/` (old app home) | `/` is now marketing; old app home not redirected | Existing bookmarks to `/` land on marketing; primary CTA leads to `/app` |
| `/accounts` + query | `/app/accounts` + same query | 302/HTML redirect preserving query string |
| `/accounts/:id` | `/app/accounts/:id` | 302/HTML redirect |
| `/cohorts` + query | `/app/cohorts` + same query | 302/HTML redirect |
| `/model` + query | `/app/model` + same query | 302/HTML redirect. The marketing Model & data page deliberately uses `/model-and-data` so `/model` can keep redirecting legacy app bookmarks cleanly to `/app/model` (the API remains at `/model/*`). |
| `/assistant` | `/app/assistant` | 302/HTML redirect |
| `/accounts?search=...` API fetch | `/accounts?...` JSON API unchanged | API not redirected |

**Important:** During the transition phase, keep a redirect test matrix in CI for every old path (with and without query strings, HTML vs JSON Accept). Legacy app paths `/cohorts`, `/model`, `/assistant` redirect to `/app/...`; marketing pages use `/product`, `/model-and-data`, `/about`, `/updates` so there is no ambiguity.

---

## 8. Content inventory & source of truth (Recommended)

| Content | Source of truth | Used on |
|---|---|---|
| Live snapshot numbers (accounts, MRR, bands, renewals, movers, cohorts) | API at runtime (`/analytics/*`, `/accounts*`, `/model/*`) | App |
| Static marketing proof metrics | Snapshot `2024-12-31` audit + `reports/modeling_report.json` / `models/metadata.json`; label with snapshot date | Marketing Home, `/product`, `/model-and-data` |
| Model metrics & limitations | `reports/modeling_report.json`, `reports/explainability_report.json`, `docs/MODEL_CARD.md`, `docs/DATA_CARD.md`, `/model/*` endpoints | Marketing model page, Model Lab, `/app/assistant` context |
| Dataset lineage | `deploy/demo_artifacts/data/processed/manifest.json` / `docs/PHASE*_REPORT.md` | Model Lab Data & Pipeline, marketing architecture section |
| Screenshots/visuals | Fresh captures of the redesigned app (not current outdated screenshots) | Marketing bento, product sections, model page |
| Updates/changelog | `docs/ROADMAP.md` + release notes; static list | `/updates` (optional) |
| Documentation links | GitHub repo `docs/` (Model Card, Data Card, Architecture, Roadmap) and API docs `/docs` | Marketing footer, model page, About, app sidebar |

Avoid duplicating volatile numbers in many marketing components: centralize them in one typed `marketingFacts` module (frontend) with the snapshot date; mark each as sourced from the demo snapshot.

---

## 9. Open IA decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| IA1 | App URL prefix | `/app` (single origin) vs subdomain `app.*` vs keep app at root with marketing at `/welcome` | **`/app`** |
| IA2 | Marketing model page path | `/model` (ambiguous with legacy app path) vs `/model-and-data` vs `/trust` | **`/model-and-data`** (keeps `/model` -> `/app/model` legacy redirect clean; terminology matches "Model & data") - adopted throughout this blueprint |
| IA3 | Marketing Updates page | Build `/updates` in v1 vs defer | Defer to Phase 8 P2; link to GitHub ROADMAP/README until then |
| IA4 | Saved views persistence | URL + built-in presets vs localStorage personal views vs shared backend | Built-in presets + URL in v1; localStorage personal views optional in Phase 3; shared only if auth exists |
| IA5 | Ask Averta drawer in v1 | Dedicated page only vs page + drawer | Page in earlier phases; contextual drawer in Phase 7 |
| IA6 | `/app/settings` route | Preferences popover vs full settings page | Preferences popover (theme/system/density); no settings route until accounts/workspaces exist |
| IA7 | Docs under marketing | Link to Swagger/ReDoc at `/docs`/`/redoc` vs custom docs layout | Link existing built-ins; optionally add a lightweight `/docs` landing wrapper later (defer) |
| IA8 | Home workspace chip | Static "InsightFlow demo · Synthetic" vs fake workspace switcher | Static chip |

---

## 10. IA acceptance checklist

- [ ] Every marketing and app route in this document has a defined owner, data source, primary action, and error state.
- [ ] Marketing paths and app paths never collide; `/app/*` serves the SPA shell; API routes remain unchanged at root.
- [ ] Legacy SPA URLs redirect correctly for HTML navigations without intercepting API JSON requests.
- [ ] No invented routes/links: no pricing, login, customers, blog, fake settings, or dead footer links.
- [ ] Accounts, Overview scenario, Model Lab, Cohorts, and Account 360 expose URL state as specified.
- [ ] Sidebar, topbar, mobile drawer, command palette, and built-in views are defined for every breakpoint.
- [ ] App 404, account 404, invalid ID, and API unavailable states are specified and reachable.
- [ ] Every chart or KPI that offers a drill-down has a defined destination and URL parameter mapping.
- [ ] Marketing nav (<= 5 links + CTA), footer (<= 20 real links), and mobile sheet are specified.
- [ ] Product/metric copy is sourced and carries the snapshot date and synthetic-data label.

*Awaiting approval before implementation.*

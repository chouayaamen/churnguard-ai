# Averta - Product Vision

**Status:** Proposed blueprint for approval. No application code is changed by this document.
**Companion documents:** [Information Architecture](../product/INFORMATION_ARCHITECTURE.md) · [Design System](../design/DESIGN_SYSTEM.md) · [Reference Decisions](../design/REFERENCE_DECISIONS.md) · [Implementation Roadmap](../architecture/IMPLEMENTATION_ROADMAP.md)
**Evidence base:** `research/averta-full-application-audit/REPORT.md` (live app + source audit), `research/linear-design-system/` (raw observation data), `research/attio-application-interface/REPORT.md`, `research/stripe-marketing-website/REPORT.md`, and the Averta repository at `main` (`6be0771`).

> **How to read this document**
> - **Observed** = fact verified in the live application, source code, API responses, or the research artifacts above.
> - **Recommended** = product/design decision proposed by this blueprint.
> - **Decision needed / Unknown** = open question or assumption that must be confirmed before implementation.

---

## 1. Product positioning

### 1.1 What Averta is today (Observed)

Averta (formerly ChurnGuard AI) is a **read-only churn-risk decision-support web application** for the fictional B2B SaaS company **InsightFlow**. It predicts, at account level, the probability of effective subscription churn within 60 days of a monthly snapshot, explains the drivers, and turns that into prioritized retention review.

Observed facts that define the product's real boundaries:

- **Synthetic data only.** Every account, user, invoice, ticket, and event is generated; the live demo carries a persistent "Synthetic data" badge and "not causal" disclaimers.
- **Read-only.** There are no create/update/delete flows, no assignments, no notes, no CRM sync, and no server-side mutations. The only export is a client-side CSV of the currently displayed Accounts page.
- **No accounts or authentication.** All analytics endpoints are public GET; Ask Averta POSTs are guarded only by an in-process rate limit. There is no login, role, workspace, billing, or settings surface.
- **Serving modes.** The hosted demo is one Render container: FastAPI serves the built React SPA and reads a compact Parquet/JSON/joblib snapshot (`deploy/demo_artifacts/`). The full local pipeline uses PostgreSQL 17, Alembic, and generation/ingestion/modeling CLIs.
- **Live data snapshot.** Scored snapshot `2024-12-31`: **12,138 accounts**, **$3,525,968 total MRR**, **2,703 high-risk accounts** carrying **$562,437 high-risk MRR (16.0% of MRR)**, plus 425 medium-risk accounts. 24 monthly snapshots and 163,333 account-history rows back the trend views.
- **Model.** Regularized HistGradientBoosting, 24 features (20 numeric, 4 categorical), decision threshold `0.056062`; test ROC-AUC `0.765`, PR-AUC `0.160`, Brier `0.0349`, precision `9.38%`, recall `51.4%` at the validation threshold; 7-fold rolling-origin backtest mean ROC-AUC `0.799`; score PSI `0.101` (moderate). Probabilities are ranking signals, not calibrated guarantees.
- **Six live app surfaces:** Revenue Command Center (`/`), Accounts Explorer (`/accounts`), Account 360 (`/accounts/:id`), Retention & Cohorts (`/cohorts`), Model Lab (`/model`, six tabs), and Ask Averta (`/assistant`).
- **Ask Averta** is an OpenUI generative-UI analyst: 10 allowlisted components rendered from streamed OpenUI Lang. The hosted demo runs in deterministic **demo-template mode** (`configured: false`, `provider: "none"`, `demo: true`); live-model inference exists in source but is not active on the demo.
- **No marketing presence.** The root URL `/` is the Revenue Command Center. There is no landing page, pricing, about, or public product story outside the README and GitHub repository.

### 1.2 Positioning statement (Recommended)

> **Averta is the churn-risk briefing workspace for B2B SaaS revenue and customer-success teams.** It shows where recurring revenue is exposed, which accounts are slipping, why the model flags them, and what a team could reasonably review next - with the evidence and limitations kept in plain sight. Averta is a demonstration product built on a fully synthetic SaaS portfolio.

Supporting positioning pillars:

1. **From score to briefing.** Most churn tools stop at a probability. Averta connects portfolio exposure, account history, drivers, and a suggested playbook in one read-only workflow.
2. **Explainable by construction.** Model Lab is a first-class part of the product, not a hidden appendix: performance, threshold economics, SHAP/occlusion explanations, drift, lineage, and limitations.
3. **Honest by design.** Synthetic data, censored labels, small-sample suppression, non-causal caveats, and "hypothetical" scenario labels are product features, not legal fine print.
4. **Safe to explore.** The demo is read-only and needs no sign-up, so a visitor can go from landing page to a specific account's risk drivers in under a minute.

**What Averta is not (Recommended guardrail):** not a CRM, not an outreach/automation tool, not a billing system, not an autonomous decision-maker, and not a production risk engine for real customer data. The product is **decision support**; the interface should never imply that a prediction, playbook, or scenario guarantees an outcome.

### 1.3 Brand idea (Recommended)

- **Name:** Averta - to avert, to turn away. Churn prevention, not churn prediction for its own sake.
- **Tagline territory:** "See the risk. Know the why. Act before renewal." / "The signal before churn."
- **Visual motif:** the **signal pulse** already present in the Averta logo's crossbar - a violet pulse line moving through a navy field, supported by hairline grid guides. This motif carries the brand across the marketing site, charts, and product chrome without borrowing another company's artwork.
- **Tone:** calm, precise, candid. Short declarative claims backed by real numbers; no hype, no fake scale, no invented customers.

---

## 2. Target users

Audiences are grounded in `docs/PROJECT_SPEC.md`, `docs/DECISIONS_AND_OPEN_QUESTIONS.md` (D14), and the audit.

### 2.1 Primary product audiences (Observed in spec, prioritized in existing app)

| Priority | Audience | Context | Jobs to be done | Current surfaces that serve them (Observed) | Gaps the redesign should close |
|---|---|---|---|---|---|
| P1 | **Revenue Manager / Revenue leadership** (also COO / finance partner in a SaaS) | Reviews recurring revenue exposure weekly / before forecast calls | Where is MRR at risk? What is renewing soon? Which segments and accounts moved? What would a retention scenario be worth (hypothetically)? | Revenue Command Center: 5 KPI cards, MRR-at-risk history, Renewal Calendar, Risk Movers, Risk x Value Matrix, Segment breakdown, Scenario Lab | Long stacked scroll; filters and scenario not shareable; charts do not consistently drill into accounts; small type |
| P1 | **Customer Success Manager (CSM)** | Triages a book of accounts day to day | Which accounts should I look at first? Why is this account flagged now? What should I check or do next? | Accounts Explorer (search/filter/sort/paginate/CSV), Account 360 (trend, signals, drivers, "Why This Account, Why Now", Suggested Playbook) | No preview/triage flow; no saved views or URL-shareable filter state; no bulk copy/export of the filtered set; playbook is read-only (by design) |
| P1 | **Data Scientist / ML Engineer / technical reviewer** | Evaluates model validity, thresholds, drift, and engineering rigor | How was the model trained and validated? How do thresholds trade off precision/recall/cost? What explains predictions? Is it drifting? What are the limits? | Model Lab: Performance, Threshold Lab, Explainability, Monitoring & Drift, Data & Pipeline, Limitations; Swagger `/docs`; GitHub docs | Threshold settings and selected tab are not URL-addressable; dense 10-11 px captions; no export of model views |

### 2.2 Marketing-site audiences (Recommended)

- **Recruiters, hiring managers, and portfolio reviewers** evaluating end-to-end product, data, ML, and frontend capability. They need a fast, credible story and an effortless route into the live demo and GitHub.
- **SaaS operators / PMs / analysts** curious about retention analytics, threshold economics, or generative UI, who want to inspect the working product without a sign-up.
- **Technical peers** (data/ML engineers) who want architecture, reproducible pipeline details, API docs, and honest limitations.

### 2.3 Users Averta does **not** serve today (Observed / out of scope)

- No authenticated end users, admins, account owners, or multi-tenant workspace members.
- No customers paying for Averta; no sales team or support portal.
- No automated actions are performed on accounts; playbooks are read-only suggestions.

---

## 3. Core value proposition

### 3.1 Value for InsightFlow's retention team (the in-product story)

| Need | Averta answer | Where it lives |
|---|---|---|
| "How exposed is recurring revenue?" | Portfolio KPIs, MRR-at-risk history by risk band, renewal calendar, high-risk MRR by segment | Revenue Command Center |
| "Which accounts deserve attention first?" | Ranked, filterable account list with a transparent priority heuristic (risk 60% / value 25% / urgency 15%), risk band, renewal urgency, 30-day risk delta, and top driver | Accounts Explorer |
| "Why this account, why now?" | Monthly risk trend vs threshold, engagement/billing signals, baseline-replacement driver table, plain-English summary, heuristic playbook, model context | Account 360 |
| "Are these cohorts actually churning?" | Observed 60-day churn heatmap by first-observed cohort quarter and month index, with censoring and small-cell suppression handled honestly | Retention & Cohorts |
| "Can I trust the model and thresholds?" | Candidate comparison, test metrics, rolling-origin backtest, Threshold Lab, SHAP/permutation/local explanations, PSI drift, dataset lineage, limitations | Model Lab |
| "Can I ask a follow-up in plain English?" | Grounded generative-UI answers rendered as KPI tiles, tables, charts, callouts, follow-ups, and account cards; deterministic demo templates when no live key is configured | Ask Averta |

### 3.2 Value for the public visitor (Recommended narrative)

> **"From portfolio exposure to one account's 'why' in three clicks."**
>
> Landing page -> live Command Center -> filtered Accounts view -> Account 360 -> optional Ask Averta follow-up -> Model Lab for proof.

What makes the demo credible and distinct (Observed, to be surfaced better on the marketing site):

- Real scale of the synthetic build: 15,000 generated accounts, 27.9M activity events, 163,333 snapshots, 24 monthly periods, reproducible seed/config hash.
- Real evaluation evidence: ROC-AUC 0.765, PR-AUC 0.160 against a 3.84% base rate, top-5% ranking lift 4.22x, 7-fold walk-forward backtest, moderate score drift (PSI 0.101).
- Real product breadth: six working analytics surfaces, an allowlisted generative-UI component system, dark mode, responsive sidebar, and public API docs.
- Honest framing: synthetic company and data, censoring/suppression semantics, non-causal disclaimers, and a Limitations tab.

**Never claim (Recommended):** real customers, production reliability, compliance certifications, customer logos, traffic/ARR figures, uptime SLAs, or pricing. Only Averta's actual synthetic-dataset and model figures may be used.

---

## 4. Main product capabilities

### 4.1 Capability map (Observed baseline + Recommended evolution)

Status key: **Keep** = keep behavior and improve presentation; **Evolve** = redesign the experience on the same data/API; **New UX on existing data** = no new backend capability required; **New capability** = requires backend/data work or a product decision.

| # | Capability | Current state (Observed) | Target state (Recommended) | Data / API implications |
|---|---|---|---|---|
| 1 | **Revenue Command Center** | 5 KPI cards; MRR-at-risk history (24 months, plan/size/cycle filters); Renewal Calendar; Rising/Falling Risk Movers; Risk x Value Matrix; Segment Risk Breakdown (Plan/Size/Billing tabs); Scenario Lab (band, coverage, success rate) | Actionable portfolio briefing: compact KPI strip, risk movers as a fast triage list, chart/segment drill-downs to filtered Accounts, Scenario Lab as a side panel with shareable parameters, snapshot freshness | Uses existing `/analytics/*` endpoints; requires URL-sync + filtered drill-downs; Scenario Lab params in URL |
| 2 | **Accounts Explorer** | Search, risk-band tabs with counts, plan/size/cycle filters, 6 sort options, 10/25/50/100 rows, offset pagination, CSV export of displayed rows, row link to Account 360 | Dense data workspace: sticky filter bar + active filter chips, URL-addressable state, sortable column headers, column visibility/density, footer aggregations (count, MRR sum, avg probability), built-in preset views, quick-view drawer, read-only bulk actions (copy IDs, export filtered), robust mobile treatment | Existing list params cover most filters; full filtered export, aggregations, and arbitrary column sets need either client-side logic or small API extensions (see Roadmap Phase 3) |
| 3 | **Account 360** | Header with context; 5 KPI cards; Risk Trend chart; Engagement & Billing Signals; Risk Driver Breakdown (chart + table); Why This Account, Why Now; Suggested Playbook; Account & Model Context | Record workspace: sticky account header, tabs/anchors (Overview / Drivers / Signals / Playbook), persistent summary, risk history timeline, sortable driver table, cross-links to cohorts/segments, "Ask about this account" entry | No new data required for v1; `/accounts/{id}`, `/history`, `/explanation` already provide content |
| 4 | **Retention & Cohorts** | 4 KPI tiles; 8-cohort x M0-M11 heatmap with suppression/censoring; summary table; latest cohort; link to high-risk accounts | Insightful cohort surface: pinned cohort column, accessible tooltip/legend, month-range control, cell/segment drill-downs to Accounts, summary export | `/analytics/cohorts?max_months=3..24` already supports range; cell drill-down needs compatible list filters (plan/segment exists; cohort/tenure filter does not yet exist -> defer or extend API) |
| 5 | **Model Lab** | Banner + 6 tabs: Performance, Threshold Lab, Explainability (account selector), Monitoring & Drift, Data & Pipeline, Limitations | Shareable sub-routes, persistent sub-nav, Threshold Lab as a settings-panel + live preview, chart/table toggles, copy/export actions, clearer typographic hierarchy | Existing `/model/*` endpoints cover data; URL params for tab/threshold/account; exports may be client-side |
| 6 | **Ask Averta (OpenUI)** | SSE chat page; suggested questions (duplicated in two places); streamed OpenUI Lang answers; KPI/table/chart/callout/follow-up components; Clear; info cards; demo-only on hosted demo | Contextual assistant: full page + dockable side panel from any page, account/page context prefill, persistent conversation in session/local storage, linked drill-downs in answers, citation chips to source views, polished streaming/stop/error states | Existing stream endpoint supports question + history + demo; page/account context can start as prompt text or a small optional `context` field (new API field, backward compatible) |
| 7 | **API & docs** | 22 OpenAPI paths; Swagger `/docs`, ReDoc `/redoc`; public GETs; demo/live assistant POSTs | Keep as a transparent developer surface linked from marketing and app; consistent branding on docs if cheap, otherwise leave FastAPI built-ins | No change required |
| 8 | **Theme & display** | Light/dark toggle persisted in `localStorage["averta-theme"]`; pre-paint script; dark tokens complete | Light / Dark / System modes; dense vs comfortable table density; persisted per browser; same token set used by marketing illustrations | Frontend only |
| 9 | **Marketing website** | Does not exist; root URL is the app | Coherent public story: Home, Product, Model & data, About (+ optional Updates), with truthful live proof and "Open live demo" CTA | Static content within the same SPA/container; may read live `/health` or `/analytics/summary` counts with static fallback (optional) |

### 4.2 Capability non-goals for this redesign (Recommended)

The following require a different product decision and are **not** part of the redesign scope:

- Authentication, SSO, user profiles, roles, teams, invitations, workspace switching, billing, or subscriptions.
- Persistent saved views shared across users, alerts/notifications, or email/CRM/Slack integrations.
- Editing account data, assigning playbooks, writing notes, or changing outreach status.
- A public pricing page or paid plans (no commercial offer exists today).
- Custom report builders, Kanban boards, arbitrary objects/attributes, sequences, email, or call intelligence.
- Real customer data ingestion, live retraining, or production monitoring.

If any of these are desired later, they should be specified as new product initiatives with their own data, auth, and API design.

---

## 5. Product principles

These principles should resolve design debates during implementation.

1. **Answer first, evidence one step away.** Each page opens with the decision-grade summary (KPIs, headline, flagged accounts); charts and tables provide the proof directly below or via drill-down. (Attio's chart-to-records pattern; Stripe's outcome-first headlines.)
2. **Every chart should lead somewhere.** Where the data supports it, a chart segment, KPI, or table row should open the matching filtered Accounts view or Account 360 instead of being a dead end.
3. **Calm chrome, meaningful color.** Neutral surfaces, one violet action accent, risk colors reserved for risk; chart palettes stay inside charts. (Linear restraint + Attio neutral data workspace.)
4. **Readable density, not tiny density.** Compact tables and sidebars are good; 10 px essential data is not. Minimum 13 px for table data and at least 36-40 px interactive targets in the main workspace. (Audit finding + Attio adaptation caveat.)
5. **State lives in the URL.** Filters, sort, tabs, scenario parameters, and selected model settings are shareable, bookmarkable, and survive reload/back/forward.
6. **Keyboard first, mouse friendly.** A command palette (Ctrl/Cmd+K), `/` to search accounts, visible focus rings, proper tabs/menus/dialogs.
7. **Honest by default.** Synthetic-data badges, censoring/suppression explanations, non-causal labels, and snapshot freshness remain visible in every redesign; marketing never overstates.
8. **One product, two surfaces.** The marketing site, demo app, docs, and OpenUI components share one token set, type system, icon language, and motion timing. The website is the front porch of the same house, not a separate brand.
9. **No dead ends or empty menus.** Do not ship navigation, buttons, or marketing links for features that do not exist.
10. **Mobile is a first-class quick-check surface.** No horizontal document overflow at 360-390 px; key answers (KPIs, account search, account drivers) are reachable in a few taps.

---

## 6. Success definition

Because the demo has no product analytics today (Observed: no tracking scripts), success should be defined by **user-outcome walkthroughs and quality gates** that can be verified in review and automated tests.

### 6.1 Experience outcomes (Recommended)

| Outcome | Target |
|---|---|
| Visitor understands what Averta is within one viewport of `/` | Headline + subhead + primary CTA + real product visual present above the fold on desktop and mobile |
| Visitor can reach a specific account's "why" in three interactions | Landing -> Open live demo -> Accounts row / Risk Mover -> Account 360 |
| Recruiter can verify technical depth without reading the README | Model & data page + live Model Lab reachable in <= 2 clicks from marketing and app nav |
| Revenue Manager can answer "where is MRR at risk and what is renewing?" | Above-the-fold KPIs + MRR-at-risk trend + renewal snapshot on Command Center; drill-down to filtered accounts |
| CSM can triage a list without losing context | Accounts workspace with quick-view drawer, next/previous navigation, and visible drivers |
| Any deep link, reload, or shared URL restores the exact view | URL state round-trips for Accounts, Command Center scenario, Model Lab tab/threshold, and Account 360 |
| Mobile quick-check works without sideways scrolling | Zero document-level horizontal overflow at 360, 390, 768, 1024, 1440 px |

### 6.2 Quality gates (Recommended)

- **Correctness:** existing 171 backend tests keep passing; new/changed API behavior has tests; frontend strict TypeScript + production build pass.
- **Accessibility:** zero critical/serious automated axe violations on primary routes; keyboard-only operation of nav, tabs, dialogs, tables, command palette; visible focus; WCAG AA contrast for text and essential UI; no color-only risk encoding.
- **Responsive:** tested at 360, 390, 768, 1024, 1280, 1440 px; no horizontal overflow, clipped controls, or overlapping text.
- **States:** loading, empty, error, 404 (account and route), streaming, and slow-network states are designed for every data surface.
- **Performance:** marketing landing is lazy/separate from app-heavy chart code; app route chunks remain split; no regression to demo container memory limits (~512 MB / low CPU on free tier, per D28/D29).
- **Truthfulness:** every number on marketing pages matches real artifacts/snapshot or is clearly labelled illustrative; no fake logos, testimonials, pricing, or commercial claims.
- **Deep links:** hard navigation (cold cache) to every app route works; legacy SPA routes redirect correctly after the app moves to `/app`.

---

## 7. Open product decisions

| # | Question | Why it matters | Recommendation |
|---|---|---|---|
| P1 | Should the marketing site and app live on the same origin with the app moved to `/app`? | Resolves the `/` conflict and the SPA/API URL collision (Account 360 deep-link cache bug); keeps single-container hosting | **Yes** - app under `/app`, marketing at `/`; keep API at root; HTML redirects for legacy app paths |
| P2 | Is there a commercial offer (pricing/sign-up)? | Determines whether a Pricing page, auth, or billing can exist | **No** - omit pricing/login; CTA is "Open live demo" / "GitHub"; revisit only if Averta becomes a paid product |
| P3 | Should Ask Averta be opened as a contextual side panel on every page, or stay a dedicated page? | Affects shell complexity, layout, and whether page context is sent to the assistant | **Both**: keep `/app/assistant` as the full workspace and add a contextual drawer entry from Accounts/Account 360 in a later phase |
| P4 | How should custom saved views persist? | Attio-style saved views need storage; there is no auth/DB in the demo | **v1:** URL state + built-in preset views (links). **Later:** localStorage personal views; shared persistence only with auth/backend |
| P5 | Should the marketing site show live numbers from the demo API? | Live proof is compelling but introduces cold-start failures into marketing | **Static numbers with a source date** (e.g., "snapshot 2024-12-31") as the default; optional progressive enhancement from `/health` with static fallback |
| P6 | Which theme is default on the marketing site? | Brand consistency vs reference evidence | **Ink-dark hero** matching app dark theme, light editorial body sections, one dark architecture band; app follows OS preference with Light/Dark/System control |
| P7 | Do we add `System` theme and table density preferences? | Small but real UX improvement; no backend needed | **Yes** in the preferences popover during the shell phase; no full settings route yet |
| P8 | Which new backend capabilities, if any, are approved? | Full-filtered CSV export, footer aggregations, and assistant page context may require API extensions | Treat as explicit, small, backward-compatible API additions in Phases 3/7; no schema or data changes |
| P9 | Should cluster segmentation (KMeans k=2) appear in the main UI? | Docs say it is exploratory and not forced into serving | **No** - keep it inside Model Lab Explainability as supporting evidence only |
| P10 | How do we handle the legacy Streamlit dashboard? | It remains in the repo but is not linked from the React app | Leave unchanged; do not surface it in the new marketing site or app navigation |

---

## 8. Summary

Averta already has the substance of a credible churn-risk product: a real model with honest evaluation, a working analytics API, six distinct app surfaces, a generative-UI assistant, and unusually careful disclosure. What it lacks is a coherent front door, a disciplined visual system, and a workspace architecture that helps different audiences move from overview to evidence quickly.

The recommended evolution is therefore **not** to add more surface area. It is to:

1. Re-express the existing capabilities through one design system (Linear's discipline, Attio's data-workspace patterns, Stripe's storytelling).
2. Put the app under `/app`, the marketing story at `/`, and keep the API transparent at the root.
3. Make the workspace dense, fast, keyboard-friendly, URL-addressable, and fully responsive.
4. Tell the product's real story - synthetic InsightFlow portfolio, 12,138 scored accounts, 0.765 ROC-AUC, explainable drivers, honest limitations - with no invented claims.

*Awaiting approval of this blueprint (and its companion documents) before any implementation begins.*

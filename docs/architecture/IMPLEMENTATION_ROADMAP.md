# Averta - Implementation Roadmap

**Status:** Proposed plan for approval. **No implementation has started for this roadmap.** No application code is changed by this document.
**Companion documents:** [Product Vision](../product/PRODUCT_VISION.md) · [Information Architecture](../product/INFORMATION_ARCHITECTURE.md) · [Design System](../design/DESIGN_SYSTEM.md) · [Reference Decisions](../design/REFERENCE_DECISIONS.md)

> **Evidence convention**
> - **Observed** = verified in the repository, live app, API, or audit (`research/averta-full-application-audit/REPORT.md`).
> - **Recommended** = proposed phase, decision, or gate.
> - **Decision needed / Risk** = requires approval or mitigation before/during the phase.

---

## 0. Baseline and assumptions

### 0.1 Current state (Observed at `6be0771` + working tree)

- All prior phases (0-12) and Ask Averta OpenUI are complete per `docs/ROADMAP.md`; README states **171 backend tests pass**, Ruff/mypy clean, frontend strict TypeScript + Vite build pass, CI has a frontend-build job. (The full suite was not re-run for this blueprint.)
- Live demo: single Render container (`Dockerfile.deploy`, `render.yaml`), FastAPI serving API + built React SPA from `deploy/demo_artifacts/` (snapshot `2024-12-31`, 12,138 scored accounts, 24 snapshots, 163,333 history rows). No DB in serving path.
- Frontend: React 19, TypeScript, Vite 8, React Router 7, TanStack Query, Tailwind v4 tokens, Recharts 3, `@openuidev/react-lang`, lucide-react, zod, Inter Variable + JetBrains Mono. No frontend test runner or E2E harness exists in `frontend/package.json`.
- Current app routes: `/`, `/accounts`, `/accounts/:accountId`, `/cohorts`, `/model`, `/assistant`; `/docs`, `/redoc`; `* -> /`.
- Audit findings driving Phase 0 (all Observed in the full application audit):
  1. Account 360 deep-link cache bug: hard navigation to `/accounts/:id` could return cached SPA HTML for the JSON fetch ("Unexpected token '<'…"); API itself healthy. **A fix for this item is already prepared in the working tree** (`src/churnguard/api/main.py`, `frontend/src/lib/api.ts`, `frontend/src/pages/AccountDetail.tsx`, `tests/unit/test_ml_serving.py`; unit tests + typecheck verified). It is not yet committed/deployed as part of this blueprint.
  2. Horizontal document overflow at 390 px on `/`, `/accounts`, `/cohorts`, `/model` (Home 570 px, Accounts 428 px, Cohorts 620 px, Model 660 px scrollWidth).
  3. Accounts filter/search/sort state not written to URL after load (share/reload/back loses view).
  4. Tabs are plain buttons without ARIA tab semantics; Home filter selects lack accessible names.
  5. Duplicate suggested-question buttons on `/assistant`.
  6. Essential data at 10-11 px in many places; 22 px page title with low hierarchy.
  7. Only export: client-side CSV of the currently displayed Accounts page.
- Working tree currently also has the uncommitted Phase-0 item-1 changes above. They are outside the documentation deliverables and should be **reviewed, tested, committed, and deployed separately** before Phase 0 continues.

### 0.2 Assumptions for this roadmap

1. The blueprint's recommended URL architecture is approved: **marketing at `/`, app at `/app`, API/docs at root, marketing Model & data at `/model-and-data`** (see IA §1 and §7).
2. Averta remains **read-only, synthetic, unauthenticated, single-container** for this program. No auth/billing/CRM workflow is in scope.
3. The redesign ships incrementally on the existing stack; no framework migration (no Next.js, no component library, no state library) is proposed.
4. The demo artifact snapshot and model remain unchanged unless a separate data/model initiative is approved. The marketing facts use the `2024-12-31` snapshot.
5. Existing docs/README/screenshots will be updated when the redesign ships (documentation debt is part of Phase 9).
6. Priority definitions: **P0** = required before the redesign is considered launched; **P1** = core redesign value / should ship in the same release if possible; **P2** = valuable polish or optional phase that can follow. Sizes: S (roughly 1-3 days), M (~1 week), L (~2-3 weeks), XL (multi-week / split further) for a single experienced developer - estimates are indicative, not commitments.

---

## 1. Phase overview

| Phase | Name | Priority | Size | Depends on | Primary outcome |
|---|---|---|---|---|---|
| **0** | Hardening, baseline fixes & test harness | P0 | M | None (item 1 WIP) | Reliable deep links, no mobile overflow, URL-addressable state, accessible controls, E2E safety net |
| **1** | Design tokens & component primitives | P0 | L | Phase 0 | "Signal" design system implemented in code; Light/Dark/System themes; accessible primitives |
| **2** | Route architecture (`/app`), app shell & minimal marketing home | P0 | L | Phase 1 | App under `/app`; new sidebar/topbar/palette/preferences; legacy redirects; coherent root landing v0 |
| **3** | Accounts workspace | P1 | L | Phases 1, 2 (+ API decisions) | Dense, URL-driven Accounts workspace with presets, quick-view drawer, read-only bulk actions |
| **4** | Account 360 record workspace | P1 | M | Phases 1, 2 (and 3 for return-to-list) | Triage-friendly Account 360 with clear hierarchy and no dead ends |
| **5** | Revenue Command Center & Retention + Cohorts | P1 | L | Phases 1, 2, 3 (drill-downs), 4 (account links) | Actionable overview and cohort surface with chart-to-accounts drill-downs |
| **6** | Model Lab reorganisation | P2 | L | Phases 1, 2 | Shareable, accessible 6-section Model Lab with settings panel and exports |
| **7** | Ask Averta UX & contextual assistant | P2 | M | Phases 1, 2, 4/5 (+ optional context API) | Polished assistant page + contextual drawer with real links and no duplicate controls |
| **8** | Marketing website | P1 | L | Phases 1, 4, 5, 6 (final visuals/assets); copy can start after Phase 2 | Home, Product, Model & data, About (+ optional Updates); truthful proof; mobile sheet |
| **9** | Performance, accessibility, cross-browser & launch QA | P0 (final gate) | M | All shipped phases | Quality gates green; docs/README updated; production launch |

**Suggested execution order:** 0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 8 (marketing, using fresh screenshots from 3-5, while 6/7 proceed in parallel if capacity allows) -> 6 -> 7 -> 9. Alternatively 3-6 sequentially then 8 then 7; **Phase 8 must not publish screenshots of the old design**, so either build marketing after Phases 4-5 or use temporary visuals and replace them before launch.

```mermaid
flowchart LR
  P0[0 Hardening] --> P1[1 Tokens & primitives]
  P1 --> P2[2 /app shell + landing v0]
  P2 --> P3[3 Accounts]
  P2 --> P4[4 Account 360]
  P3 --> P5[5 Overview + Cohorts]
  P4 --> P5
  P2 --> P6[6 Model Lab]
  P4 --> P7[7 Ask Averta]
  P5 --> P7
  P4 --> P8[8 Marketing site]
  P5 --> P8
  P6 --> P8
  P6 --> P9[9 Launch QA]
  P7 --> P9
  P8 --> P9
  P3 --> P9
  P5 --> P9
```

---

## 2. Phase details

### Phase 0 - Hardening, baseline fixes & test harness (P0, M)

**Goal:** remove the known reliability/UX defects and put an automated safety net in place before visual changes begin.

**Work items**

| # | Item | Source | Notes |
|---|---|---|---|
| 0.1 | Commit/deploy the prepared Account 360 deep-link + friendly error/404 fix (no-store + `Vary: Accept` on SPA documents, no-store on SPA-colliding API responses, `cache: "no-store"` on `apiGet`, safe non-JSON error message, 404 no-retry + "Account not found" state) | Already in working tree | Verify cold-cache hard navigation in Playwright; keep HTML-only legacy redirects plan in mind for Phase 2 |
| 0.2 | Fix 390 px horizontal overflow on Overview, Accounts, Cohorts, Model Lab: wrap Risk Movers table, constrain Accounts filter strip to its own scroll container, add `min-w-0`/overflow to grid/flex children around tables/charts; audit every route at 360/390/768 | Audit §8, §10.1 | Acceptance: `documentElement.scrollWidth <= innerWidth` on all routes/widths |
| 0.3 | URL-sync Accounts state (`search`, `risk_band`, `plan`, `company_size`, `billing_cycle`, `sort`, `limit`, `offset`; optional `preview`) and Home scenario/movers/segment + Model Lab `tab`/threshold params | Audit §9, §10.1; IA §3.4 | Use `useSearchParams`; validate/fallback invalid params; replace vs push rules |
| 0.4 | Accessibility quick fixes: real tab semantics + keyboard for existing `Tabs`; labels on Home filter selects; remove duplicate suggested question buttons; replace raw 10 px essential values with >=12-13 px where trivial (full type pass happens in Phase 1) | Audit §10 | Keep scope tight; do not redesign visuals yet |
| 0.5 | Testing harness: add Playwright + `@axe-core/playwright` as frontend dev deps; scripts to build frontend + start local demo server with `deploy/demo_artifacts`; smoke tests for routes, direct deep links (fresh browser context), 404/invalid account, no horizontal overflow, theme toggle, assistant demo question | No frontend tests exist (Observed) | Keep E2E deterministic on snapshot `2024-12-31`; no live network or LLM keys |
| 0.6 | CI update: new E2E job (build frontend, run local uvicorn with demo artifacts, run Playwright) alongside existing backend/typecheck/build jobs | `.github/workflows/ci.yml` | Cache dependencies; upload traces/screenshots on failure |

**Dependencies:** none. 0.1 is already prepared in working tree; 0.3 depends on 0.5 for regression coverage ideally.

**Acceptance criteria**
- Hard navigation to `/accounts/12136` in a fresh browser context loads Account 360; `/accounts/999999` shows "Account not found" without retry; invalid `/accounts/abc` shows "Invalid account".
- No horizontal overflow at 360, 390, 768, 1024, 1280, 1440 on every existing route.
- Reloading/sharing an Accounts URL with filters/sort/page restores the exact view; Reset clears query params; Home scenario and Model Lab tab/threshold params round-trip.
- Tabs respond to arrow keys and expose `role="tablist"/"tab"/"aria-selected`; all selects/ranges have accessible names; only one set of suggested questions is rendered.
- Playwright smoke job runs in CI and fails on overflow, deep-link failure, or critical axe violations.
- Existing 171 backend tests + ruff/mypy + frontend typecheck/build remain green.

**Testing:** Playwright smoke + axe; backend unit test for static serving headers; manual check of reduced-motion nothing yet.

---

### Phase 1 - Design tokens & component primitives (P0, L)

**Goal:** implement the "Signal" design system in code so Phase 2+ pages are composed from consistent, accessible primitives instead of restyling legacy components ad hoc.

**Work items**
1. **Tokens (`frontend/src/index.css`):** semantic tokens `--av-*` for light/dark per Design System §1; marketing tokens `--mk-*`; chart aliases; radii/spacing/type/motion tokens; keep legacy `--color-*` aliases mapping to `--av-*` so existing pages keep rendering during migration.
2. **Themes:** extend inline pre-paint script + ThemeToggle to Light/Dark/System (`averta-theme` values `light|dark|system`, backward compatible); add `color-scheme` and native control styling; density preference (`averta-density`: comfortable/compact) stored for later tables.
3. **Primitives** (Design System §5): Button, IconButton, Input/SearchField, Select, Combobox, Tabs/SegmentedControl, Badge/RiskPill/DeltaChip, Card/Panel, SectionHeading, KpiCard, StatTile, Skeleton, EmptyState/ErrorState, InfoNote/Callout, RangeField, Tooltip, Popover/DropdownMenu, Dialog, Drawer, Toast, Kbd, accessible DataTable shell (no Accounts-specific logic yet), ChartCard + shared chart primitives with chart-to-table toggle, Pagination, FilterBar shell.
4. **Type scale adoption:** map old `text-[10px]/text-[11px]/text-[12px]` usage to semantic classes; raise essential data/body/controls to floors; establish tabular-nums for numeric cells.
5. **OpenUI bridge:** restyle `frontend/src/lib/openuiLibrary.tsx` components with primitives/tokens so assistant answers adopt the new design without changing the allowlisted schemas or prompt.
6. **Component gallery / visual snapshots:** dev-only design gallery route (production-disabled) or Playwright component snapshots for both themes and 360/768/1280 widths; no Storybook dependency.

**Dependencies:** Phase 0.

**Acceptance criteria**
- Every token in Design System §1-§4 exists in code with light/dark values; no component hardcodes theme colors (lint/grep check in review).
- All primitives support keyboard operation, focus-visible, disabled/loading/error states, and pass automated axe checks (zero critical/serious) in both themes.
- Theme mode `System` reacts to OS changes; existing stored `light`/`dark` still work; no flash on reload; charts/heatmap follow theme.
- Data/body/labels meet the 13/14 px floor on new primitives; 11 px only in uppercase meta classes.
- Visual snapshot baseline exists (light + dark, 390 + 1440) for gallery components.

**Testing:** unit tests for theme resolution helper; Playwright + axe gallery checks; visual snapshots; `npm run build` + typecheck.

---

### Phase 2 - Route architecture (`/app`), app shell & minimal marketing home (P0, L)

**Goal:** establish the new URL structure, navigation shell, and a coherent first landing surface.

**Work items**
1. **Server routing (`src/churnguard/api/main.py`):**
   - Serve SPA shell for `/app` and `/app/*` and for the known marketing routes (`/`, `/product`, `/model-and-data`, `/about`, `/updates`).
   - Keep API routes at root unchanged; keep Swagger `/docs`, `/redoc`, `/openapi.json`.
   - HTML (`Accept: text/html`) requests to legacy app paths `/accounts`, `/accounts/:id`, `/cohorts`, `/model`, `/assistant` -> 302 to `/app/...` preserving query string. API JSON requests are never redirected.
   - `/demo` -> redirect to `/app`.
   - Unknown marketing path -> SPA shell renders marketing 404; unknown `/app/*` -> SPA shell renders app 404.
   - Remove per-path SPA-document middleware for old root app paths; keep cache headers (`Cache-Control: no-store`, `Vary: Accept`) on HTML shell responses and on root API paths that no longer collide with SPA routes (optional clean-up, keep for safety on `/app` HTML).
   - Update `tests/unit/test_ml_serving.py` static-serving cases + add redirect matrix tests (HTML vs JSON Accept, query preservation, `/demo`, 404 shell).
2. **SPA routing (`frontend/src/App.tsx`):** add marketing layout (`MarketingLayout`) and app layout (`AppShell` under `/app`); legacy client-side route redirects for any in-app references; lazy-load marketing routes separately from app routes; 404 pages.
3. **App shell:** sidebar expanded/rail/drawer (248/60/off-canvas) with Workspace nav, Views presets (deep links), bottom status from `/health` + docs/GitHub links; topbar 56 px with breadcrumb/title, snapshot chip, Ask Averta link, Preferences popover (Light/Dark/System + density); command palette (Ctrl/Cmd+K) with Navigate/Views/Actions/Accounts live search; `/` shortcut; focus management; mobile drawer.
4. **Marketing v0:** minimal real home at `/` (marketing header, hero with final copy + real current app screenshot in dark window if available, core proof metrics, final CTA, footer) built from Phase 1 primitives. Full marketing pages arrive in Phase 8; v0 prevents a blank root after the move.
5. **SEO/meta:** per-route document titles/descriptions for marketing and app (small helper), canonical/OG basics (`frontend/index.html` meta title updated), favicon unchanged.

**Dependencies:** Phase 1. Decision approval for `/app`, `/model-and-data` paths required.

**Acceptance criteria**
- `/app` loads Revenue Command Center inside the new shell; `/app/accounts`, `/app/accounts/12136`, `/app/cohorts`, `/app/model`, `/app/assistant` all work on cold hard navigation.
- Legacy HTML navigations redirect correctly (with query preserved); JSON API calls to `/accounts`, `/model/info`, etc. are unaffected and tested.
- Sidebar rail/expanded/drawer behaviors work at >=1280, 1024-1279, <1024; keyboard navigation reaches every nav item; mobile drawer traps focus and closes with Esc.
- Command palette opens with Ctrl/Cmd+K, searches accounts, navigates pages, closes with Esc, restores focus; `/` focuses account search outside inputs.
- Preferences popover toggles Light/Dark/System + density and persists; no flash on reload.
- Marketing v0 has header/footer/CTA, renders at 360-1440 without overflow, and passes axe.
- Unknown `/app/*` renders app-shell 404; unknown marketing URL renders marketing 404.

**Testing:** server redirect matrix tests (pytest); Playwright navigation/palette/theme tests; route lazy-load chunks verified in build output; axe on shell pages.

---

### Phase 3 - Accounts workspace (P1, L)

**Goal:** turn Accounts into the daily-driver triage workspace (Attio-style data workspace with Averta readability and read-only safety).

**Work items**
1. **Filters & URL state:** full URL-synced filter bar (search, risk tabs/segmented with counts, plan/size/cycle, min probability if surfaced, sort menu, reset), active filter chips (removable), "Filters (n)" sheet <1024; preserve previous data while fetching.
2. **Dense table:** new DataTable with checkbox selection, account cell (monogram + link + context subline), probability, risk pill, priority + bar, MRR, renewal + urgency, 30-day delta, top driver; column header sort controls mapped only to supported API sorts; density support; row hover/focus preview button; sticky header; internal horizontal scroll with sticky Account column on mobile (or card rows <480); footer row count + range + rows/page + Prev/Next.
3. **Preset views:** view selector + sidebar/palette deep links per IA §3.3 (All accounts, High-risk renewals, Top priority, Enterprise at risk, Starter watchlist). Optional "Save current view" to localStorage (clearly labelled "Saved in this browser") only if approved - otherwise defer.
4. **Quick-view drawer:** opens from row preview; header "Account #ID" + position ("3 of 25 in High-risk renewals") + prev/next + "Open full account" + close; compact Overview/Drivers/Playbook; fetch `/accounts/{id}`, `/history`, `/explanation`; focus trap/Esc/return focus; optional `?preview=` param.
5. **Read-only bulk actions:** selection bar (N selected | Copy IDs | Export CSV | Clear); no destructive/edit actions. Export choices: displayed page vs all filtered accounts (see backend dependencies).
6. **Backend dependencies (Decision needed - no work started):**
   - **D-BE1 Filtered aggregates:** add optional aggregate fields to `GET /accounts` (e.g., `aggregates: {total_mrr, mean_churn_probability, high_risk_accounts}` for the full filtered set) or a sibling endpoint. If not approved, show aggregates for the current page only and label them clearly ("This page").
   - **D-BE2 Full filtered CSV export:** prefer a streaming endpoint `GET /accounts/export.csv` (same filter/sort params, capped/safe) instead of 60+ client paginated calls on the low-CPU demo instance; alternatively client-side loop with limit=200 and progress UI. Backward compatible; no DB.
   - **D-BE5 Additional sort variants:** only if the UI wants ascending/descending on columns where the API currently has one direction (probability has both; other columns need explicit decisions/tests). Otherwise show available directions honestly.

**Dependencies:** Phases 1, 2; backend decisions D-BE1/D-BE2 for footer aggregates/full export.

**Acceptance criteria**
- Every filter/search/sort/page-size/pagination control updates the URL and API request; reload/share/back/forward restores the exact view; Reset clears all.
- Table remains readable at 13-14 px; no document overflow at 360-1440; row actions keyboard accessible; risk bands never color-only; `View` preset links open the expected filtered set.
- Quick-view drawer opens/closes with keyboard, traps focus, restores focus, lets users move prev/next without losing list context; "Open full account" navigates to `/app/accounts/:id` preserving return-to-list state.
- Export works for displayed rows; filtered export/aggregates behave as approved (or are clearly labelled if deferred); copy IDs copies selected IDs with toast.
- Playwright tests cover search "12136", High band, plan filter, sort, pagination next/prev, page size, reset, URL round-trip, drawer, selection/export; axe clean (critical/serious).

**Testing:** Playwright E2E flows + download interception for CSV; backend tests for new endpoints if approved; visual snapshots light/dark at 390/1440; mobile overflow checks.

---

### Phase 4 - Account 360 record workspace (P1, M)

**Goal:** restructure existing Account 360 data into a scannable record workspace (Attio record-page inspiration) with zero loss of existing information.

**Work items**
1. **Header:** breadcrumb "Accounts / Account #12136" (back link preserves list query), title/risk badge/context line, synthetic badge, "How scores work" link; KPI row (probability/threshold, MRR, next renewal, priority heuristic, risk delta) with strong hierarchy.
2. **Tabs/anchors:** Overview (Why This Account, Why Now; risk trend; key drivers snapshot), Drivers (driver table + chart + non-causal note), Signals (active days/logins/feature adoption/tickets/failed payments + usage chart), Playbook (suggested actions + disclaimer), Context (Account & Model Context values). Use accessible Tabs primitive or sticky anchor nav with URL hash/tab param; ensure deep links to sections where useful.
3. **Risk history timeline:** present the 5 observed snapshots (`/history`) as a timeline list/table alongside the trend chart (month, probability, band, change); responsive.
4. **Driver table:** sortable by contribution (client-side), 13-14 px, `If baseline` column formatted as probability, positive/negative contributions labeled; chart + table view toggle.
5. **Playbook cards:** clearer hierarchy (title, urgency, rationale, suggested action), non-causal note; read-only (no "mark done").
6. **Cross-links:** "Ask Averta about this account" (route to `/app/assistant?account=...` or drawer in Phase 7); link from signal/driver to relevant filtered Accounts where supported (e.g., plan/segment links), otherwise omit.
7. **States:** skeleton, invalid ID, 404 "Account not found" (no retry), API error with Retry, section-level error states for history/explanation.

**Dependencies:** Phases 1, 2; Phase 3 only for return-to-list state/quick-view consistency.

**Acceptance criteria**
- All existing information from the live audit is present (7 sections, 5 KPIs, 6 driver rows, 2 playbooks, 4 summary sentences, context values) with no accuracy regressions.
- Tabs/anchors keyboard accessible and reflected in URL where applicable; direct deep link with cold cache works; 404/invalid states verified.
- No document overflow at 360-1440; driver table readable without horizontal page scroll; light/dark verified.
- Quick-view drawer (Phase 3) and full Account 360 use consistent content hierarchy.

**Testing:** Playwright Account 360 journeys (from list and direct), 404/invalid, both themes, mobile; axe; snapshot visual tests.

---

### Phase 5 - Revenue Command Center & Retention + Cohorts (P1, L)

**Goal:** make the Overview an actionable briefing and the cohort heatmap a first-class analytical surface, both linked to the Accounts workspace.

**Work items**
1. **Overview layout:** page header with snapshot chip/refresh; compact 5-KPI strip (5/3/2/1 columns); clear primary/secondary hierarchy; "Rising risk" movers as a compact triage table/list with link to Account 360 and preview (reuse Phase 3 drawer); keep Risk x Value matrix, Segment breakdown, Renewal Calendar.
2. **Scenario Lab:** move to a right-hand "What-if" panel on >=1280 (stacked on lower widths); URL params (`scenario_band`, `coverage`, `success`); show inputs, results, and disclaimer close together; ensure the 3x3 sensitivity table (if still present in source/live) remains responsive or turns into a compact matrix/table on mobile (verify actual live content first; FRONTEND.md mentions it but the audit didn't capture it - Decision/Verify).
3. **Filters & URL state:** plan/size/cycle filters for MRR-at-risk history; movers direction; segment dimension; all URL-synced.
4. **Drill-downs:** segment rows and chart legend/segment actions -> `/app/accounts` with matching filters (existing API supports plan/company_size/billing_cycle/risk_band/sort); where an exact mapping isn't possible (e.g., probability bin/MRR tier), either add API support as a separate approved item or link to the closest preset and label it honestly; risk band links work now.
5. **Per-widget actions:** "Copy link", "View accounts" (where supported), "View as table" toggle for chart data; no fake Edit/Duplicate/Delete.
6. **Cohorts:** month-range control (`months` 3-24 -> API `max_months`, URL-synced); pinned cohort column + internal horizontal scroll (sticky first col), accessible cell tooltips/focus details (rate, churners, labeled snapshots, cohort, month index, suppression reason); legend; summary table; latest cohort card; CTA link to high-risk accounts. Cohort cell drill-down to Accounts only if a cohort/tenure filter is approved (new API parameter; otherwise link to the cohort summary explanation and omit per-cell drill-down).
7. **Responsive hardening:** charts inside `min-w-0` cards, explicit heights; cohorts/model grid children shrink correctly; verify 390 px.

**Dependencies:** Phases 1, 2, 3 (Accounts URL state, table, drawer); Phase 4 for account links.

**Acceptance criteria**
- Overview filters, Scenario Lab params, movers direction and segment dimension round-trip in URL; API calls reflect controls; debounced sliders stable.
- All supported drill-downs land on the correct filtered `/app/accounts` view; unsupported links are not shown or clearly labelled.
- Cohorts month-range control works for at least 3/6/12/24 values (API-validated) and does not overflow at 390 px; heatmap readable with keyboard/screen-reader alternative (summary table).
- No console errors; no overflow 360-1440; both themes pass visual/axe checks.

**Testing:** Playwright scenario slider -> URL/API/value update; segment row -> Accounts URL; cohorts range change -> API `max_months`; axe; visual snapshots.

---

### Phase 6 - Model Lab reorganisation (P2, L)

**Goal:** preserve all six sections while making the Lab navigable, shareable, and legible to both business and technical reviewers.

**Work items**
1. **Sub-routes/tabs:** `?tab=performance|threshold|explainability|drift|data|limitations`; real Tabs semantics; persistent subnav in banner; deep links and back/forward work; keep API calls lazy per tab.
2. **Layout system:** page header + tab bar; consistent `ChartCard` with title/subtitle/notes/actions; denser technical tables still readable at 13 px; threshold settings panel sticky on desktop (320 px) and collapsible on mobile.
3. **Threshold Lab:** settings panel (3 RangeFields + Reset + current policy summary) beside live charts; URL params `cost_fn`, `cost_fp`, `capacity` (validated bounds, debounced API, "Updating..." state); metrics at selected cutoffs; charts with table alternative; "Copy link to this scenario".
4. **Explainability:** account selector as Combobox/Select with search if list grows; URL `account`; SHAP/occlusion bars + tables; segmented summary stays secondary.
5. **Monitoring & Drift / Data & Pipeline:** preserve content; table/chart toggles; copy link; clear section hierarchy; code/hash values in JetBrains Mono with copy buttons.
6. **Limitations:** readable cards; ensure notes are not lost.
7. **Exports:** "Download CSV" for the visible table data (client-side generation from loaded JSON) and "Copy link"; optional PNG export deferred unless cheap.

**Dependencies:** Phases 1, 2. Can run in parallel with Phases 3-5 if capacity allows.

**Acceptance criteria**
- All six tabs from the live audit retain their data and controls; URL `tab` round-trips; invalid tab falls back to performance.
- Threshold slider changes issue debounced `/model/threshold-analysis` requests with the entered values and update results; URL captures params; reload with params reproduces the view; Reset restores defaults.
- Explainability selector updates local explanation and URL `account`; no console errors.
- At 360/390 px, tab strip and tables scroll inside containers only; no document overflow; axe clean; both themes verified.

**Testing:** Playwright per-tab smoke + param round-trip + API request assertions; axe; visual snapshots.

---

### Phase 7 - Ask Averta UX & contextual assistant (P2, M)

**Goal:** polish the assistant page and bring Ask Averta into the workflow where questions arise.

**Work items**
1. **Page polish:** remove duplicate suggestions; clearer demo/live status banner; suggested question chips (one authored list, from `/assistant/status` or static fallback); conversation layout; streaming caret/stop/error/rate-limit states; `aria-live` announcements; Clear; copy answer (raw rendered text) optional.
2. **Session persistence (frontend only):** optionally keep conversation in `sessionStorage` so refresh doesn't wipe it; Clear clears storage; label optional.
3. **OpenUI components:** restyled primitives (from Phase 1); account cards render monogram + account # + risk pill + link to `/app/accounts/:id`; tables/charts must not overflow on mobile.
4. **Contextual drawer (if approved):** "Ask Averta" button on Account 360 and command palette opens a right-side drawer (420-480 px) with context chip ("Asking about Account #12136" or "Asking from Overview"); reuse same chat state/component; "Open full page" link to `/app/assistant`; optional `?account=`/`?q=` prefill.
5. **Backend dependency (Decision needed):** optional backward-compatible `context` field (e.g., `{page, account_id}`) on `AssistantAskRequest` or continue appending context text to the question on the client. If added: validate lengths, include in demo-template routing and prompt context; add tests. No DB.
6. **Citations/links in answers:** ensure demo templates include links to accounts/views where applicable (existing `RiskAccounts` component); live model prompt can mention available deep links; no schema-breaking changes without tests.

**Dependencies:** Phases 1, 2; Phases 3-5 for entry points; D-BE4 optional.

**Acceptance criteria**
- Only one set of suggested questions is visible; demo answer renders correctly with new primitives; follow-ups and Clear work; refresh behavior matches approved persistence.
- Streaming stops on Stop/abort without console errors; rate-limit/error messages shown humanely; axe clean including live region; no overflow at 390 px.
- If drawer approved: context chip visible, Esc/focus behavior correct, no auto-send, "Open full page" preserves conversation; pages without context open normally.
- Existing assistant backend tests + demo/live-mock tests pass; new context tests if D-BE4 approved.

**Testing:** Playwright demo question, follow-up, Clear, Stop (mocked slow stream if feasible), drawer open/expand; a11y checks; backend tests.

---

### Phase 8 - Marketing website (P1, L)

**Goal:** ship the public story at `/` (Home, Product, Model & data, About; optional Updates) with an honest, unified Averta identity.

**Work items**
1. **Content finalisation:** approve final headlines/copy (see Design decision log); centralize marketing facts (snapshot `2024-12-31`, accounts, MRR, high-risk exposure, model metrics) in `frontend/src/content/marketingFacts.ts` (or similar) with source/date comments; verify every number against artifacts/API.
2. **Marketing shell:** header (logo, Product, Model & data, About, optional Updates, Docs, GitHub, Open live demo CTA; hamburger sheet <1024); footer (4 groups, <=20 links, MIT + synthetic/snapshot note); skip-to-content; per-page meta titles/descriptions; lazy marketing route chunks separate from app.
3. **Home `/`:** sections per IA §2.3 - ink hero with product window + pulse artwork; problem; product bento with accessible dialogs; interactive proof metrics; Ask Averta highlight; ink under-the-hood architecture band; honest-by-design; final CTA; footer.
4. **Product `/product`:** sticky anchor subnav + 5 capability sections (Command Center, Accounts & Account 360, Cohorts, Model Lab, Ask Averta) with fresh screenshots captured from the redesigned app (dark + light as appropriate), capability bullets, metrics, deep links to `/app/...`.
5. **Model & data `/model-and-data`:** metrics strip, how the score is built, thresholds as a business choice, why-this-account explainability, drift/backtest, synthetic-data & limits, links to `/app/model`, `/docs`, and GitHub model/data cards.
6. **About `/about`:** project context, fictional InsightFlow, synthetic data statement, stack, license, repo link, how to run locally, no fake team/contact forms.
7. **Optional `/updates`:** static changelog entries (P2; can defer if time-constrained).
8. **Assets & performance:** capture fresh screenshots from the local redesigned demo (light/dark, 1440) - do not reuse old screenshots; optimise images (WebP/AVIF + PNG fallback, explicit dimensions, lazy loading below fold; hero image preloaded); no stock photos; pulse artwork inline SVG/CSS.
9. **Truthfulness review:** every claim, number, link verified; no fake customers/pricing/availability; synthetic labels present; links to GitHub docs exist on the default branch.

**Dependencies:** Phases 1, 2, 4, 5, 6 (final visuals/assets). Copy and page skeleton can begin after Phase 2 while app pages are in progress.

**Acceptance criteria**
- Routes `/`, `/product`, `/model-and-data`, `/about` (+ `/updates` if built) render at 360-1440 with no overflow; header/footer links all resolve; `Open live demo` goes to `/app`; `/demo` redirects.
- Home length within target (~<= 7,000 px at 1440; ~<= 10,000 px at 390); hero H1 clamp 32-60 px; no auto marquee/carousels; bento dialogs accessible (button/dialog/Esc/focus return); stat selector keyboard accessible with readable inactive states.
- All marketing facts verified against snapshot/model artifacts; no fabricated claims/logos/pricing; synthetic-data and limitation disclosures visible.
- Marketing JS is code-split from app/Recharts; images optimized; Lighthouse (local prod build) targets met (see Phase 9).
- axe clean (zero critical/serious) on all marketing routes; reduced-motion verified.

**Testing:** Playwright marketing journeys J1/J7 (menus, bento dialogs, stat selector, links to `/app`), link checker (internal + GitHub docs), visual snapshots 390/768/1440, Lighthouse budgets, axe.

---

### Phase 9 - Performance, accessibility, cross-browser & launch QA (P0 final gate, M)

**Goal:** verify the whole product against the quality gates, update documentation, and launch.

**Work items**
1. **Accessibility audit:** axe automated across all routes both themes + manual keyboard-only walkthroughs (J1-J6) + screen-reader smoke (NVDA on Windows or VoiceOver) + contrast verification of token pairs (design-system contrast table) + 200% zoom/reflow check.
2. **Responsive & cross-browser:** Playwright matrix at 360/390/768/1024/1280/1440; Chromium full run, plus smoke on Firefox and WebKit (Playwright projects) for primary journeys; check iOS/Android touch targets via emulation at minimum.
3. **Performance:** bundle analysis (entry vs route chunks; no Recharts in marketing/initial bundles), Lighthouse budgets on local production build (marketing and app routes), image audit, font loading, TanStack Query cache behavior, memory/CPU sanity on demo container (heavy endpoints cache, no regression to free-tier limits). Confirm cold-start messaging for Render sleep.
4. **Full regression:** backend pytest + ruff/mypy; frontend typecheck/build; full Playwright E2E (J1-J7); redirect matrix; OpenAPI contract snapshot unchanged (or documented additions); API smoke against local demo server with `deploy/demo_artifacts`.
5. **Documentation & assets:** update `README.md` (new routes, design, screenshots), `docs/FRONTEND.md`, `docs/ARCHITECTURE.md` (URL structure/routing), `docs/OPENUI.md` if assistant changes, replace outdated `docs/screenshots/*` with new captures, add ADR/decision log entries for approved decisions, update this roadmap's status checklist. Keep legacy Streamlit doc references accurate.
6. **Deployment:** build `Dockerfile.deploy` locally and smoke test; verify Render blueprint still valid; confirm environment variables unchanged; deploy and post-deploy smoke: `/`, `/app`, deep links cold cache, `/docs`, `/health`, assistant demo. Rollback plan: previous container image + git revert; redirects are server-side and covered by tests.
7. **Final review against blueprint acceptance checklists** (IA §10, Design System §11, Product Vision §6).

**Acceptance criteria (global Definition of Done)**
- All P0/P1 acceptance criteria from Phases 0-8 met; P2 phases either done or explicitly deferred with approval.
- All tests green in CI; zero critical/serious axe violations on primary routes in both themes; keyboard-only completion of primary journeys; no horizontal overflow at 360/390/768/1024/1280/1440; console error-free.
- Performance budgets met (proposed): marketing home initial JS <= ~130 kB gzipped with no Recharts; app entry chunk <= ~130 kB gzipped (current ~101 kB gzipped per FRONTEND.md) and route chunks lazy; LCP <= 2.5 s warm on local prod build / CLS < 0.1; Lighthouse desktop performance >= 90 and mobile >= 85 (warm local build; Render free-tier cold start excluded and communicated via "waking demo" UX if observed).
- No truthful-content defects: all marketing numbers/labels verified; synthetic-data and non-causal disclosures present in both marketing and app.
- Docs and fresh screenshots updated; `main` clean and deployed demo verified.

---

## 3. Dependencies

### 3.1 Phase dependency graph (summary)

| Phase | Hard dependencies | Soft dependencies / parallelisable |
|---|---|---|
| 0 | none | - |
| 1 | 0 | - |
| 2 | 1, IA path approval | Copy for landing v0 can start during Phase 1 |
| 3 | 1, 2 | Backend D-BE1/D-BE2 decisions; Phase 4 can start in parallel after 2 |
| 4 | 1, 2 | Phase 3 for return-to-list consistency; can run parallel to 3 |
| 5 | 1, 2, 3, 4 | - |
| 6 | 1, 2 | Parallel with 3-5 |
| 7 | 1, 2, 3-5 (entry points) | D-BE4 optional; parallel after 4/5 |
| 8 | 1, 2, 4, 5, 6 (visual assets) | Copy/structure can start after 2; final screenshots after pages |
| 9 | all shipped phases | Continuous QA throughout |

### 3.2 Backend/API dependencies (all optional except where noted; no DB changes)

| ID | Needed by | Description | Recommendation |
|---|---|---|---|
| D-BE1 | Phase 3 | Filtered-set aggregates (total MRR, mean probability, high-risk count) for Accounts footer | Small addition to `GET /accounts` response or sibling endpoint with tests; if not approved, compute current-page only and label it |
| D-BE2 | Phase 3 | Export all accounts matching current filters (not only visible page) | Prefer server streaming CSV endpoint with same filters/sort, safe for 12k rows on free tier; fallback client loop limit=200 with progress |
| D-BE3 | Phase 5 (optional) | Cohort/tenure filter for heatmap cell -> Accounts drill-down | Defer unless cheap; do not fake drill-downs; summary link is enough for v1 |
| D-BE4 | Phase 7 (optional) | Structured assistant context (page/account) in `/assistant/ask*` | Optional backward-compatible `context` field or client-side prompt text; add validation/tests |
| D-BE5 | Phase 3 (optional) | Additional sort directions | Add only if column sorting UI needs them; keep API literals validated |
| - | Phase 2 | Server routing/redirects for `/app/*`, legacy HTML redirects, marketing SPA routes | Required server change in `src/churnguard/api/main.py` + tests; API paths unchanged |
| - | Phase 1/2 | No new env vars required; existing `AVERTA_STATIC_DIR`, `CHURN_GUARD_*`, `THESYS_API_KEY`/`OPENUI_MODEL` untouched | - |

### 3.3 Cross-team / approval dependencies

- Approval of blueprint decisions: `/app` prefix, `/model-and-data` marketing path, no pricing/auth/login, default theme `System`, marketing hero ink-dark, inclusion of optional `/updates`.
- Copy/headline sign-off (Home H1/subhead, capability descriptions, About text, marketing facts).
- Decision on D-BE1/D-BE2/D-BE4 before Phase 3/7 respectively.
- If custom saved views (localStorage) are desired in Phase 3, approve label/copy and scope; shared saved views remain out of scope.

---

## 4. Testing strategy

### 4.1 Test pyramid and tools (Recommended)

| Layer | Tooling | Scope | Notes |
|---|---|---|---|
| **Backend unit/contract** | Existing `pytest` suite (171 tests per README) + new tests | API contracts, validation, static serving, redirects, cache headers, new aggregates/export/context endpoints | Run with `PYTHONDONTWRITEBYTECODE=1`, `-p no:cacheprovider` in local audits; CI normal |
| **Backend quality** | Ruff, mypy (existing CI) | Lint/type checks on changed Python | Required gate |
| **Frontend static** | `tsc --noEmit` + `vite build` (existing) | Type safety and production build | Required gate |
| **Component/a11y gallery** | Dev-only design gallery route + Playwright + axe | Primitives in both themes at 390/1280 | No Storybook; gallery excluded from production route table or gated |
| **E2E** | **Playwright** + `@axe-core/playwright` (new dev deps) | Journeys J1-J7, filters/pagination/export, deep links, theme, assistant demo, marketing dialogs/menus, redirects | Local uvicorn serving built SPA + `deploy/demo_artifacts`; deterministic snapshot `2024-12-31`; no live LLM |
| **Visual regression** | Playwright screenshots (light/dark key routes + components at 390/768/1440) | Detect unintended visual regressions during token/primitive migration | Store only essential baselines; run in CI with tolerance; update intentionally |
| **Responsive overflow check** | Playwright script | Every route at 360, 390, 768, 1024, 1280, 1440: `documentElement.scrollWidth <= innerWidth` | Mandatory gate; also flag visible clipped controls |
| **Accessibility** | axe-core automated + manual keyboard + screen-reader smoke + contrast checks | All routes, both themes | Zero critical/serious violations; manual checklist per component |
| **Performance** | Lighthouse CI/CLI or Playwright trace + bundle size check | Marketing + app routes on local prod build | Budgets in Phase 9; bundle diff in PR review |
| **Redirect/contract matrix** | pytest + Playwright | Legacy HTML redirects preserve query; JSON API not redirected; `/docs`/`/health` intact; OpenAPI snapshot diff reviewed | Prevents regressions during `/app` move |

### 4.2 Key test scenarios (must exist by Phase 9)

1. **Deep links:** fresh browser context, no prior cache -> `/app/accounts/12136` loads Account 360; `/app/accounts/999999` shows "Account not found" without Retry; `/app/accounts/abc` shows "Invalid account"; unknown `/app/foo` and unknown marketing `/foo` show the correct 404.
2. **Legacy redirects:** `/accounts?risk_band=high&sort=mrr_desc` HTML -> 302 `/app/accounts?...`; `GET /accounts` with `Accept: application/json` -> JSON unchanged; `/model` HTML -> `/app/model`; `/assistant` -> `/app/assistant`; `/demo` -> `/app`.
3. **Accounts state:** search 12136 -> 1 row; High tab -> 2,703 accounts; plan professional -> 986 accounts; Next -> page 2 offset 25; rows selector change resets offset; Reset clears; URL round-trip on reload; export download filename/content for displayed page; quick-view drawer prev/next and Esc/focus return.
4. **Overview/Cohorts:** scenario coverage slider -> API request + URL + values update (with disclaimer visible); movers direction toggle; segment row -> filtered Accounts URL; cohorts `months=6` -> `/analytics/cohorts?max_months=6`; heatmap summary table accessible.
5. **Model Lab:** each tab deep link; Threshold Lab slider change -> debounced `/model/threshold-analysis` request with new params; reload with URL params reproduces; Reset restores defaults; Explainability select updates URL.
6. **Ask Averta:** one set of suggested questions; demo status banner; ask "Which segments carry the most high-risk MRR?" -> streamed answer renders heading, KPI row, chart, tables, follow-ups; Clear resets; contextual drawer (if built) carries account context and opens full page.
7. **Theme:** Light/Dark/System changes `html.dark`, `color-scheme`, ARIA labels, persisted values; reload no flash; system media emulation toggles resolved theme.
8. **Responsive matrix:** overflow check on every route at 6 widths; key journeys usable at 390 (mobile) and 768.
9. **Marketing:** every header/footer/section link resolves; bento dialogs keyboard open/close/focus return; stat selector keyboard; mobile sheet focus trap/Esc; H1 count = 1 per page; marketing facts match fixture snapshot; Lighthouse budgets.
10. **Assistant/API safety:** rate limiting, invalid question lengths, demo/live status, SSE error handling remain covered by existing tests; no live keys/network in CI.

### 4.3 Test data & environments (Recommended)

- **Local E2E stack:** build SPA (`npm run build` in `frontend/`), run `uvicorn churnguard.api.main:app` with env pointing to `deploy/demo_artifacts/...` and `AVERTA_STATIC_DIR=frontend/dist` (the prior audit used this successfully on port 7865). Run tests against `http://127.0.0.1:<port>`.
- **No live network/LLM:** demo mode deterministic; live Gateway path tested via existing backend mocked tests only.
- **Snapshot consistency:** E2E assertions either use stable structural facts or the known demo snapshot values (12,138 accounts, 2,703 high-risk, account 12136 etc.); if demo artifacts are regenerated, update a single test fixture of expected facts rather than hardcoding in many tests.
- **Test artifacts:** Playwright traces/screenshots uploaded on CI failure; keep baseline screenshots small and curated.

### 4.4 CI pipeline (Recommended)

```
backend-quality-and-tests   (existing: ruff/mypy + pytest unit + postgres integration)
frontend-build              (existing: tsc --noEmit + vite build)
e2e                         (new: build frontend -> start local demo server -> Playwright + axe + overflow matrix)
```

Optional nightly/manual job: cross-browser (Firefox/WebKit) smoke + Lighthouse report. Keep CI runtime reasonable; split Playwright projects/tags (smoke on PR, full matrix on main/nightly).

---

## 5. Risks and mitigations

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | Moving the app to `/app` breaks bookmarks, docs links, screenshots, or API routing | Medium / High | Server-side HTML-only redirects + redirect test matrix; update README/docs in the same PR; audit all internal links; keep API paths untouched; verify at cold cache on deployed demo |
| R2 | Re-introducing SPA/API cache collision during routing changes | Low / High | Keep `no-store` + `Vary: Accept` on HTML shells and `cache: "no-store"` in API fetches; E2E fresh-context deep-link test; avoid serving API JSON under `/app/*` |
| R3 | Visual/theme migration regressions (contrast, charts in dark mode, native controls) | Medium / Medium | Token alias strategy; visual snapshots in both themes; contrast table; axe; phased page migration |
| R4 | Scope creep into CRM/auth/billing features suggested by reference products | Medium / High | Explicit non-goals (Product Vision §4.2, IA §2.2, Reference Decisions rejects); any new capability requires separate approval/initiative |
| R5 | Free-tier hosting limits (512 MB RAM / low CPU) with richer UI and marketing | Medium / Medium | Keep single-container architecture; static marketing facts (no extra API calls); server-side export streaming rather than heavy client loops; reuse analytics cache; no DB in serving path; bundle budgets |
| R6 | Frontend bundle growth from primitives/marketing | Medium / Medium | No UI kit/icon/font additions; lazy marketing routes; Recharts only on chart pages; bundle analysis in Phase 9; share primitives/chunks carefully |
| R7 | Frontend test infrastructure gap leads to flaky or late bugs | Medium / Medium | Phase 0 harness; deterministic local demo server; small focused E2E suite; test IDs only where semantics are insufficient |
| R8 | Accessibility of complex tables/charts/heatmap/dialogs gets deferred | Medium / High | Primitives accessible from Phase 1; axe + keyboard checks per phase; table alternatives for charts; keyboard tests for tabs/palette/drawers |
| R9 | Marketing claims drift from real artifacts or copy becomes generic/hype | Low / Medium | Central `marketingFacts` with snapshot date; truthfulness review in Phase 8; static facts by default; no fake logos/pricing/customers |
| R10 | Saved views/URL state complexity or API mismatches | Medium / Medium | URL state spec in IA §3.4; validate/fallback params; backend dependencies identified before Phase 3; honest sort directions only |
| R11 | Live assistant behaviour unverified (no key on demo) | Low / Medium | Demo templates remain default and fully tested; live Gateway path kept behind config with mocked tests; contextual drawer works with demo mode |
| R12 | Test suite runtime/cost on low-power laptop or CI | Low / Low | Tagged smoke vs full runs; reuse built frontend; avoid running live-network tests; cache dependencies |
| R13 | Design becomes a pastiche of reference products | Medium / Medium | REFERENCE_DECISIONS reject lists; Averta identity rules (violet, 8 px action geometry, pulse motif, honest copy); design review against identity checklist |
| R14 | Uncommitted hardening changes get mixed into redesign work | Low / Low | Commit/review Phase 0.1 separately before starting Phase 1; keep docs-only PR separate from code PRs |

---

## 6. Open questions requiring approval before Phase 0/2

| # | Question | Blocking? | Recommendation |
|---|---|---|---|
| Q1 | Approve the five blueprint documents and the "Signal" direction? | Blocks all implementation | Approve or annotate changes |
| Q2 | Approve `/app` app prefix + `/model-and-data` marketing model path + `/demo` redirect? | Blocks Phase 2 (and influences Phase 0 redirect tests) | Approve as recommended |
| Q3 | Approve Phase 0.1 WIP hardening commit/deploy first? | Should happen before Phase 1 | Review + commit + deploy separately |
| Q4 | Approve D-BE1 (filtered aggregates) and D-BE2 (full filtered CSV export) for Phase 3? | Blocks parts of Phase 3 | Approve D-BE2 server streaming; D-BE1 small response addition |
| Q5 | Approve D-BE4 (assistant context field) or client-side context text? | Blocks Phase 7 drawer design | Start client-side context chip + prompt text; add API field only if needed |
| Q6 | Optional `/updates` page and localStorage saved views in v1? | Not blocking | Defer `/updates` and custom saved views until after core launch |
| Q7 | Confirm marketing Home copy/H1 ("Know which accounts are slipping - before renewal.") and ink-dark hero? | Blocks Phase 8 final content, not Phase 2 v0 (placeholder copy can be used) | Approve copy in Phase 8 kickoff; iterate on a copy doc |
| Q8 | Should the legacy Streamlit dashboard be removed or left untouched? | Not blocking | Leave untouched; out of scope |

---

## 7. Definition of Done (global)

A phase is done only when:

1. Its acceptance criteria are demonstrated (screenshots/tests/QA notes).
2. Automated tests cover new behavior; all existing tests remain green; typecheck/lint/build pass.
3. Both themes and all target widths (360, 390, 768, 1024, 1280, 1440) are verified for touched routes; no document-level overflow.
4. Keyboard and screen-reader basics work for new/changed components; axe shows zero critical/serious issues on touched routes.
5. Loading, empty, error, 404, and (where applicable) streaming states are implemented and reviewed.
6. No new hardcoded theme colors, no dead links/buttons, no fabricated data/claims, synthetic/non-causal labels preserved.
7. Relevant docs/README/screenshots are updated; decisions/roadmap status reflects reality.
8. Code is reviewed and committed on a branch with a clear PR description; deployed demo smoke-tested when shipped.

---

*This roadmap is a proposal. Awaiting approval of the blueprint and decisions in §6 before any implementation begins. The only code-adjacent work in the repository is the previously prepared, uncommitted Phase 0.1 hardening fix, which is not part of these documentation deliverables.*

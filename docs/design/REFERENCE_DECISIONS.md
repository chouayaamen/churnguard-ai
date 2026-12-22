# Averta - Reference Decisions

**Status:** Proposed blueprint for approval. No application code is changed by this document.
**Companion documents:** [Product Vision](../product/PRODUCT_VISION.md) · [Information Architecture](../product/INFORMATION_ARCHITECTURE.md) · [Design System](DESIGN_SYSTEM.md) · [Implementation Roadmap](../architecture/IMPLEMENTATION_ROADMAP.md)

> **Evidence convention**
> - **Observed** = measured or documented in the reference research artifacts, the Averta live app/source, or the full application audit.
> - **Recommended** = what Averta should adopt, adapt, or reject.
> - **Unknown / Unverified** = not established by the research and therefore not relied upon.

---

## 0. Evidence register

| Reference | Artifacts inspected | Access / coverage notes |
|---|---|---|
| **Linear** (`linear.app`) | `research/linear-design-system/data/*.json` (`css-inventory`, `homepage-observe`, `interactions`, `pricing`, `responsive`, `extras`, `section-shots`), `screenshots/linear-*.png`, `scripts/*.cjs`. **No pre-written `REPORT.md` exists for Linear**; the facts below were extracted directly from the raw observation data and screenshots on 2026-12-20. | Public homepage + pricing page; 1440/1280/1024/834/768/390/360 viewports; hover/click/card/tab interactions; CSS inventory from 66 stylesheets. App behind login was not accessed (not needed; marketing/design-language focus). |
| **Attio** (`attio.com`, `app.attio.com`) | `research/attio-application-interface/REPORT.md` (71 KB) + `data/*.json` + official Help Center screenshots in `screenshots/` (incl. `help-*/images/*`). | Public marketing site, Help Center, and sign-in page were observed live; the logged-in app is gated, so app patterns come from official Help Center text/screenshots (labelled `[D]`/`[O-D]` in the report). App CSS values are approximate samples from screenshots, not tokens. |
| **Stripe** (`stripe.com`) | `research/stripe-marketing-website/REPORT.md` (69 KB) + `data/*.json` + `screenshots/stripe-*.png`. | Public marketing pages only (home, pricing, payments, billing, enterprise, startups, platforms, agentic commerce, products directory). No dashboard/auth flows. |
| **Averta current state** | `research/averta-full-application-audit/REPORT.md` + `data/` + `screenshots/`; repository docs and `frontend/src/` at `6be0771`. | Live demo + source audit; read-only. |

The operating rule for every decision below: **borrow patterns and discipline, never brand assets, copy, or unverified behaviours.**

---

## 1. What we adopt from Linear

Linear contributes **visual identity, typography, surface discipline, and interaction timing** for Averta's dark theme/brand moments and compact chrome. Evidence values are from the raw Linear observation data.

### 1.1 Evidence highlights (Observed)

| Area | Linear observation |
|---|---|
| Dark surface & text | Homepage hero/nav sit on near-black surfaces with white/near-white text; light-secondary text `rgb(138, 143, 152)`; white pill buttons use `rgb(229, 229, 230)` bg with dark text `rgb(8, 9, 10)`; product window is a dark app mock with rounded top corners and a thin bright border. |
| Typography | **Inter Variable** (100-900) loaded for UI; **Berkeley Mono** loaded as secondary mono; homepage hero H1 measured **44 px / 44 px**, weight ~510-590 range, letter-spacing `-0.44 px` at 1440; at **<=640 px** H1 drops to **24 px / 31.92 px** with `-0.288 px` tracking. Pricing H1 **48 px / 510 weight / -1.056 px**; big CTA H2 **72 px / 510 / -1.44 px**; plan titles 24 px/590; footer column labels 13 px/510. Custom props include text sizes 12-17 px and radii 4/6/8/12/16/24 px. |
| Chrome & menus | Header 73 px tall; nav links 32 px high in pills (radius 9999 px, padding 0 12 px); hover text `rgb(247,248,248)` with `rgba(255,255,255,0.08)` background; transition 0.1-0.16 s `cubic-bezier(0.25, 0.46, 0.45, 0.94)`. Mega-menu popup 980x250 px, `rgb(8,9,10)`, 1 px `rgba(255,255,255,0.08)` border, 14 px radius, shadow `0 4px 32px rgb(8,9,10)`, `scaleIn` 0.18 s, `blur(8px)`. Primary CTA hover bg `rgb(229,229,230) -> rgb(255,255,255)`. |
| Product storytelling | Hero "Get started / Contact sales" + "New Workbench ->" pill above a large interactive product window with tabs (Issue / Chat / Code, etc.) that switch on click; page alternates product sections with real UI fragments inside; six section screenshots from foundation to final CTA; page height 8,819 px at 1440. |
| Motion | Hero title lines use a 1 s `_enter` animation with `cubic-bezier(0.25, 0.1, 0.25, 1)`, 0.2 s delay, fade + translateY 20.8 px; after settle, 15 looping SVG dot animations (1.2 s infinite) run in the product window. `prefers-reduced-motion` media rules exist extensively (53 no-preference vs 11 reduce + 3 other reduce conditions across CSS). Card hover differences are subtle arrow/icon color changes (e.g., `rgb(138,143,152) -> rgb(247,248,248)`, bg -> `rgb(40,40,44)`). |
| Responsive | Breakpoint scan 1440 -> 360 px: desktop nav links visible until 1025 px; at **1024 px and below** the hamburger trigger becomes visible (72x72 px at 1024, 64x64 px <=640); banner and H1 step down at **<=640 px** (H1 44 -> 24 px; buttons 40 -> 32 px high). No horizontal overflow (`scrollW == width`) across all 34 scanned widths. At <=1024 px the mobile menu is fixed under the header (`rgba(11,11,11,0.8)`, `backdrop-filter: blur(20px)`, 32 px 24 px padding, 18 s `mobileMenuIn`, 16 px links, 14 px group labels); `aria-expanded=true`, body overflow hidden. |
| Pricing page | Dark pricing page at 1440: H1 48 px/510, four plan cards (Free, Basic, Business, Enterprise) 336 px wide, simple feature comparison table, trust line, "Built for the future. Available today." 72 px H2 CTA and 6-column footer. Total 6,448 px tall. |

### 1.2 Adopt (Recommended)

| # | Pattern | How Averta uses it | Guardrail |
|---|---|---|---|
| L1 | **Near-black dark surfaces** (`#08090a` family with layered `#0f1113`/`#15181b`/`#1c2126`) | App dark theme + marketing ink hero (`#06121f`, slightly navy to match Averta's navy identity) | Use Averta's navy-tinted ink and violet accent, not Linear's exact tokens |
| L2 | **Inter with tight display tracking and clear weight hierarchy** | App and marketing typography; 650-weight concise display headings; mono for IDs/code (JetBrains Mono replaces Berkeley Mono) | Keep Averta's larger minimums for app data (13-14 px) rather than Linear's micro sizes |
| L3 | **Micro-interaction timing/easing** | `100-160 ms cubic-bezier(0.25, 0.46, 0.45, 0.94)` for hover/press/focus; 180-200 ms popover scale/fade; 280 ms drawer | No confetti, no ambient app loops |
| L4 | **Compact chrome** | 56 px app topbar (more compact than current 78 px and Linear's 73 px marketing header); 32-36 px app controls; 64 px marketing header | Keep 40 px touch targets in app; 44 px on marketing |
| L5 | **Product-window storytelling** | Marketing hero shows the real dark-theme app in a rounded window with live-looking details and optional floating annotations | Use real screenshots/components of Averta, never Linear's mock app |
| L6 | **Monochrome line iconography + single accent** | lucide icons inherit text color; violet accent for active nav/links/primary CTA; color reserved for risk and charts | No decorative multi-color icon sets in app chrome |
| L7 | **Keyboard-first & focus discipline** | Command palette, visible focus rings, menu arrow-key behavior, Esc to close | Implement only shortcuts/actions that exist in Averta |
| L8 | **Reduced-motion support** | CSS `prefers-reduced-motion` overrides + JS guards | Must be part of Phase 1 tokens, not an afterthought |
| L9 | **Tabbed product showcase** | Marketing `/product` anchors + bento dialogs show different live surfaces; hero product window may cycle pre-set screenshots only on user action (tabs) | Manual tabs only, no autoplay carousel |
| L10 | **Dark pricing/plan card grammar?** | Not adopted as a page; no pricing exists (see Reject R6) | - |

### 1.3 Reject (Recommended)

| # | What Linear does | Why Averta rejects it (or adapts it) |
|---|---|---|
| R1 | Proprietary fonts: **Berkeley Mono**, **Reenie Beanie** (handwriting accent), any Söhne-like custom font | Licensing/brand copying; Averta already bundles Inter Variable + JetBrains Mono and keeps the stack lean |
| R2 | **24 px mobile hero H1** and very small app/table text (12-13 px in places; 10 px "tiny" tokens) | Averta serves portfolio reviewers and data-heavy screens; mobile hero uses 32 px minimum and data never drops below 13 px |
| R3 | **15 perpetual looping SVG dot animations** and ambient animated product screens | Distracting in an analytics/decision-support tool; reduce to one optional slow pulse on marketing hero, pause under reduced motion |
| R4 | **1 s hero enter animation** with hidden initial state (`opacity: 0`) | Slower than needed and risks content flash/no-JS; Averta uses a shorter 600-800 ms reveal or CSS-only fade that never leaves content invisible if JS fails |
| R5 | **Product suite mega menu / "agentic" positioning / feature sprawl** | Averta has 5 app surfaces and no agents platform; a simple 4-5 link header is enough |
| R6 | **Pricing plan cards & tier comparison** | No commercial offer; copying Stripe-like pricing/plan rows would fabricate fees (see Stripe reject) |
| R7 | **Deep navy-to-purple gradient borders / colored glow** (`linear-gradient(285deg, #bac0cb, #767caf)`, `#be05ff ...`) | Averta's identity is violet/cyan signal pulse on navy/ink, not purple gradient borders |
| R8 | **Pill-shaped primary buttons everywhere** | Averta adopts 8 px rounded rectangles for actions to keep a distinct geometric signature and align with inputs/tables; pills remain for chips/status |
| R9 | **Linear's copy/structure** ("Where your teams plan, build, and review software", footer groups) | Do not reuse wording, footer categories, or product naming |
| R10 | **9,000 px marketing page density** | Averta's landing targets <= ~7,000 px desktop and <= ~10,000 px mobile with tighter sections |

---

## 2. What we adopt from Attio

Attio contributes **application UX architecture**: navigation, tables, filters/views, record pages, report cards, settings/personalization patterns. Remember the evidence limitation: Attio's app was not click-tested live; patterns are from official docs/screenshots.

### 2.1 Evidence highlights (Observed / documented)

| Area | Attio observation (evidence label from report) |
|---|---|
| Sidebar / workspace | Sidebar: workspace header (logo, workspace name dropdown, collapse toggle), Search `⌘K` + inbox, nav items (Home, Tasks, Notes, Emails, Calls, Reports, Sequences, Workflows), collapsible Records and Lists sections (max 6 lists shown + All lists search), Chats section, Invite at bottom. Main panel has page header with object/list icon, view selector, View settings, right actions. |
| Tables | Checkbox column, record cell, typed column headers, inline `+` add column, colored select pills, blue link cells; compact rows (~30-34 px in screenshots, 12-13 px text); footer row count and per-column calculations (Count empty/filled, % empty/filled, Sum, Average, Min, Max); column menu: sort asc/desc, move left/right, edit label, hide from view. |
| Sorting/filtering | Toolbar pills "Sorted by [attribute] (+N)" and "Filter" / "Advanced filter N" open popovers: multi-sort rules with drag handles and Asc/Desc; advanced filter groups with And/Or, attribute/operator/value chips; Save / Save as new view / Discard pattern. |
| Views | Table and Kanban view types, view selector, view settings, saved filters/sorts/columns; favourites. |
| Quick actions / search | `/` searches records; `Cmd/Ctrl+K` opens Quick actions modal ("Search quick actions and records...") with keyboard badges, arrow navigation, Enter; shortcut keys for notes/tasks/etc. |
| Record page & preview | Record page: breadcrumb, icon+name, edit/favourite, action row, tabs with counts, left panel Record Details + Lists, right Highlights/Activity/Emails/Notes. Preview panel: right-side drawer, "1 of 500", prev/next arrows, expand to full page, X, draggable width; row stays highlighted. |
| Dashboards / reports | Dashboards contain "report cards" with title, data-source chip, kebab (Download as image, Edit, Duplicate, Duplicate to, Delete); header has editable description, "Refresh data 2m" freshness, "+ New report"; report types Insight/Historical/Funnel/Time in stage/Stage changed; chart hover values; clicking grouped point or "View contributing data" opens records; collapsible Calculated values table + CSV download. |
| Visual system | Approx. sampled: surfaces `#fcfcfc`/`#fbfbfb`, subtle fills `#f6f6f6`/`#f0f0f0`/`#eaeaea`, hairlines `#eaeaf0`/`#e4e4e4`, primary dark `#0c0c12`-`#1e2424`, secondary `#5a5a60`-`#727278`, action blue `#246cf0`, pastel tag fills, dark tooltips. Inter family in brand/help; app font inferred. Radii ~8-12 px controls, ~12-16 px cards. Thin borders, minimal card shadows. |
| Appearance/settings | Settings sidebar with Personal (Profile, Appearance, ...) and Workspace groups; Appearance has **Light / Dark / System** cards + 7 accent swatches. Members/teams/invites exist (not relevant to Averta's scope). |
| Marketing side | White canvas, Inter/Inter Display, 64 px hero H1, black CTA on white, dark sections; 17,627 px homepage — a very long narrative site. |
| Mobile | Native mobile app screenshots (360x780) with top bar, view/filter pills, horizontally scrolling kanban; web-app responsive behavior **Unknown** (gated). |

### 2.2 Adopt / adapt (Recommended)

| # | Pattern | How Averta uses it | Scope / guardrail |
|---|---|---|---|
| A1 | **Sidebar with clear sections + collapse** | Workspace section (Overview, Accounts, Retention & Cohorts, Model Lab, Ask Averta), Views section (built-in presets), bottom status/links; 248 px expanded / 60 px rail / drawer; collapse persisted | No fake workspace switcher, no inbox/tasks/emails/calls; workspace chip is static "InsightFlow demo · Synthetic" |
| A2 | **Search + Ctrl/Cmd+K quick actions** | Command palette with Navigate / Accounts (live search) / Views / Actions; `/` focuses account search; footer hints | Only real actions: no create task/note/deal; call Averta & exports only if implemented |
| A3 | **View selector + saved/preset views** | Accounts view selector with built-in presets (All accounts, High-risk renewals, Top priority, Enterprise at risk, Starter watchlist) as URL links; optional localStorage personal views later | No fake shared views or permissions; draft-state Save/Save as new/Discard appears only once a persistence layer exists |
| A4 | **Filter/sort pills & builder** | FilterBar with removable active chips, risk band segmented tabs, selects, sort control, Reset; optional grouped conditions only if API-backed | Start flat; no full boolean algebra in v1; map every control to a real API parameter |
| A5 | **Dense data table with rich cells + footer** | Accounts table redesign: checkbox selection (for read-only bulk actions), account cell with link, risk pill, priority, MRR, renewal urgency, delta, driver; footer count + aggregates (when approved) | Keep 13-14 px data and 36-44 px rows (reject Attio's 12-13 px ultra-compact for essential data) |
| A6 | **Row preview drawer with prev/next** | Account quick-view drawer from Accounts/Risk movers; header count "3 of 25 in High-risk renewals", prev/next, expand to Account 360, close; reuse Account 360 blocks | Data comes from existing endpoints; no write actions |
| A7 | **Record page layout** | Account 360: sticky header with identity/risk/MRR/renewal; tabs/anchors Overview / Drivers / Signals / Playbook; side context card; history timeline from `/history` | Only sections with real data; no Notes/Emails/Tasks/Files tabs; playbooks stay read-only suggestions |
| A8 | **Report-card shell + chart-to-records drill-down** | Overview widgets get consistent headers, snapshot/source chip, optional copy-link/export-menu actions where supported; chart segments/rows link to filtered `/app/accounts` or Account 360; "View data table" toggle | Do not add fake edit/duplicate/delete menus unless backed by real functionality; start with Copy link / View accounts / View as table |
| A9 | **Freshness / snapshot indicator** | Snapshot chip ("Snapshot 2024-12-31") + refresh button in Overview/Model Lab/topbar | Do not imply real-time; copy says "snapshot", not "live data" |
| A10 | **Multi-select action bar** | Bottom floating bar when rows are selected: N selected, Copy IDs, Export CSV (selected/filtered), Clear; optionally "Ask Averta about selected" later | Read-only only; no Add to list / send email / delete / workflow actions |
| A11 | **Light neutral surface stack + single accent** | Light workspace surfaces `#f7f8fa` canvas, `#ffffff` surface, `#f3f5f8` subtle, hairline borders, navy text, violet accent (Averta's own) | Keep risk semantics; no Attio blue; multi-hue palette only inside charts |
| A12 | **Light/Dark/System + density control** | Preferences popover with Light/Dark/System segmented control + table density; localStorage persisted | No full settings page with fake profile/members/billing; no accent color proliferation (keep one violet accent) |
| A13 | **Empty states, shortcuts, tooltips, toasts, kebab menus** | Reusable primitives with real actions; e.g., empty Accounts result -> Clear filters; export/copy -> toast | No fake skeleton loading screens beyond real query states |
| A14 | **Accessible menus/dialogs/popovers** | Shared primitives with roles, focus trap, Esc, outside click, return focus | Follow Attio's *intent* with modern ARIA, not just visual mimicry |

### 2.3 Reject (Recommended)

| # | What Attio does | Why Averta rejects it |
|---|---|---|
| AR1 | **Full CRM feature graph**: custom objects, arbitrary attributes, list entries, Kanban views, sequences, email/calendar sync, call intelligence, workflows, custom agents, billing/roles/SSO/SCIM | Averta is a read-only churn-risk analytics workspace, not a CRM; those surfaces would be empty or fake |
| AR2 | **"Reports" buried in sidebar / object model hierarchy** | Revenue Command Center must stay the first thing users see; do not add an extra click or object taxonomy |
| AR3 | **Ultra-compact 12-13 px tables & tiny controls** | Averta's portfolio reviewers and data tables (money, probabilities) need 13-14 px minimum and comfortable row hit areas |
| AR4 | **Multi-colour chart palette on chrome / colored noun icons** | Clutters the calm neutral workspace; Averta uses monochrome nav icons and reserves color for risk/charts |
| AR5 | **Full boolean filter builder & drag-resize dashboards** | Too much complexity/persistence for v1; start with flat filters + preset views + URL state |
| AR6 | **11-colour accent swatches** | Theme/accent proliferation hurts chart/risk legibility and brand consistency; one violet accent |
| AR7 | **Kanban, confetti, celebratory motion, emoji icons as UI** | Analytics decision support; keep calm motion, no gimmicks |
| AR8 | **Share/access popovers, roles, invite modals, member tables** | No auth/workspace model; showing disabled/fake versions violates "no dead ends" |
| AR9 | **Attio brand assets, Inter Display font files, help screenshots, "Ask Attio" naming** | Do not copy proprietary assets or phrasing; recreate patterns with Averta identity |
| AR10 | **Report builder (Insight/Funnel/etc.)** | No supporting API or persistence today; phase report-card shell + drill-down first; revisit only if a backend aggregation API is approved |

---

## 3. What we adopt from Stripe

Stripe contributes **marketing narrative, editorial layout and conversion craft** - applied only to the new public website, never as a visual skin for the app.

### 3.1 Evidence highlights (Observed)

| Area | Stripe observation |
|---|---|
| Identity | White editorial canvas + deep navy ink `rgb(6,27,49)` + electric indigo `rgb(83,58,253)` action + small radii (4 px controls, 6 px cards) + flowing multicolor gradient ribbons/artwork. Söhne variable (300-weight display) + Source Code Pro. Homepage 15,000 px at 1440; 20,668 px at 390. |
| Typography | Homepage H1 48 px/55.2 px weight 300, `-0.96 px`; scales to 46 px @1024, 40 px @768, 34 px @390. Section H2 32 px/35.2 weight 300 (two-tone lead + supporting sentence in slate `rgb(100,116,141)`); hero H1 on product pages up to 56-76 px. Body 16-18 px weight 300 slate `rgb(80,97,122)`. |
| Layout | 1 px vertical guide lines at container edges (`rgb(229,237,245)`), max container 1266 px / inner 1232 px; bento grid 16 px gaps with 1 px-border flat white cards, 6 px radius, some 2/3+1/3 then 3-up then full-width; generous section padding ~96-144 px; sections alternate white, soft `rgb(248,250,253)`, one dark navy `rgb(13,23,56)` infrastructure band. |
| Hero formula | Eyebrow proof line + large light H1 (first sentence solid, continuation colored) + subcopy + 2 CTAs + product proof/logo marquee + gradient artwork. |
| Product storytelling | Interactive **bento cards** are real `<button aria-haspopup="dialog">` that open centered dialogs with description, CTA pair, 4 checkmarked benefits, detailed UI/metric panels; Esc/X closes. |
| Proof & stats | Interactive stats (56 px numbers; active navy vs inactive grey-blue) switch artwork/caption; metric + UI proof cards; customer story carousels (manual arrow buttons); dark infrastructure section with dotted node diagram + code/terminal mockups. |
| Nav | 76 px non-sticky header; large mega menus (Products 5 columns, Solutions 4, Developers 3, Resources 4; 1262 px sheet); secondary product subnav (72 px) that pins on scroll; mobile full-screen sheet with accordion rows + pinned bottom CTA row. Huge 91-link footer. |
| Pricing/pages | Pricing hero two-tone 36 px; product rows with left gradient accent + right pale price panel; native `<details>` FAQ; product pages each follow consistent hero + alternating sections; huge pages (pricing 14,276 px; payments 18,785 px). |
| Responsive | No horizontal overflow at any width; mobile CTAs stack full-width (44 px high); bento collapses to 1 column; pricing/payments pages become 24k px long; H1 scales down to 34 px on home. |
| Motion | Button/link color transitions 0.24-0.3 s `cubic-bezier(0.25,1,0.5,1)`; bento hover CSS custom props (shift/grow); logo marquee auto-scrolls ~30 px/s; entry/scroll animations partially observed; FAQ native disclosure. |

### 3.2 Adopt / adapt (Recommended)

| # | Pattern | How Averta uses it | Guardrail |
|---|---|---|---|
| S1 | **Hero formula** | Home hero: eyebrow proof ("Synthetic InsightFlow portfolio · 12,138 scored accounts · snapshot 2024-12-31"), outcome H1 ("Know which accounts are slipping - before renewal."), one-line subhead, primary **Open live demo** + secondary **Explore the product**, real product window (dark theme) with original pulse artwork | No Stripe gradient ribbons/indigo; no 300-weight thin type; no duplicate aria-hidden H1; no fake logo marquee |
| S2 | **Editorial guide-line container** | Marketing max container 1240 px, inner 1232 px, 1 px guide lines at container edges and bento wrappers (light violet-tinted hairline `#e5edf5` -> `#e3edf3`) | Subtle, decorative only; hidden below 1024 px where gutters are tight |
| S3 | **Alternating white / soft / ink bands** | Home: ink hero -> white problem -> white/product bento -> soft proof stats -> soft Ask Averta -> ink "Under the hood" architecture -> soft honest-by-design -> soft final CTA -> ink footer; product/model pages alternate white/soft with one ink band | Keep landing <= ~7,000 px at 1440 and <= ~10,000 px at 390; one dark band, not a gradient showcase |
| S4 | **Interactive bento cards with accessible dialogs** | 5-6 capability cards (Command Center, Accounts & Account 360, Cohorts, Model Lab, Ask Averta, API/lineage); each is a `<button>` opening a dialog with description, 3-5 checkmarked capabilities, real screenshot/metric, CTA "Open live view" + "Read more" | Only real features; no fake "duplicate/delete/edit"; dialog content grounded in audit |
| S5 | **Two-tone section headings** | Marketing H2s: lead clause in navy + continuation in slate on the same line/adjacent (`Know the exposure. See the reason.`), using Averta type scale 28-40 px weight 600 | Not Stripe's 300-weight/32 px exact style; keep contrast for muted continuation >= 4.5:1 or treat as large text >=3:1 |
| S6 | **Interactive proof metrics** | Four real proof points as accessible stat buttons: 12,138 accounts / $3.53M MRR; 2,703 high-risk / $562K (16.0%); ROC-AUC 0.765 / PR-AUC 0.160; 4.22x top-5% churn capture lift. Clicking/tabbing switches a short caption + simple mini visual (real data/screenshot) | Inactive stat text must remain readable (target AA); no fake "$1.9T" style scale; label synthetic snapshot; no autoplay |
| S7 | **Product mockup + floating annotations** | Hero and product sections place a real redesigned-app product window over a restrained violet/ink pulse backdrop with 2-4 white annotation callouts ("MRR exposure", "Driver breakdown", "Threshold policy", "Ask Averta"); annotations collapse to bullets <1024 px | Annotations decorative `aria-hidden`; real screenshot must stay legible; no stock photos |
| S8 | **Metric + UI proof cards** | Case-study-style blocks for the synthetic InsighFlow portfolio using real questions: "Which segments carry high-risk MRR?", "Why is Account #12136 flagged?", "What happens if we contact 50% of high-risk accounts at a 20% success rate?" -> show real KPI/mock cards + synthetic label | Never present InsightFlow as a real customer or claim real saved revenue; hypothetical scenarios labelled hypothetical |
| S9 | **Two-CTA pattern** | Every hero/section CTA pair: primary violet "Open live demo" / "Inspect Model Lab" + secondary outline/text "Explore the product" / "View on GitHub" / "Read API docs"; stacked full-width on mobile | Don't invent "Contact sales"; secondary links must be real |
| S10 | **Lightweight product subnav + mobile sheet** | `/product` sticky 48 px anchor bar (horizontally scrollable chips on mobile); marketing mobile sheet with 18 px rows, focus trap, pinned CTA; `aria-expanded` on trigger | Far smaller than Stripe's mega menus; no accordion unless sub-items exist |
| S11 | **Dark architecture section** | Ink "Under the hood" band with pipeline node diagram (Generate -> Validate -> Snapshots & Labels -> Train/Backtest -> Explain -> Score -> Serve; PostgreSQL, FastAPI, HistGradientBoosting, SHAP, OpenUI) + short CLI snippet + real counts | Use Averta's own diagram, not Stripe's node visuals; only real tech/metrics; optional slow pulse line animated under reduced-motion rules |
| S12 | **Data tables & FAQ disclosures** | Marketing model page can show metric tables with hairline borders; use native `<details>/<summary>` for FAQ/limitations lists on marketing model page | No fake pricing table; keep tables responsive (scroll inside container) |
| S13 | **Closing CTA band + simplified footer** | Soft band "Explore the live demo." with primary/secondary buttons and compact 4-column footer (<=20 links) + MIT license + synthetic-data/snapshot note | No 91-link directory; no newsletter form (no backend); no dead legal links |
| S14 | **Interactive stat/card hover & page build** | Subtle hover on bento cards (border brightening, arrow nudge) 160 ms; one-time hero reveal 600-800 ms; manual-only tab/stat changes | No auto marquee/carousels, no layered H1 trick, no photographic stock storytelling |

### 3.3 Reject (Recommended)

| # | What Stripe does | Why Averta rejects it |
|---|---|---|
| SR1 | **Brand assets**: indigo `#533afd`, Söhne/Source Code Pro fonts, flowing rainbow gradient ribbons, proprietary product illustrations, customer logos, photography | Proprietary identity; Averta uses its own violet/navy/pulse language, Inter + JetBrains Mono, and real app visuals |
| SR2 | **Mega menus (30+ links) and 91-link footer** | Averta has six real surfaces; large menus create dead links and maintenance burden. Use <=5 top links and <=20 footer links |
| SR3 | **15,000-20,000 px pages / 30+ product catalogue** | Focused portfolio product; target <= ~7,000 px home desktop; one Product page and one Model & data page |
| SR4 | **Gradient ribbons/blobs inside product UI** | Marketing-only restraint; app surfaces stay neutral and calm (Linear/Attio discipline) |
| SR5 | **300-weight thin display typography & 76 px headings at mobile sizes** | Inter at 300 looks weak on Windows/for data; use 600-650 weights, 60 px max desktop, 32 px min mobile |
| SR6 | **Duplicated H1 layers with `aria-hidden` gradient text** | Accessibility/SEO risk; Averta uses a single semantic H1 with CSS color fallback |
| SR7 | **Continuous auto-scrolling logo marquee / auto carousels** | Distraction and reduced-motion burden; use static stack/evidence strips and manual controls |
| SR8 | **Pricing page, fee tables, plan tiers, "Contact sales"** | No commercial offer exists; fabricating pricing contradicts the product's honest positioning |
| SR9 | **Photographic/lifestyle storytelling and invented scale claims** | Averta's evidence is its synthetic dataset, model evaluation, and working UI; no stock photos, no fake scale/uptime/volume claims |
| SR10 | **Native `<details>` styling copied verbatim / long multi-page pricing-style product catalogue** | Keep native disclosures for semantics if used, but style to Averta tokens and limit page count |
| SR11 | **Sitemap scale / SEO directory patterns** | Not needed; small focused site with clear routes |

---

## 4. Cross-reference decision matrix

| Averta need | Linear | Attio | Stripe | Decision |
|---|---|---|---|---|
| Dark theme look & feel | Strong near-black surfaces, Inter, tight tracking, subtle borders | Light workspace emphasis | Dark bands within light site | **Linear dark tokens + Averta navy/violet** for app dark + marketing ink bands |
| Light workspace | - | Neutral `#fcfcfc`/`#f6f6f6` surfaces, hairlines, compact tables | White editorial | **Attio-style neutral surfaces with Averta navy text/violet accent** |
| Marketing hero | Product window on dark, precise type | Very long marketing narrative | Outcome-first hero + proof + dual CTA + artwork | **Stripe hero formula + Linear dark surface + Averta pulse art + real product window** |
| Marketing proof | Product screens in sections | Help/demo screenshots | Interactive stats + metric cards + case studies | **Real Averta metrics + interactive stat selector + real product visuals** |
| Tables | - | Dense, rich cells, footer calculations, column menu | Pricing comparison tables | **Attio table pattern with Averta readability floors** |
| Navigation | Lightweight top nav + product window tabs | Sectioned sidebar, command palette, view selector | Product subnav + mobile sheet | **Attio app sidebar/palette + Linear compact chrome + Stripe mobile sheet for marketing** |
| Filters & views | - | Saved table/kanban views, filter builder, save/discard | - | **Preset views + URL state in v1; personal localStorage views later; flat filters** |
| Record detail | Issue/detail tabs in product window | Record page + preview drawer | - | **Attio record/preview patterns on existing Account 360 data** |
| Charts & drill-down | - | Chart-to-records drill-down, calculated values table | Clean proof visuals | **Attio drill-downs + Averta chart tokens** |
| Settings | - | Settings shell / appearance cards / swatches | - | **Minimal Preferences popover (theme/system/density) only** |
| Motion | 100-160 ms micro easing, reduced-motion rules, but ambient loops | Documented UI states; unofficial motion not verified | 0.24-0.3 s transitions, card hovers, marquees | **Linear timing + reduced motion; no ambient app loops; one-time marketing reveal; no marquee** |
| Typography | Inter + tight display, 44->24 px hero | Inter/Inter Display marketing; app ~12-13 px | Söhne 300 large display | **Inter Variable 600-650 + JetBrains Mono; app data >=13 px; marketing hero 32->60 px** |
| Radii/shadows | 4-24 px radii, sparse shadows | ~8-16 px controls/cards, minimal shadows | 4-6 px small radii, flat cards | **4/6/8/12/16 + pills; border-first cards; shadows for overlays/windows only** |
| Color | Monochrome + white CTA + purple accents | Neutral + blue action + pastel tags + chart hues | White/navy/indigo + gradient art | **Averta violet + navy + risk semantics; chart hues only in charts; marketing pulse gradient only as artwork** |

---

## 5. How Averta maintains its own identity

1. **Name & narrative.** Averta is about *averting* churn for the fictional InsightFlow B2B SaaS; the brand owns a clear POV - decision support, not automation. None of the reference sites share this story.
2. **Signal pulse motif.** The logo's signal-pulse crossbar becomes the ownable visual idea: a violet-to-cyan pulse line over ink/navy with hairline grid guides and restrained glow. It appears in the marketing hero/architecture, empty states, and tiny brand moments - never as Stripe-style rainbow ribbons or Linear's purple gradient borders.
3. **violet as the single action accent.** `#7c3aed` (light) / `#a78bfa` (dark) instead of Attio/Stripe blue or Linear's purple; risk rose/amber/slate stay semantic. No accent color picker.
4. **Ink-navy, not pure black or Stripe navy.** Marketing ink `#06121f` / app dark `#08090a` with Averta navy-tinted light text `#0b1f33`; distinct from Linear's pure grayscale and Stripe's `#061b31`.
5. **Inter + JetBrains Mono.** Bundled open-source fonts with tabular numerals; no proprietary Söhne/Berkeley Mono/Inter Display copies.
6. **8 px action geometry.** Buttons/inputs are 8 px rounded rectangles (between Stripe's 4 px and Linear's pills); pills are reserved for status/filter/eyebrow chips and avatars. Cards use 12 px, dialogs 16 px, product window 20 px.
7. **Density with a readability floor.** Workspace density inspired by Attio but never below 13 px data / 14 px body; compact 36 px rows are opt-in density, default 44 px.
8. **Honesty as creative material.** Synthetic-data badges, censoring/suppression semantics, non-causal disclaimers, "hypothetical" scenario labels, ranking-signal caveats, and a Limitations tab are presented confidently as proof of rigor - not hidden in footnotes. Marketing uses only real Averta metrics.
9. **Read-only confidence.** No fake create/delete/share flows. The demo's no-sign-up, read-only nature is stated up front; actions are genuinely available ones (filter, inspect, drill down, export displayed data, ask, share a URL).
10. **One coherent system across the front door and the workspace.** The marketing hero shows the real dark-theme workspace built from the same tokens; the app's light theme shares the same type, spacing, icon language, and violet/risk palette as the marketing light sections; the OpenUI answer components use the same primitives.

---

## 6. Unresolved reference questions

| # | Question | Impact | Recommendation |
|---|---|---|---|
| RQ1 | Marketing hero: ink-dark hero (chosen) vs white editorial hero? | Brand continuity vs Stripe-style white openness | Keep **ink-dark hero** with a light editorial body; revisit after first visual prototype review |
| RQ2 | Should the app default to `System` theme or force light for first-time demo visitors? | First impression; dark-mode showcase value | `System` default (OS-respecting, existing pre-paint behavior); evaluators can toggle via Preferences |
| RQ3 | How many bento capabilities on Home, and should dialogs or anchor links be used? | Marketing build effort; accessibility | 5-6 cards with dialogs (real screenshots + checklist + CTA); no links that jump nowhere |
| RQ4 | Do we keep `Docs` in the marketing header pointing to `/docs` (Swagger) or to a curated docs index? | Perceived polish vs effort | Point `Docs` to GitHub docs index or a simple `/docs` link set; if Swagger is shown, label it "API reference" to set expectations |
| RQ5 | Marketing `/updates` page in v1 or later? | Scope | Defer to optional Phase 8 P2; footer can link to GitHub ROADMAP until then |
| RQ6 | Is a static stack/metrics strip needed to replace a logo marquee? | Hero rhythm | Yes: a quiet "Built with Python, FastAPI, PostgreSQL, scikit-learn, SHAP, React, OpenUI" strip / text row, no fake client logos |
| RQ7 | How much of Attio's report-card kebab menu can be real? | Avoid fake controls | Start with **Copy link** + **View as table** + **View accounts** (all real); omit Edit/Duplicate/Delete until functionality exists |

*Awaiting approval before implementation.*

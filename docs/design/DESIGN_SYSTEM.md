# Averta - Design System ("Signal")

**Status:** Proposed system for approval. No application code is changed by this document.
**Companion documents:** [Product Vision](../product/PRODUCT_VISION.md) · [Information Architecture](../product/INFORMATION_ARCHITECTURE.md) · [Reference Decisions](REFERENCE_DECISIONS.md) · [Implementation Roadmap](../architecture/IMPLEMENTATION_ROADMAP.md)

> **Evidence convention**
> - **Observed** = measured/read in the current Averta frontend (`frontend/src/index.css`, `ui.tsx`, live audit `research/averta-full-application-audit/REPORT.md`) or reference research.
> - **Recommended** = target decision in this blueprint.
> - Values marked "target" have not been contrast-verified yet; WCAG AA checks are an implementation/QA gate.

---

## 0. Design direction in one page

**"Signal"** is Averta's own design language: **ink-dark precision, neutral data surfaces, one violet signal accent, and risk color used only for risk.**

| Layer | Source of discipline | What Averta does with it |
|---|---|---|
| Brand & dark surfaces | **Linear** | Near-black ink surfaces, Inter display with tight tracking, compact chrome, crisp focus and 100-160 ms micro-interactions, monochrome iconography, a product-window hero |
| Application workspace | **Attio** | Neutral light data surfaces, dense tables, view selector/presets, filter chips, preview drawer, record-page tabs, chart-to-accounts drill-downs, keyboard palette |
| Marketing storytelling | **Stripe** | Outcome-first hero, hairline editorial grid, alternating white/soft/ink bands, interactive bento with dialogs, real proof metrics, mobile sheet navigation |
| Averta identity | Own | Violet signal accent `#7c3aed` / `#a78bfa`, the logo's **pulse** motif, risk semantics (rose/amber/slate), synthetic InsightFlow narrative, "honest by design" disclaimers, Inter + JetBrains Mono |

**What changes most from today's "premium fintech analytics" look (Observed baseline):**

| Today (Observed) | Target (Recommended) |
|---|---|
| Heavy 20 px rounded white cards with soft shadows everywhere (`rounded-2xl`, canvas `#f4f6f9`) | 12 px bordered cards, mostly border-only elevation, neutral `#f7f8fa` canvas; shadows reserved for popovers/dialogs |
| 10-12 px type dominates; H1 22 px, card titles 15 px, micro labels 10 px | 13-14 px minimum for data/body; clear 22 px page title / 28-36 px KPI values; 11 px only for uppercase eyebrows/meta |
| Violet+navy "fintech" rounded aesthetic, mixed chart hues | Near-black dark mode (Linear-grade), neutral light workspace, single violet action accent, risk-only color semantics |
| Sidebar 256 px fixed at >=1024; header up to 78 px desktop / 206 px mobile | Sidebar 248 px expanded >=1280, 60 px rail 1024-1279, drawer <1024; topbar 56 px; mobile topbar 56 px |
| Tabs are unstyled-state buttons without ARIA; native selects; small inputs | Accessible Tabs/Menu/Dialog/Combobox primitives, consistent 8 px controls, 40 px touch targets |
| No motion tokens | Explicit duration/easing scale, reduced-motion support, no ambient loops in app |

**Do not copy reference products (Recommended):** no Söhne/Berkeley Mono/Inter Display assets, no Stripe indigo/ribbon artwork, no Attio blue/wordmark/help screenshots, no Linear logo or "agentic" copy. Borrow patterns and discipline, not identity.

---

## 1. Color tokens

### 1.1 Token architecture (Recommended)

Use a three-layer token model, exposed as CSS custom properties in `frontend/src/index.css` and mapped into Tailwind v4 `@theme`:

1. **Primitive ramps** (violet, slate, rose, amber, blue, etc.) - rarely used directly in components.
2. **Semantic tokens** (`--av-bg-*`, `--av-text-*`, `--av-border-*`, `--av-accent-*`, `--av-risk-*`) - the only tokens components consume.
3. **Component/tokens aliases** when needed (e.g., `--av-chart-grid` referencing primitives, or `--av-button-primary-bg: var(--av-accent)`).

During migration, existing `--color-*` variables remain as aliases to the new semantic tokens so Recharts and existing classes continue to work; remove aliases only after all pages migrate.

### 1.2 App semantic tokens - light and dark

| Semantic token | Light (Recommended) | Dark (Recommended) | Use |
|---|---|---|---|
| `--av-bg-canvas` | `#f7f8fa` | `#08090a` | App background / page canvas |
| `--av-bg-surface` | `#ffffff` | `#0f1113` | Cards, sidebar, table surface |
| `--av-bg-subtle` | `#f3f5f8` | `#15181b` | Hover rows, secondary panels, table header fill |
| `--av-bg-muted` | `#edf1f5` | `#1b1f24` | Active nav, selected rows, input fill |
| `--av-bg-elevated` | `#ffffff` | `#1c2126` | Menus, popovers, dialogs, tooltips |
| `--av-bg-inset` | `#f8fafc` | `#0b0d0f` | Well / code / chart plot background (optional) |
| `--av-overlay` | `rgba(11, 31, 51, 0.36)` | `rgba(0, 0, 0, 0.62)` | Modal/drawer scrim |
| `--av-text-primary` | `#0b1f33` | `#f7f8f8` | Headings, primary values |
| `--av-text-secondary` | `#4b5d72` | `#b3bcc8` | Body copy, labels |
| `--av-text-tertiary` | `#687a8e` | `#8b95a3` | Captions, helper text, axis labels (target >=4.5:1 for 12 px; verify) |
| `--av-text-disabled` | `#9aa8b8` | `#5d6673` | Disabled text/icons only |
| `--av-text-inverse` | `#f7f8f8` | `#0b1f33` | Text on inverse surfaces |
| `--av-border-subtle` | `#eef1f5` | `#1a1d21` | Row dividers, inner separators |
| `--av-border-default` | `#e1e6ec` | `#24282e` | Card borders, inputs, table outline |
| `--av-border-strong` | `#cbd4de` | `#343a42` | Hover borders, emphasized containers |
| `--av-accent` | `#7c3aed` | `#a78bfa` | Links, active primary accent, charts' primary hue |
| `--av-accent-hover` | `#6d28d9` | `#c4b5fd` | Hover state for accent text/buttons |
| `--av-accent-active` | `#5b21b6` | `#ddd6fe` | Pressed state |
| `--av-accent-soft` | `#f5f3ff` | `rgba(167, 139, 250, 0.14)` | Selected/soft badges, icon tiles |
| `--av-accent-border` | `#ddd6fe` | `rgba(167, 139, 250, 0.32)` | Soft accent containers |
| `--av-on-accent` | `#ffffff` | `#1e1338` | Text/icon on solid accent buttons |
| `--av-focus-ring` | `#7c3aed` | `#a78bfa` | 2 px focus outline (2 px offset) |
| `--av-selection` | `rgba(124, 58, 237, 0.14)` | `rgba(167, 139, 250, 0.20)` | Text selection, row selected tint |

> **Dark-mode button rule:** in dark mode the solid primary button uses `--av-accent` (`#a78bfa`) with `--av-on-accent` (`#1e1338`) text for contrast, or the inverse neutral button (`#f7f8f8` bg / `#08090a` text) where the surrounding surface is already accent-heavy (e.g., marketing ink band). Do not put white text on `#a78bfa`.

### 1.3 Risk and status tokens

| Semantic token | Light | Dark | Use |
|---|---|---|---|
| `--av-risk-high` | `#e11d48` | `#fb7185` | High-risk fill/dot/line |
| `--av-risk-high-text` | `#be123c` | `#fb7185` | High-risk text on soft/surface (deeper in light for contrast) |
| `--av-risk-high-soft` | `#fff1f3` | `#3a1622` | High-risk pill/callout background |
| `--av-risk-high-border` | `#fecdd3` | `#6b2136` | High-risk container border |
| `--av-risk-medium` | `#d97706` | `#fbbf24` | Medium-risk fill/dot/line |
| `--av-risk-medium-text` | `#b45309` | `#fbbf24` | Medium-risk text |
| `--av-risk-medium-soft` | `#fff7ea` | `#352711` | Medium-risk background |
| `--av-risk-medium-border` | `#fde68a` | `#6b4a12` | Medium-risk border |
| `--av-risk-low` | `#64748b` | `#94a3b8` | Low-risk fill/dot/line |
| `--av-risk-low-text` | `#475569` | `#94a3b8` | Low-risk text |
| `--av-risk-low-soft` | `#f1f5f9` | `#1e293b` | Low-risk background |
| `--av-risk-low-border` | `#cbd5e1` | `#334155` | Low-risk border |
| `--av-info-*` | violet family | violet family | Informational callouts (no second blue accent) |
| `--av-critical` (errors) | reuse `--av-risk-high` family | reuse `--av-risk-high` family | Error states, destructive/never-used-in-read-only except error |

Rules:
- **Never color-only:** risk bands always combine color + text label (High/Medium/Low) and, where space allows, a dot or icon. Chart series must be distinguishable by label/legend and, for critical series, shape/pattern.
- **Semantic risk tokens only in risk contexts.** Do not use rose for generic errors and risk in the same view without labels (error cards may use the high-risk family but must be clearly titled).
- **Positive deltas are not always green:** risk *decrease* is good (low/slate), risk *increase* is bad (high/rose). MRR/revenue deltas use neutral positive/negative styling with arrows and context (not risk colors).

### 1.4 Charts palette (Recommended)

| Token | Light | Dark | Series |
|---|---|---|---|
| `--av-chart-1` | `#7c3aed` | `#a78bfa` | Primary (Total MRR, active series, primary bars/lines) |
| `--av-chart-2` | `#2563eb` | `#60a5fa` | Secondary comparison (e.g., Validation ROC) |
| `--av-chart-3` | `#d97706` | `#fbbf24` | Medium / caution series |
| `--av-chart-4` | `#e11d48` | `#fb7185` | High-risk series |
| `--av-chart-5` | `#64748b` | `#94a3b8` | Low-risk / observed churn success series |
| `--av-chart-neutral` | `#94a3b8` | `#64748b` | Baselines, prior period, secondary context |
| `--av-chart-grid` | `#e8edf3` | `#1f2d45` | Grid lines |
| `--av-chart-axis` | `#64778b` | `#8fa4bb` | Axis tick labels (12 px) |
| `--av-chart-muted` | `#94a3b8` | `#64748b` | Inactive/background series |
| `--av-chart-cursor` | `rgba(124, 58, 237, 0.06)` | `rgba(167, 139, 250, 0.08)` | Hover band/cursor |
| `--av-chart-tooltip-bg` | `#ffffff` | `#1c2126` | Tooltip background |
| `--av-chart-tooltip-border` | `#e1e6ec` | `#343a42` | Tooltip border |

Rules: risk-band series always map high/medium/low to rose/amber/slate in both chart and legend order (High, Medium, Low in tables; chart stacking order Low -> Medium -> High from bottom). Maximum 5 categorical hues; beyond that use neutral steps or small multiples. Legend + tooltip always visible for multi-series charts; provide a "View data table" alternative.

**Heatmap (cohorts):** sequential rose ramp (Light: low `#fef2f2` -> mid `#fda4af` -> high `#9f1239`; Dark: `#2a1620` -> `#9f3a55` -> `#fb7185`). Text contrast tested per band; suppressed (`*`) and blank cells use neutral subtle fill/border + tooltip reason. Never color-only: each cell shows its rate or marker.

### 1.5 Marketing palette (Recommended)

| Token | Value | Use |
|---|---|---|
| `--mk-ink` | `#06121f` | Hero, dark architecture band, footer (Linear-inspired near-black navy) |
| `--mk-ink-raised` | `#0b1b2e` | Product window frames/bento on ink |
| `--mk-ink-border` | `#1c2f44` | Hairlines on ink |
| `--mk-ink-text` | `#f7f8f8` | Primary text on ink |
| `--mk-ink-muted` | `#9fb2c8` | Secondary text on ink (target AA; verify) |
| `--mk-paper` | `#ffffff` | Editorial sections |
| `--mk-paper-soft` | `#f6f9fb` | Alternating soft bands, final CTA band |
| `--mk-guide` | `#e5edf5` | Vertical guide lines, bento borders |
| `--mk-navy` | `#061b31` | Display/heading text on light |
| `--mk-slate` | `#4f6178` | Body text on light |
| `--mk-muted` | `#67788d` | Secondary body/meta on light (verify contrast) |
| `--mk-violet` | `#7c3aed` | Accent text/CTA on light |
| `--mk-violet-bright` | `#a78bfa` | Accent on ink, pulse line |
| `--mk-cyan` | `#60a5fa` | Pulse gradient end-stop (used sparingly) |
| `--mk-pulse-gradient` | `linear-gradient(100deg, #a78bfa 0%, #60a5fa 55%, #60a5fa 100%)` | Pulse line/graphic only; never as text fill on light without fallback color |

Pulse artwork: original thin line/ribbon with subtle grid dots and fade; no rainbow ribbons, no stock photography. Marketing gradient text is limited to an accent span with a solid-color fallback and a single semantic `<h1>`.

### 1.6 Current token mapping (Observed -> Recommended)

| Current token (`frontend/src/index.css`) | Current light value | Maps to |
|---|---|---|
| `--color-canvas` `#f4f6f9` | Canvas | `--av-bg-canvas` `#f7f8fa` (dark `#08090a` already close to `--av-bg-canvas` dark) |
| `--color-surface` `#ffffff` | Surface | `--av-bg-surface` (dark `#0f1113`, today `#101a2c`) |
| `--color-panel` `#f8fafc` / `--color-panel-strong` `#f1f5f9` | Panels | `--av-bg-subtle` / `--av-bg-muted` |
| `--color-ink-500/600/700/800/900/950` | Slate/navy text | `--av-text-tertiary/secondary/primary` mappings |
| `--color-line` `#e3e8ef` / `--color-line-strong` `#cfd8e3` | Borders | `--av-border-default` / `--av-border-strong` |
| `--color-brand-500/600/700` | violet accent | `--av-accent` / `--av-accent-hover` / `--av-accent-active` |
| `--color-risk-high/medium/low` + `-soft` | Risk | `--av-risk-*` |
| `--color-chart-*` | Chart palette | `--av-chart-*` (keep `--color-chart-*` aliases for Recharts during migration) |
| `--shadow-card` | Card shadow | Removed as default; optional `--shadow-xs` or border only |
| `--radius-xl` 16 px / `--radius-2xl` 20 px | Radii | Component mappings in §4 (cards 12 px, dialogs 16 px) |

---

## 2. Typography

### 2.1 Families (Recommended, based on Observed current fonts)

| Role | Family | Fallback | Notes |
|---|---|---|---|
| UI + display | **Inter Variable** (`@fontsource-variable/inter`, already bundled) | `ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif` | No Söhne, no separate Inter Display purchase; variable weights 400-650 |
| Data mono | **JetBrains Mono Variable** (`@fontsource-variable/jetbrains-mono`, already bundled) | `ui-monospace, SFMono-Regular, Menlo, monospace` | IDs, hashes, config values, code, keyboard shortcut badges |
| Numerals | Inter with `font-variant-numeric: tabular-nums` | - | Always for MRR, probabilities, deltas, counts, table numbers |

Loaded via `@fontsource-variable` packages; `font-display: swap`; preload only the Latin subset if self-hosted (bundle already present - do not add new font families/weights beyond variable files).

### 2.2 App type scale (Recommended)

| Token | Size / line-height | Weight | Usage |
|---|---|---|---|
| `text-2xs` | 11 px / 16 px, uppercase, tracking `0.075em` | 600 | Eyebrows, table column headers, tiny meta chips (never essential data) |
| `text-xs` | 12 px / 16 px | 450-500 | Helper text, captions, chart axis ticks, badges, footnotes |
| `text-sm` | 13 px / 20 px | 400-500 | **Minimum table data**, compact controls, metadata |
| `text-base` | 14 px / 21 px | 400-500 | **Default app UI**: body, inputs, buttons, standard table cells |
| `text-md` | 15 px / 22 px | 500 | Emphasized body, large button labels, tab labels |
| `text-lg` | 16 px / 24 px | 600 | Card/panel titles (replaces 15 px H2 where appropriate) |
| `text-xl` | 18 px / 26 px | 600 | Dialog/drawer titles, section headings |
| `text-2xl` | 22 px / 28 px, tracking `-0.015em` | 650 | Page title H1 |
| `text-3xl` | 28 px / 34 px, tracking `-0.02em` | 650 | KPI values, key numbers |
| `text-4xl` | 36 px / 40 px, tracking `-0.025em` | 650 | Hero score/primary figure (Account 360 probability; Overview primary KPI if emphasized) |

Rules:
- **Floor:** no essential data, table cell, body copy, or control label below 13 px; 12 px only for captions/axes; 11 px only for uppercase meta.
- **Weights:** 400 regular, 500 medium, 600 semibold, 650 display emphasis. Avoid 300 for UI/headings in app; avoid 700+ except rare marketing emphasis.
- **Sentence case** everywhere, including buttons, tabs, labels ("Risk drivers", not "Risk Drivers"). Uppercase only for 11 px eyebrows / table headers.
- **Numbers:** tabular; currency format per `format.ts` (`$3,525,968` in compact KPIs, exact with decimals where appropriate); probability `34.9%`; deltas include sign and unit (`+32.0 pts`, `+0.2 pts`); risk band text always with label.
- **Truncation:** IDs never truncated; long labels use title/tooltip; table cells single-line with ellipsis + title attr; no clipped numbers.

### 2.3 Marketing type scale (Recommended)

Use fluid `clamp()` values; sizes are targets.

| Token | Size / line-height | Weight / tracking | Usage |
|---|---|---|---|
| `display-1` | `clamp(2rem, 5.5vw, 3.75rem)` = 32 px at 360 -> 60 px at 1440; line-height 1.02 | 640, tracking `-0.035em` | Home hero H1 (max 2-3 lines desktop; verb-led). At 360 px verify 2-4 lines; no 76 px giants |
| `display-2` | `clamp(1.75rem, 3.2vw, 2.5rem)` = 28 -> 40 px; line-height 1.1 | 620, tracking `-0.025em` | Section H2s |
| `display-3` | `clamp(1.25rem, 2vw, 1.5rem)` = 20 -> 24 px; line-height 1.25 | 600, tracking `-0.015em` | Sub-section H3, bento card titles |
| `lead` | `clamp(1.0625rem, 1.4vw, 1.25rem)` = 17 -> 20 px; line-height 1.55 | 450 | Hero subhead, section leads |
| `body` | 16 px / 1.6 | 400-450 | Marketing body |
| `body-sm` | 14 px / 1.5 | 450 | Card captions, footer links |
| `eyebrow` | 12 px / 16 px, uppercase tracking `0.08em` | 600 | Hero eyebrow/proof pill, section labels |
| `button` | 14-15 px / 1 | 550 | Header/hero CTAs |

Rules: one semantic `<h1>` per page; no duplicated aria-hidden H1 layers; no 300-weight thin display at small sizes; line length 55-70 characters for body paragraphs; product-window annotations use 12-13 px labels.

---

## 3. Spacing, layout and grid

### 3.1 Spacing scale (Recommended)

Base unit **4 px**. Allowed steps: `0, 1(4), 2(8), 3(12), 4(16), 5(20), 6(24), 8(32), 10(40), 12(48), 16(64), 20(80), 24(96)`. Avoid arbitrary 1-2 px/half-step values except 1 px borders/hairlines.

| Context | Value |
|---|---|
| App page padding | 16 px <640; 24 px 640-1023; 32 px >=1024 |
| App topbar height | 56 px (all) |
| Sidebar widths | 248 px expanded >=1280; 60 px rail 1024-1279; off-canvas 280-300 px <1024 |
| Card padding | 16 px compact; 20 px default; 24 px large feature cards |
| Section vertical gap in app | 24 px (16 px mobile); up to 32 px between major page sections |
| Grid gaps | KPI strip 12 px; content grids 16-24 px |
| Marketing container | max-width 1240 px; inner content 1232 px at 1440 with 24 px gutters; guide lines at outer edges (inspired by Stripe's editorial grid) |
| Marketing section padding | 56 px mobile; 80 px tablet; 96-112 px desktop |
| Marketing header height | 64 px desktop; 56 px mobile |
| Marketing buttons | 40-44 px height; 16-20 px horizontal padding; mobile hero CTAs 44-48 px full-width |
| Form controls (app) | 32 px compact pointer / 36 px default; 40 px minimum on touch |

### 3.2 Layout grids (Recommended)

| Surface | >=1280 (xl) | 1024-1279 (lg) | 768-1023 (md) | <768 (sm/xs) |
|---|---|---|---|---|
| App shell | 248 px sidebar + fluid main | 60 px rail + fluid main | Drawer + fluid main | Drawer + fluid main |
| KPI strip | 5 columns | 3 columns | 2 columns | 1 column (<480) / 2 columns (480-767) |
| Overview content | 12-col grid: 8/4 split for trend + scenario; 6/6 or 7/5 for movers/matrix | 12-col single-column-ish cards; 6/6 where cards fit | Single column; some KPI pairs | Single column |
| Accounts table | Full-width card; filter bar inline | Full-width; filter bar wraps | Table scrolls inside card; filters in sheet | Table scrolls inside card with sticky first column, or row cards <480; filters in sheet |
| Account 360 | Header + 5 KPI tiles; main 8-col + side 4-col (summary/playbook) | 2-col content; 5 KPI tiles may become 3+2 | Single column with sticky section nav chips | Single column; tabs scroll inside container |
| Model Lab | Content + right settings panel (320 px) for Threshold | Settings panel stacked above chart | Stacked | Stacked; tabs scroll inside container |
| Marketing bento | 6-col bento (2/3+1/3, 3-up) | 3-up cards | 2-up cards | 1 column |
| Marketing stats | 4 in a row | 4 in a row | 4 in a row (compact) | 2x2 grid |
| Marketing footer | 4 columns + notes row | 4 columns | 2 columns | 1 column accordion or stacked |

### 3.3 Breakpoints (Recommended)

Keep Tailwind's default breakpoint names so existing utilities continue to behave predictably: `sm` 640 px, `md` 768 px, `lg` 1024 px, `xl` 1280 px, `2xl` 1440+ px (default 1536 is treated as a max-width design ceiling at 1440). Sub-640 px styles are mobile-first base styles (with an optional extra `max-[480px]` tweak when a 2-column phone layout must become 1 column).

Layout thresholds used in this document map to those breakpoints: <640 phone, 640-767 large phone/small tablet, 768-1023 tablet, 1024-1279 laptop with sidebar rail, >=1280 desktop with expanded sidebar. QA widths are fixed: **360, 390, 768, 1024, 1280, 1440** plus a 640 spot check (no horizontal overflow at any).

---

## 4. Borders, radii and shadows

### 4.1 Radii (Recommended)

| Token | Value | Applied to |
|---|---|---|
| `--radius-xs` | 4 px | Badges/count chips, kbd keys, checkboxes, tiny tags |
| `--radius-sm` | 6 px | Menu items, compact inputs/selects, table header hover, small chips |
| `--radius-md` | 8 px | Buttons, inputs, selects, segmented controls, nav rail items |
| `--radius-lg` | 12 px | Cards, chart cards, bento cards, popovers, toasts |
| `--radius-xl` | 16 px | Dialogs, drawer panels, mobile sheets, modal content |
| `--radius-window` | 20 px | Marketing product window frame / large media frames only |
| `--radius-full` | 9999 px | Status pills, risk pills, avatars, switches, filter chips |

- Primary buttons are **8 px rounded rectangles** (Averta identity), not Linear-style full pills and not Stripe's 4 px. Pills are reserved for status/risk/filter chips and compact marketing eyebrow tags.
- Current `rounded-xl` (16 px) / `rounded-2xl` (20 px) cards move to 12 px cards and 16 px dialogs; no redesign component should introduce 20 px cards.

### 4.2 Borders (Recommended)

- Hairline default: `1px solid var(--av-border-default)` on cards/inputs/tables.
- Row separators: `1px solid var(--av-border-subtle)`.
- Focus: `outline: 2px solid var(--av-focus-ring); outline-offset: 2px; border-radius` preserved (never rely on color alone).
- Selected row: background `--av-bg-muted` + 2 px violet accent bar at left (or accent checkbox), not border color only.
- Marketing guide lines: `1px solid var(--mk-guide)` at container edges and bento borders; white bento cards sit inside framed wrappers with 1 px guide border.

### 4.3 Shadows (Recommended)

| Token | Light | Dark / Ink | Use |
|---|---|---|---|
| `--shadow-xs` | `0 1px 2px rgba(8,9,10,0.04)` | `0 1px 2px rgba(0,0,0,0.40)` | Optional subtle lift for sticky bars/table headers |
| `--shadow-pop` | `0 8px 24px rgba(8,9,10,0.10), 0 0 0 1px rgba(8,9,10,0.05)` | `0 12px 32px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06)` | Menus, popovers, tooltips, command palette |
| `--shadow-dialog` | `0 24px 64px -16px rgba(8,9,10,0.26), 0 0 0 1px rgba(8,9,10,0.05)` | `0 24px 64px rgba(0,0,0,0.68), 0 0 0 1px rgba(255,255,255,0.06)` | Dialogs, drawers (desktop side panels may use border-left only) |
| `--shadow-window` | `0 32px 80px -24px rgba(2,10,20,0.55)` | same | Marketing product window on ink |

- **Cards are border-first**, no `shadow-card` omnipresent look. Marketing bento cards are flat with 1 px borders; product windows and floating annotations may carry `--shadow-window`/`--shadow-pop`.
- No dashed focus rings, no glow except a restrained violet halo on the marketing hero pulse artwork.

---

## 5. Components

All components must be implemented once in a shared library (`frontend/src/components/` reorganized into primitives + patterns), use semantic tokens only, support both themes, and pass keyboard/axe checks. Recommended base: native HTML semantics first; no heavy component framework required (existing React + Tailwind + lucide-react).

### 5.1 Component inventory

| Component | Anatomy & variants | States | Key rules / accessibility |
|---|---|---|---|
| **Button** | Variants: `primary` (violet solid), `secondary` (surface + border), `ghost` (transparent), `outline`, `link`; sizes `sm 32 px`, `md 36 px`, `lg 44 px` (marketing/touch); optional leading/trailing lucide icon 16 px; optional `kbd` hint for palette triggers | default, hover, active, focus-visible, disabled, loading (spinner + `aria-busy`) | Real `<button type="button">`; icon-only requires `aria-label` + tooltip; min 40 px on touch; loading preserves width; no gradients on buttons |
| **IconButton** | Square 32/36/40; ghost/secondary | same | aria-label mandatory; tooltip on hover/focus |
| **Input / SearchField** | `<input>` with optional leading icon, clear button, helper/error text, `kbd` slot on right for shortcut hints | default, hover, focus, filled, disabled, invalid (`aria-invalid` + message) | Visible label or `aria-label`; error linked via `aria-describedby`; search uses `type="search"` + `role="searchbox"` where appropriate |
| **Select** | Native `<select>` styled (8 px radius, chevron icon) or custom combobox when search needed | default, focus, open, disabled, invalid | Never render an unlabeled select: `label` text above (11 px uppercase or 12 px) or `aria-label`; `SelectField` must require a label/ariaLabel |
| **Combobox** | Searchable single-select (e.g., explain account, command palette) | closed, open, active option, no results | ARIA combobox pattern, arrow keys/Enter/Esc, `aria-activedescendant` |
| **Tabs** | Tab list + tab + panel; variants: underline (Model Lab, Account 360), pill (segmented, small) | default, hover, selected, focus, disabled | `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, roving tabindex, Left/Right/Home/End; panels `role="tabpanel"`; selected indicated by >1 cue (weight+underline/indicator) |
| **SegmentedControl** | 2-4 equal options (e.g., Plan/Size/Billing, Rising/Falling) | selected, hover, focus | Same keyboard pattern as tabs; can be a radio group (`role="radiogroup"`) |
| **Badge / RiskPill / DeltaChip** | Badge (neutral/violet, 4 px radius or full pill); RiskPill = dot + "High risk" (soft bg, risk text/border); DeltaChip = arrow + value + unit, tone by meaning | static, with tooltip | Never color-only; pill text 12 px/500; icon decorative `aria-hidden` |
| **Card / Panel** | Surface + 1 px border + 12 px radius; optional interactive `ReportCard` variant with header action menu | default, interactive hover (only if clickable) | Whole-card click only when card is a single link/button; avoid nested interactive elements inside clickable card |
| **SectionHeading** | Optional eyebrow (11 px uppercase), H2/H3, subtitle, right-side actions cluster; `as` prop for heading level | - | Do not skip heading levels; keep subtitle 12-13 px readable, max-width 70ch |
| **KpiCard** | Label (11-12 px uppercase), value (28-36 px tabular), unit/suffix, optional delta chip + context line, optional info tooltip, optional sparkline/anchor | loading skeleton, error, interactive (link/button) | Value first; label sentence-case description; clickable KPI uses `<Link>` with focus style; no fake trends |
| **StatTile** | Compact label + value + hint; used inside Account/Cohort sections | loading | 13-14 px label, 18-22 px value |
| **DataTable** | Sticky header (11-12 px uppercase, 600), sortable headers (button + arrow + `aria-sort`), optional checkbox column, row hover/focus, selected tint, sticky first column on mobile, density comfortable (44 px) / compact (36 px), footer count + optional aggregations, pagination | loading skeleton rows, empty state, error, partial loading, selected rows | Real `<table>` with `<caption class="sr-only">`; sortable header buttons; row links use a real link in first cell (not whole-row onclick only); horizontal scroll lives inside table container only (`overflow-x-auto`, `min-w-0`); never `min-w` on page root |
| **Pagination** | Prev/Next + page x of y + rows selector (10/25/50/100) + range text "Showing 1-25 of 12,138" | disabled prev/next, loading | Buttons with aria-labels; selects labeled; resets offset on filter change |
| **FilterBar / FilterChip** | Search + risk tabs/segmented + selects + active filter chips (removable `x`) + Reset; collapses to "Filters (n)" button + sheet <1024 | active, disabled, no results | Chips inside wrapping container; tabs scroll inside their own container; every control has an accessible name |
| **ViewSelector / SavedViewsMenu** | Dropdown listing built-in preset views; optional "Save current view" only when persistence exists | open, selected, dirty (Save / Discard) only with persistence | Menu pattern (arrow keys, Esc); URL navigation on select; no fake sharing UI |
| **Drawer (QuickView / Ask Averta)** | Side panel 420-480 px wide (responsive: full width on mobile); header with title, prev/next, expand link, close; scrollable body; footer optional | open/close, loading, error, empty | `role="dialog"` `aria-modal="true"`, focus trap, Esc close, focus returns to trigger, background scroll lock; account drawer reuses Account 360 content blocks |
| **Modal / Dialog** | Centered 480-720 px (bento detail up to 960 px); overlay scrim; header title + close; footer actions; used for bento details, shortcuts sheet | open, closing, loading | Same focus rules as drawer; `aria-labelledby`; no nested dialogs |
| **Popover / DropdownMenu / ContextMenu** | Trigger + floating panel, 12 px radius, `--shadow-pop`, 4-8 px padding, menu items 32-36 px | open, active, disabled | Menu roles, keyboard navigation, Esc, outside click; position collision handling; portal to body |
| **Tooltip** | Dark/light elevated surface, 12 px text, max-width 260 px, 300 ms open delay, hide on Esc/scroll | visible on hover + focus | Never contains interactive content; trigger gets `aria-describedby`; touch has equivalent inline info |
| **CommandPalette** | Centered 560-640 px modal with search input, grouped results, keyboard badges, footer hints | open, query, no results, loading accounts | Built on combobox/listbox pattern; `Ctrl/Cmd+K` toggle; restores focus; actions disabled if unavailable |
| **RangeField** | Label + formatted value, native range input with styled track/thumb, min/max hints | default, focus, disabled | Label programmatically linked (`htmlFor`); `aria-valuetext` includes unit; step/min/max; keyboard arrow support native; debounce API calls 200-300 ms |
| **InfoNote / Callout** | Tone: neutral, info (violet), warning (amber), risk (rose), success (low); icon + title + body + optional link | static | 12-13 px body; don't use rose for benign info; `role="note"` or plain aside |
| **Toast** | Bottom-right/bottom-center stack; icon + message + optional action + close; auto-dismiss 4-6 s | enter/exit, pause on hover | `aria-live="polite"` (or `assertive` for errors); export/copy confirmations |
| **Skeleton** | Shaped placeholder matching final layout (border radius, height); 1.4 s shimmer; no spinner-only full pages | loading | `aria-busy` on container, sr-only "Loading"; respect reduced motion |
| **EmptyState / ErrorState** | Icon, title, one/two-line message, primary/secondary action; ErrorState includes Retry only for retryable errors | - | Reuse for zero results, 404, invalid ID, API errors; error card title uses human language, never raw JSON errors |
| **Chart primitives** | `ChartCard` (title/subtitle/actions/legend), `AreaChart`, `LineChart`, `BarChart`, `ScatterChart`, `Heatmap`, `ChartTooltip`, `ChartLegend`, `ChartTableToggle` | loading, empty, error, data, hover/active point, table view | Recharts wrapper with shared axis/ticks 12 px, CSS var colors, tooltips; table alternative; chart has accessible title/description; drilldown links are visible buttons/links ("View accounts") not hover-only |
| **CohortHeatmap** | Grid of cells with rate label, suppressed `*`, blank cell; row/column headers; legend scale | hover/focus cell, tooltip | Use real table semantics; cells with detail are buttons or have title/tooltip; keyboard accessible via table navigation or link; don't rely on heat color alone |
| **Tabs/Banner (Model Lab)** | Sticky model banner with model chip, snapshot, synthetic badge, API docs link; subnav tabs | - | Sticky offsets must not trap focus behind; add scroll-margin-top |
| **Sidebar / AppNav** | Brand row, workspace chip, search trigger, primary nav, Views section, bottom status + external links; collapse toggle; icon rail variant; mobile drawer | active, hover, collapsed, mobile open | `<nav aria-label="Primary">`; `aria-current="page"`; rail buttons keep tooltips + labels; drawer focus trap |
| **Topbar** | Breadcrumb/title left; snapshot chip, Ask Averta, preferences right; mobile menu button | scrolled (blur + border), compact | Breadcrumb `<nav aria-label="Breadcrumb">`; sticky topbar z-index below dialogs |
| **Command trigger** | Search-style button in sidebar/topbar showing "Search accounts and pages... Ctrl K" | hover, focus | Button (not fake input) opens palette; `/` focuses quick account search |
| **Marketing Header / Footer / MobileSheet** | Header 64/56 px; logo, nav links, GitHub, CTA; footer 4 columns + notes; mobile sheet with pinned CTA | scrolled, menu open | `aria-expanded`, focus trap, `Esc`, scroll lock; skip-to-content link; single H1 per page |
| **BentoCard / BentoDialog** | Button card with eyebrow/title/copy/visual + expand icon tile; dialog with detail copy, checklist, CTA pair, metric/visual | hover/focus, open, closing | Whole-card `<button aria-haspopup="dialog">`; dialog `aria-modal`, Esc, focus return; no nested links/buttons inside card button |
| **StatSelector (marketing proof)** | Row of 4 metric buttons, active vs inactive; visual/caption below | active, hover, focus | `role="tablist"` or radio group; inactive text still AA contrast (not faint grey); keyboard arrows |
| **ProductWindow** | Real app screenshot/embedded view in framed window (20 px radius, border, window shadow); optional floating annotation callouts on desktop | static | Use real, current screenshots (captured from the redesigned app); annotations become stacked bullets <1024 px; alt text/descriptions |
| **Accordion / Details** | Native `<details>/<summary>` styled for FAQ/limitations if needed | open/closed, focus | Use native disclosure where possible; summary min 44 px touch |
| **Kbd / CodeBlock** | Mono 12 px key caps / terminal-style dark block for architecture section | static | `aria-hidden` on decorative key wrappers with readable label |

### 5.2 Important component behavior details

**DataTable (the workspace's core component)**
- Columns for Accounts: selection checkbox (optional phase), rank (`#`), account (monogram + "Account #ID" link + plan/cycle/size subline), 60-day churn probability (tabular %), risk band pill, priority score (heuristic tooltip) + small bar, MRR (tabular), renewal (date + "in N days" urgency), risk change vs prior snapshot (delta chip), top driver (name + contribution). Column header sort buttons map only to supported API sorts (`priority_desc`, `probability_desc`, `probability_asc`, `mrr_desc`, `renewal_asc`, `risk_rank_asc`); where an ascending/descending variant does not exist, show the available direction honestly or omit the control.
- Row click opens Account 360 via the account link; hover/focus reveals a preview button ("Quick view") that opens the drawer. Do not attach click handlers to `<tr>` only; provide real focus/link semantics.
- Sticky header within the table scroll container; first column sticky at <768 px; row hover `--av-bg-subtle`; selected row `--av-selection`; footer line "Showing 1-25 of 12,138 accounts" + rows selector + prev/next + optional aggregate chips ("Filtered MRR: ...").
- Pagination/search/filter changes reset `offset` to 0 and update the URL.

**Tabs & subnav**
- Model Lab uses real tabs or route/query-driven tab links (`/app/model?tab=...`) built on the Tabs primitive. Selected tab is reflected in URL and `aria-selected`. Keyboard arrows switch tabs. Do not remount-reset Threshold Lab sliders when returning from another tab if the URL carries the parameters (URL is the source of truth).

**Threshold Lab layout**
- Desktop: chart(s) on the left (min 0 / flexible), sticky "Analysis settings" card on the right (320 px) with the three RangeFields, reset link, current threshold summary. Mobile: settings card collapses above charts via disclosure, sliders stay 44 px touch targets. API requests debounce 250 ms; show subtle "Updating..." indicator; URL updates with `replace`.

**Charts**
- Grid lines horizontal only, 1 px, `--av-chart-grid`; axes 12 px `--av-chart-axis`; no vertical grid unless needed for scatter.
- Tooltip: elevated surface, 12 px, label + formatted values + count; always include units.
- Legend: dot + label; clickable series toggle only if implemented and keyboard accessible; otherwise static.
- Legend/order risk series as High, Medium, Low in text while stacking Low -> Medium -> High from baseline.
- Provide `View as table` toggle for every multi-series chart; export/copy actions only where actually implemented (CSV from data; image export optional later).
- Recharts uses CSS variables for colors so dark mode/theme changes apply without re-render; `ResponsiveContainer` must live inside a `min-w-0` parent with explicit height; the parent card needs `min-w-0` to avoid grid blowout at mobile.

**Command palette**
- Trigger from sidebar search button, topbar search icon on mobile, `Ctrl/Cmd+K`.
- Empty state: Navigate group + Views group + Actions group.
- Typing digits/IDs or any text searches Accounts via `/accounts?search=...&limit=5` (debounced 150-200 ms) and lists results with account ID, plan/size, risk pill, probability; Enter opens Account 360; secondary "View all results in Accounts" link.
- Actions: Toggle theme (Light/Dark/System cycle or open Preferences), Open API docs (new tab or same), Copy current URL, Open GitHub. No non-existent create actions.

**Ask Averta rendered components (OpenUI library bridge)**
- Map the 10 allowlisted OpenUI components onto design-system primitives so model answers look first-party: `Heading` -> SectionHeading/text-lg-xl; `TextBlock` -> 14 px body; `Callout` -> InfoNote (tone mapped to allowed values); `KpiRow` -> row of KpiCards (compact); `DataTable` -> compact DataTable; `BarChart`/`TrendChart` -> chart primitives; `RiskAccounts` -> account cards/rows with risk pill + link to `/app/accounts/:id`; `FollowUps` -> secondary pill buttons; `Stack` -> 12-16 px vertical stack.
- The renderer container uses `--av-bg-surface` + border + 12 px radius for answer cards; code/OpenUI Lang is not shown raw in UI (existing "OpenUI Lang" badge may remain as provenance).

**Marketing bento & dialogs**
- Bento grid: white/translucent cards on ink or editorial canvas; each card is a `<button>` with `aria-haspopup="dialog"`; dialog max-width 960 px with title, description, CTA pair ("Open live view", "Read more"), 3-5 checkmarked capability items, real metric chips/screenshot. Focus returns to card on close.
- Annotations on product windows are decorative `aria-hidden` and duplicated in the section bullets for screen readers.

### 5.3 Iconography and brand marks (Recommended)

- **Icons:** lucide-react only, 16/18/20 px, stroke 1.75-2, `currentColor`; nav icons monochrome with violet accent when active (no multi-color noun icon system). No emoji as UI icons.
- **Logo:** existing Averta symbol (stylized "A" with signal-pulse crossbar) + wordmark; light-on-ink and dark-on-light variants; favicon existing; do not redraw another mark. Logo tile uses violet-to-navy gradient/brand accent only in the brand lockup.
- **Signal graphic:** thin pulse line + faint grid dot field; used sparingly in marketing hero/architecture band and as small accent in empty states; not as background noise in dense app tables.

---

## 6. Light and dark themes

### 6.1 Modes (Recommended)

- **Theme modes:** `Light`, `Dark`, `System` (default `System` on first visit; follows `prefers-color-scheme`).
- **Persistence:** extend existing `localStorage["averta-theme"]` values from `light | dark` to `light | dark | system` (preserve backward compatibility with existing stored `light`/`dark`). Inline pre-paint script in `frontend/index.html` resolves `system` via `matchMedia('(prefers-color-scheme: dark)')`, applies `html.dark` and `document.documentElement.style.colorScheme`. Listen for OS changes while mode is `system`.
- **Control:** Preferences popover in the app topbar (Light / Dark / System segmented control + table density). The quick theme toggle may remain as a topbar icon for convenience; its `aria-label` and `aria-pressed` follow the current resolved theme (as today, Observed).
- **Observed state:** light and dark tokens already exist and flip correctly (`html.dark`, `colorScheme`, charts via CSS variables, pre-paint script, persistence verified). The redesign replaces the token values and extends to `System` + preference storage; it does not rebuild theming from scratch.
- **Marketing site:** fixed intentional bands (ink hero/architecture/footer, light editorial sections); no theme toggle in v1. Product visuals shown in marketing use the **dark theme** to match the hero; this should look identical to the app's dark mode tokens.
- **Mode-specific rules:**
  - Risk colors and chart order stay identical in both modes (only values change).
  - Logos/screenshots in marketing use assets captured in the appropriate theme; no CSS filters on screenshots.
  - Elevation in dark relies on surface steps + 1 px borders, not shadows alone.
  - Native controls (`select`, `input[type=range]`, scrollbars) must be styled or `color-scheme` set so they don't render light in dark mode.
  - Charts re-render with CSS var changes automatically (existing approach); verify heatmap and tooltips in both themes.
  - Contrast QA is run in both themes; text/essential icons target WCAG AA (4.5:1 normal, 3:1 large/UI components).

### 6.2 Theme token parity checklist

Every semantic token in §1.2-§1.4 must have both light and dark values. No component may hardcode a hex/rgb value; no inline `style={{ color: '#...' }}` for themeable colors. Exception: third-party brand marks (lucide inherits currentColor; no issue).

---

## 7. Responsive rules

### 7.1 Global rules (Recommended)

1. **No document-level horizontal overflow** at 360, 390, 768, 1024, 1280, 1440 px on any route (the current app overflows at 390 px on Overview, Accounts, Cohorts, Model Lab - Observed). Root causes to eliminate systematically: wide tables without wrappers, grid/flex children without `min-w-0`, fixed-width filter strips, and chart containers inside non-shrinking columns.
2. Horizontal scrolling is allowed only **inside** a designated container (table wrapper, tab strip, chart/table card) with clear affordance (fade edge or visible scrollbar) and `-webkit-overflow-scrolling: touch`.
3. Touch targets: >= 44 px marketing, >= 40 px app primary controls on touch; icon buttons 36-40 px with padding hit area.
4. Sticky elements: topbar 56 px; sticky table headers inside their scroll container; sticky subnav on marketing long pages only when it doesn't cover content on mobile (scroll-margin-top set for anchors).
5. Text never below floors in §2.2: on mobile, tables may drop columns or scroll; they must **not** shrink font below 13 px for data.
6. Mobile-first authoring for new components; test at 360 px first, then scale up.
7. Content reflow: long account IDs, hashes, and titles wrap or truncate with tooltip; no clipped interactive elements.

### 7.2 App responsive behavior

| Area | < 768 px | 768-1023 px | 1024-1279 px | >= 1280 px |
|---|---|---|---|---|
| Navigation | Topbar + menu button opens full-height drawer (nav + views + status); overlay scrim; focus trap | Same drawer | 60 px icon rail; expand toggle to 248 px overlay/persistent; tooltips on rail icons | 248 px sidebar expanded (collapsible to 60 px; state persisted) |
| Topbar | 56 px: menu, truncated page title, Ask Averta icon or overflow menu | 56 px: menu, title, snapshot chip if space, Ask, preferences | 56 px: title, snapshot chip, Ask, preferences | same |
| Page header | Title 22 px + subtitle stacked; actions full-width row/wrap | same | title + actions inline | title + actions inline; description max 72ch |
| KPI strip | 1 col <480; 2 cols 480-767; gap 12; cards compact | 2 cols | 3 cols | 5 cols |
| Overview sections | Single column; charts min-height 240-280; tables converted to internally scrolling containers or card rows | Single column or 2-col for small cards | 12-col grid; trend 8 / scenario 4 stack if too tight -> 12 | 8/4 or 7/5 splits |
| Accounts filters | Search full-width; "Filters (n)" button opens bottom sheet/section with risk tabs, selects, reset; active chips inline wrapping | Same or inline wrap | Inline wrapping filter bar | One or two-row inline filter bar |
| Accounts table | Internal horizontal scroll with sticky Account column; or row-card mode <480; export/copy in overflow menu | Internal scroll | Full table fits typical width; optional internal scroll | Full table with generous columns |
| Account 360 | Single column; KPI tiles 1-2 col; sticky anchor chips scroll inside container; drivers table scrolls or stacks as key/value rows; quick actions in overflow | Single column; 2-col KPIs; driver table scrolls internally | 2-col content (main + side) where space allows; KPI tiles 3+2 | Main 8-col + side 4-col; 5 KPI tiles |
| Model Lab | Subnav tabs horizontally scrollable inside container; settings card collapsible above charts; tables internally scrollable | Stacked; tabs scroll | Stacked or main + narrow settings panel | Main + 320 px settings panel; tables comfortable |
| Cohorts | KPIs 2x2 or 1 col; heatmap scrolls inside container with sticky cohort column; summary table scrolls internally; latest cohort full width | 2-col KPIs; heatmap internal scroll | Grid adapts; no document overflow | Full layout |
| Ask Averta | Single column; composer sticky bottom; suggestion chips wrap inside container; OpenUI tables/charts must be internally responsive (no page overflow) | Single column | Two-column possible (conversation + info) | Conversation + info cards; drawer variant 420-480 px |
| Dialogs / drawers | Full-width bottom/full-screen sheets (drawer), dialogs near-full-width with 12-16 px margin; actions stacked | Responsive widths | Drawer 420-480 px; dialogs 480-720 px | same |

### 7.3 Marketing responsive behavior

| Area | < 640 px | 640-1023 px | 1024-1439 px | >= 1440 px |
|---|---|---|---|---|
| Header | 56 px; logo + 44 px menu button; sheet with 18 px rows + pinned CTA | Same (hamburger <1024) | 64 px; full nav + GitHub + CTA | 64 px; max container 1240 px |
| Hero H1 | clamp min = 32 px, 2-4 lines; no overflow | 40-48 px | 52-58 px | 60 px; max width ~900 px; 2-3 lines |
| Hero CTAs | Stacked full-width 48 px | Inline 44 px | Inline 40-44 px | Inline |
| Hero product window | Full width, scaled; floating annotations hidden -> bullets below | Scaled window; annotations hidden | Window + 2-4 annotations if clearance | Full window + annotations |
| Bento | 1 column; cards full-width; dialog near-full-screen sheet | 2 columns | 3 columns / 6-col bento | Same with wider gaps (16 px) |
| Stats selector | 2x2 grid; captions beneath; visual full width | 4 in row | 4 in row | 4 in row (56 px numbers) |
| Product page subnav | Horizontally scrollable chips (inside container) sticky under header | Same | Inline anchors, sticky | Inline anchors, sticky |
| Footer | 1 column + notes (or accordion groups) | 2 columns | 4 columns | 4 columns + notes |
| Long page height | Target home <= ~7,000 px at 1440 and <= ~10,000 px at 390 (vs Stripe's 15k-20k px) | - | - | - |

---

## 8. Motion and interaction guidelines

### 8.1 Motion tokens (Recommended)

| Token | Value | Use |
|---|---|---|
| `--dur-0` | 0 ms | Theme switch (instant), reduced-motion overrides |
| `--dur-1` | 100 ms | Hover/pressed color, icon nudge, focus ring |
| `--dur-2` | 160 ms | Button/tab/menu-item state changes, tooltip fade |
| `--dur-3` | 200 ms | Popover/menu/dropdown/dialog enter, chart transitions (<=200 ms) |
| `--dur-4` | 280 ms | Drawer/sheet slide, mobile menu |
| `--dur-enter` | 600-800 ms | Marketing hero reveal only (once, on load) |
| `--ease-micro` | `cubic-bezier(0.25, 0.46, 0.45, 0.94)` | Micro-interactions (hover/focus/press) |
| `--ease-out` | `cubic-bezier(0.25, 1, 0.5, 1)` | Entrances, drawers, reveals |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Color/layout state changes, skeleton shimmer timing |

Reference basis: Linear uses 100-160 ms `cubic-bezier(0.25, 0.46, 0.45, 0.94)` for nav/button hovers, a 1 s `cubic-bezier(0.25, 0.1, 0.25, 1)` hero enter with fade+20.8 px rise; Stripe uses 0.24-0.3 s color transitions `cubic-bezier(0.25,1,0.5,1)`; Averta adopts the timing discipline but keeps motion shorter and calmer (no perpetual hero loops beyond a subtle pulse, no product-screen tabs animation marathon).

### 8.2 Interaction guidelines

**Hover / focus / press**
- Hover only on `@media (hover: hover) and (pointer: fine)`; touch devices get `:active` feedback (background/border change) instead of hover-only actions.
- Press: subtle background/scale 0.98 on marketing buttons only (`--dur-1`); app buttons/rows change background/border only.
- Focus: always visible `:focus-visible` 2 px accent outline with 2 px offset; **never** `outline: none` without an equivalent visible replacement. Row/card focus triggers the same preview affordances as hover.
- Links inside text underline by default or on hover with color change; not color-only.

**Loading**
- Route-level lazy chunks show a lightweight shell/skeleton, not a blank white page; TanStack Query keeps previous data where appropriate and shows skeletons matching final layout.
- Skeletons use 1.4 s linear shimmer in the surface/subtle range; respect `prefers-reduced-motion` (static muted blocks).
- Threshold Lab recompute shows a small inline "Updating..." indicator; never blocks the whole page; debounce 250 ms.
- Ask Averta streaming: progressive render with a blinking caret (pulse 1 s) or skeleton card; Stop button remains visible while streaming; `aria-live="polite"` region announces new answer text without reading every token aggressively (announce turn start/completion; full text available in DOM).

**Menus, popovers, dialogs, drawers**
- Menus/popovers: 160-200 ms fade + 2-4 px translateY or scale(0.98->1) from trigger; exit 100-120 ms. Position with collision handling. Esc closes and returns focus to trigger; outside click closes; arrow keys traverse menu items/options; Tab moves predictably.
- Dialog: 200 ms fade/scale(0.97->1) + overlay fade; focus moves to first focusable or dialog title; trap focus; Esc closes; unsupported focus return prevented. On mobile, dialogs become bottom/full-screen sheets with 280 ms slide and drag handle (if drag implemented, keep keyboard alternatives).
- Drawer (quick view / Ask): 280 ms slide from right, scrim fade; width 420-480 px desktop; full-width mobile. Background scroll locked; close button 40 px.

**Route & scroll**
- On navigation, scroll to top unless hash anchor; restore previous scroll when returning to Accounts from Account 360 (list query preserved).
- No animated page transitions in the app; content appears immediately.
- Marketing anchors: smooth scroll only when reduced motion is not preferred; sticky subnav highlights active section via IntersectionObserver; `scroll-margin-top` accounts for 64 px header + 48 px subnav.

**Data updates**
- Filters/sort/search update URL and refetch with TanStack Query; previous data stays visible while fetching (subtle opacity or inline loading indicator; no layout jump).
- Scenario sliders and Threshold Lab sliders update optimistically in the controls and debounce network; show "Updating..." until fresh values arrive.
- Export/copy actions: no fake optimism; show toast on actual completion; disable button while generating if needed.

**Marketing-specific motion**
- Hero: one-time reveal on load (fade + translateY 16-24 px, 600-800 ms, stagger headings/CTA/window by 80 ms); pulse line can have a slow 6-8 s dash/opacity loop, paused under reduced motion and low-power situations; no infinite rotating/pulsing other elements.
- Bento cards: hover elevates border/brightness and moves expand icon subtly (<=160 ms); no 3D tilt/parallax in v1.
- Stats selector: 160 ms crossfade of caption/visual; no auto-rotation.
- Logo strip: **not** an auto-scrolling marquee in v1; a static stack/metrics row is preferred (if a marquee is ever used, it must pause on hover/focus, respect reduced motion, and be aria-hidden duplicated content with accessible list equivalent).
- Carousels: if used, manual only (no autoplay), keyboard buttons with labels; not needed in v1.

### 8.3 Reduced motion (must)

- CSS: `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }` (Linear ships explicit reduced-motion rules; Stripe/REA captures rely on reduced motion).
- JS: check `window.matchMedia('(prefers-reduced-motion: reduce)').matches` before any JS-driven animation (count-up, chart transitions, reveal, scroll-to).
- Never convey information solely through motion (e.g., loading, streaming, toast).

### 8.4 Keyboard & pointer map (Recommended)

| Action | Keyboard | Pointer |
|---|---|---|
| Open command palette | `Ctrl/Cmd + K` | Click search trigger |
| Focus account search | `/` (when not typing) | Click Accounts search |
| Close top overlay | `Esc` | Close button / scrim click (if non-destructive) |
| Tabs change | Arrow Left/Right, Home/End | Click |
| Sort table column | Enter/Space on header button | Click header |
| Preview account | Enter on preview button | Hover/focus preview icon, click |
| Drawer next/prev | `[` / `]` (optional) or buttons | Buttons |
| Submit question | `Enter` (Shift+Enter newline not supported in single-line input) | Send button |
| Stop stream | `Esc`? (only when composer not focused; prefer explicit Stop button) | Stop button |
| Theme toggle | `T` (optional) or Preferences | Preferences toggle/button |

No hidden keyboard-only features; shortcuts are documented in the palette footer and a `?` shortcuts dialog (optional P2).

---

## 9. Content, voice and accessibility rules in components

- **Voice:** plain, specific, calm. Prefer "High-risk MRR exposure" and "Why this account, why now" wording (keep existing product vocabulary where it works); avoid jargon like "leverage", "revolutionize", "AI-powered" as a substitute for specifics.
- **Numbers with context:** always pair a metric with snapshot/unit/time context; deltas include comparison ("vs prior snapshot", "30-day change").
- **Error copy:** say what happened and what to do next; never show raw parser/exception text (fix the `Unexpected token '<'` class of error by mapping non-JSON responses to a friendly message - already prepared in the working tree).
- **Accessibility checklist per component:** semantic HTML, accessible name, visible focus, keyboard operation, 4.5:1 text contrast (3:1 large/UI), color not sole cue, reduced-motion, screen-reader announcements for dynamic content, touch target size, zoom at 200% without loss.
- **Zoom/reflow:** layouts usable at 200% browser zoom on 1280 px desktop (effectively 640 px CSS width) and 320 px CSS width; no clipped controls.

---

## 10. Implementation notes (for Phase 1+; not started)

- `frontend/src/index.css`: define `@theme` tokens as aliases to semantic variables; Light values in `:root`, dark overrides in `html.dark`; keep `@custom-variant dark (&:where(.dark, .dark *))`; add `@media (prefers-reduced-motion: reduce)` rules.
- `frontend/index.html`: pre-paint theme script extended for `system`; sets `color-scheme`, `html.dark`; reads `averta-theme` with try/catch.
- `frontend/src/components/ui/` (new structure, optional): primitives (`Button`, `IconButton`, `Input`, `Select`, `Tabs`, `Badge`, `RiskPill`, `DeltaChip`, `KpiCard`, `Card`, `SectionHeading`, `Skeleton`, `ErrorState`, `EmptyState`, `InfoNote`, `RangeField`, `Kbd`), overlays (`Dialog`, `Drawer`, `Popover`, `Tooltip`, `CommandPalette`), patterns (`DataTable`, `FilterBar`, `PageHeader`, `Topbar`, `Sidebar`, `ChartCard`, `CohortHeatmap`, `ReportCard`), marketing (`MarketingHeader`, `MarketingFooter`, `BentoGrid`, `ProductWindow`, `StatSelector`). Existing `ui.tsx`/`charts.tsx` exports can be re-exported during migration to avoid a big-bang rewrite.
- Tailwind custom utilities for tokens: use `bg-surface`, `text-primary`, `border-default`, etc. (names mapped in `@theme`); never raw hex classes in components.
- Do not introduce a UI kit dependency (no shadcn/Radix required); if a headless primitive library is desired later, evaluate bundle size and accessibility quality first. Plain React + native semantics is sufficient for the defined components.
- Icons: continue with `lucide-react`; no second icon library.
- Fonts: keep `@fontsource-variable/inter` + `@fontsource-variable/jetbrains-mono`; no external font network requests.
- Charts: keep Recharts 3 and CSS-variable colors; extract shared axis/tooltip/legend configs; ensure chart wrapper cards use `min-w-0`.
- Story/verification surface: add a dev-only `/app/_design` route (guarded to non-production builds) or automated visual snapshots rather than adding Storybook; each primitive should render in both themes and at 360/768/1280 widths in Playwright snapshot tests.

---

## 11. Design-system acceptance checklist

- [ ] All semantic tokens exist for light + dark and are used by every component (no hardcoded theme colors in components).
- [ ] Typography floor holds: no essential data/body/label below 13 px; 11-12 px only for meta/captions/axes.
- [ ] Radii/shadows/padding follow the scale; no new 20 px cards; cards are border-first.
- [ ] Buttons, inputs, selects, tabs, menus, dialogs, drawers, palette, tooltip, toast, table, pagination, filters, skeletons, and error/empty states exist and are keyboard accessible.
- [ ] Tabs use real tab semantics; selects/ranges/sliders all have accessible names; focus-visible outlines everywhere.
- [ ] Command palette, quick-view drawer, and preferences popover behave as specified (focus trap, Esc, return focus, URL updates).
- [ ] Light, dark, and system themes verified on all routes; pre-paint script prevents flash; existing stored `light`/`dark` values still work.
- [ ] Zero document-level horizontal overflow at 360/390/768/1024/1280/1440 on every route, in both themes.
- [ ] Motion uses tokens; no infinite app animations; reduced-motion disables transforms/loops and JS animation.
- [ ] Marketing shell, bento dialogs, stat selector, product window, and mobile sheet meet the same accessibility/contrast/responsive rules as the app.
- [ ] OpenUI components render through design-system primitives (`openuiLibrary.tsx`), preserving allowlisted validation and dark-mode tokens.

*Awaiting approval before implementation.*

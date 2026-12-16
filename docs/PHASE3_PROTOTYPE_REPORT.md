# Phase 3 — Synthetic Generation Prototype Report

**Status:** Complete (2026-12-17). The prototype generator, validator, measurement report, PostgreSQL loader, and CLI are implemented. No full-scale 15,000-account dataset was generated — that is Phase 4.

## 1. Configuration used

| File | Purpose |
|---|---|
| `config/generation.yaml` | Full-run configuration (15,000 accounts, 24 months, 2023-01-01..2024-12-31) with calibrated model parameters. |
| `config/generation.prototype.yaml` | Inherits the full config via `base: generation.yaml`; overrides to 500 accounts and 6 months (2023-01-01..2023-06-30) for the fast prototype run and PostgreSQL load. |
| `config/generation.calibration.yaml` | Inherits the full config; overrides to 800 accounts over the full 24-month window for a prevalence/volume calibration check (not loaded into the database). |

Key calibrated parameters (`config/generation.yaml`):

- Baseline Poisson activity rate: **7.0 events/active account-day** at intensity 1.0 and neutral calendar multipliers.
- 60-day churn calibration target: **4.5%**.
- Seven latent behavior profiles (`onboarding`, `highly_engaged`, `stable_moderate`, `low_adoption`, `declining`, `expanding`, `support_friction`), reviewed every **28 days** using the configured Markov transition matrix.
- Daily log-engagement: AR(1) with marginal sigma **0.22**, autocorrelation **0.85**, account-level activity heterogeneity sigma **0.28**.
- Activity calendar multipliers: weekday/weekend and month-of-year multipliers.
- Voluntary churn hazard: logit intercept **-4.0**; coefficients for latent engagement decline (1.0), recent support tickets (0.18), high/urgent tickets (0.35), failed payment attempts in the current period (0.45), new-account tenure (0.20 for tenure < 90 days), annual renewal decision (2.20), plan adjustments (starter +0.28, professional 0, enterprise -0.30), company-size adjustments (startup +0.22, small +0.05, medium -0.10, large -0.35), logistic noise sigma 0.55.
- Cancellation revocation probability: **0.12**; notice windows: up to 20 days before monthly renewal, 20–75 days before annual renewal.
- Payments: invoice due 7 days after issue; base first-attempt failure **4%** with account-level friction (log-normal sigma 0.6) and profile multipliers; retries every 3 days with recovery probabilities `[0.55, 0.45, 0.35, 0.25]`; dunning grace **14 days** (involuntary churn at due date + 14 days if all retries fail).
- Reactivation: **8%** of churned subscriptions restart as a new linked subscription after 14–60 days.
- Plan changes at renewal boundaries: monthly upgrade 1.2% / downgrade 0.6%; annual upgrade 10% / downgrade 5% (adjusted by profile; downgrade blocked if user count exceeds the target plan's limit).

The generator code is in `src/churnguard/generation/generator.py`; validation rules in `src/churnguard/validation/dataset.py`; metrics in `src/churnguard/generation/metrics.py`; loader in `src/churnguard/ingestion/loader.py`; CLI in `src/churnguard/generation/cli.py`.

## 2. Phase 3 prototype results (500 accounts, 6 months, seed 42)

Reproduce with:

```powershell
uv run churnguard-generate --config config/generation.prototype.yaml --no-load --report reports/phase3_prototype_report.json
uv run churnguard-generate --config config/generation.prototype.yaml --report reports/phase3_prototype_report.json
```

Deterministic content hash: `181ea1e6812774f5...` (identical across repeated runs with the same seed and config). Prototype config hash: `18b7a27d3367...`.

### Row counts and timings

| Table | Rows |
|---|---|
| `accounts` | 500 |
| `account_users` | 5,186 |
| `subscriptions` | 500 |
| `subscription_periods` | 1,330 |
| `subscription_events` | 1,391 |
| `activity_events` | **227,124** |
| `support_tickets` | 391 |
| `invoices` | 1,330 |
| `payment_attempts` | 1,399 |

- Generation: ~1.6–2.5 s; validation: ~0.24 s; report/metrics: ~1.2 s.
- PostgreSQL load (Docker PostgreSQL 17, batched `executemany`, 10,000 batch size): **12.35 s** for all rows in one transaction; `core.activity_events` plus indexes measured **30.3 MB**.
- Loader recorded `meta.generation_runs` row `generation_run_id=1` with status `succeeded`, seed, config hash, row counts, and config snapshot. Loading again replaces generated core/analytics rows in one transaction and preserves the reference catalog (`core.plans`, `core.plan_prices`) and provenance metadata.

### Engagement

- Active account-days: **44,923** over 181 days (average 248.2 active accounts out of 500 with staggered acquisition).
- Mean events per active account-day: **5.06** (baseline 7.0 before weekday/month/profile multipliers and Poisson zeros).
- Events per account: **454.3** over the 6-month prototype.

### Lifecycle and billing signals

- 31 churned subscriptions: **24 voluntary** + **7 involuntary**.
- 28 `cancellation_requested` events, **2** `cancellation_revoked` (requests are not churn), 8 upgrades, 2 downgrades.
- 24/346 monthly subscriptions churned; 1/154 annual subscriptions churned (no annual renewal occurs inside a 6-month window; annual churn is measured in the 24-month calibration below).
- 124 failed payment attempts out of 1,399 (8.9%); invoice payment/dunning rules validated.
- Support tickets span priorities/categories; 391 total (about 0.26 per active account-month in the prototype).

### 60-day churn proxy and overlap checks

The rolling 60-day proxy (every day with a complete 60-day future window, each active account counted once) produced **4.29%** estimated 60-day churn over 20,475 observations (878 positives), against the 4.5% target.

Weekly pseudo-snapshot overlap check (17 weekly dates, 3,020 account-snapshots, 130 positives / 2,890 negatives):

| Feature | ROC-AUC | Positive mean | Negative mean | Abs AUC |
|---|---|---|---|---|
| `logins_30d` | 0.3906 | 20.77 | 27.56 | 0.6094 |
| `events_30d` | 0.3781 | 76.71 | 110.40 | 0.6219 |
| `active_days_30d` | 0.3778 | 18.25 | 21.35 | 0.6222 |
| `active_users_30d` | 0.4426 | 7.04 | 8.53 | 0.5574 |
| `support_tickets_30d` | 0.5628 | 0.43 | 0.21 | 0.5628 |
| `failed_payments_90d` | 0.5561 | 0.35 | 0.09 | 0.5561 |
| `tenure_days` | 0.4224 | 33.38 | 40.39 | 0.5776 |

Interpretation: every single observable feature has modest discriminative power (max absolute AUC **0.622** — far below perfect separation), with plausible directions (more engagement → lower risk; more support tickets/failed payments → higher risk). Churn is learnable from combined signals but not a deterministic shortcut.

## 3. Full-window calibration check (800 accounts, 24 months, seed 42)

Reproduce with:

```powershell
uv run churnguard-generate --config config/generation.calibration.yaml --no-load --report reports/calibration_report.json
```

Deterministic content hash: `ebc4e04d6fda2f42...`.

| Metric | Value |
|---|---|
| Accounts / users | 800 / 8,297 |
| Subscriptions (incl. 14 reactivations) | 814 |
| Periods / invoices | 5,943 / 5,943 |
| Subscription events | 6,317 |
| Activity events | 1,445,425 |
| Support tickets | 1,817 |
| Payment attempts (failed 575, succeeded 5,870) | 6,445 |
| Active account-days | 254,533 (average 348.2 active accounts) |
| Events per active account-day | 5.68 |
| Churn episodes (voluntary / involuntary) | 148 / 33 |
| Accounts with >1 churn episode | 0 (reactivations are small and mostly reach the window edge) |
| **Rolling 60-day churn prevalence** | **4.54%** (9,885 positives in 217,817 account-day observations) vs target 4.5% |
| Weekly pseudo-snapshot rows / positives | 30,945 / 1,406 |
| Proxy max / min absolute AUC | 0.6188 / 0.5024 |
| Timings (generate / validate / metrics) | 8.5 s / 1.8 s / 8.2 s |

This confirms the churn simulator produces the intended prevalence when annual renewals are observable.

### Projected full-scale volume (15,000 accounts, 24 months)

Using the 24-month calibration run's per-account-month rates (18.75× account scaling):

| Table | Projected rows |
|---|---|
| `accounts` | 15,000 |
| `account_users` | ~155,600 |
| `subscriptions` | ~15,300 |
| `subscription_periods` | ~111,400 |
| `subscription_events` | ~118,400 |
| `activity_events` | **~27.1M** |
| `support_tickets` | ~34,100 |
| `invoices` | ~111,400 |
| `payment_attempts` | ~120,800 |
| `churn_labels` (future Phase 5 snapshot proxy) | ~150k–180k snapshots/labels (see earlier estimate) |

Active account-days project to **~4.77M** for the full scale. The 6-month prototype's simple linear projection gives a similar event estimate (~27.3M) but overestimates period/invoice counts (~159.6k) because every prototype account is still early in its lifecycle and annual renewals are not represented.

**Performance implication for Phase 4:** generation compute scales to roughly 2.5–3 minutes for 15,000 accounts, but holding ~27M event dataclasses in memory and loading via row-wise `executemany` would be slow (the prototype loaded 227k activity rows in ~12 s). Phase 4 should stream/chunk generation per account or account batch and use PostgreSQL `COPY` (or binary COPY) for `activity_events`, and should not run the expensive proxy-overlap report at full scale.

## 4. Validation coverage

`validate_dataset` runs before every load and independently checks:

- unique IDs; account/user attributes, UTC timestamps, and source provenance;
- contiguous, non-overlapping subscription periods; effective-dated price references; plan-change direction; reactivation parent rules and non-overlap;
- boundary lifecycle events (`subscription_started`, `renewed`, `upgraded`, `downgraded`) matching periods and price references;
- cancellation requests/revocations inside active periods with correct effective dates;
- churn episodes (final period end <= observation end) matching exactly one `churned` event; voluntary churn requires an un-revoked request; involuntary churn requires reason `payment_failure` and an unpaid final invoice with churn date equal to the dunning deadline;
- one invoice per period, due dates, catalog amounts, payment-attempt outcome rules, one success per invoice, and no attempts after success;
- activity only on dates when the account is active, by users belonging to the account and not yet deactivated;
- support-ticket timestamps/ordering and active-day creation; no timestamps beyond the observation window.

The unit suite includes 15 corruption tests that mutate a valid dataset and assert the corresponding rule fails.

## 5. Assumptions and limitations

- Accounts are fully observed from a staggered acquisition date inside the observation window; no pre-window legacy accounts (decision D6).
- Plan changes and proration occur at billing-period boundaries only; billing cycle never changes during a subscription; a reactivation reuses the last plan and cycle.
- Single currency USD; one invoice per period; full-amount payment attempts; no partial payments, refunds, or credits.
- Activity events use synthetic UTC timestamps within each day; `metadata` is not populated for activity events (kept nullable for future extensions).
- `analytics.churn_episodes`, `account_usage_daily`, `account_monthly_snapshots`, and `churn_labels` are not populated by this phase's loader; they are built in Phase 5.
- The loader records `meta.generation_runs` but not `meta.dataset_versions` yet (Phase 5 will create dataset versions tied to snapshot/label builds).
- Public reference datasets are not used; the dataset is 100% synthetic (decision D10).
- The proxy snapshot metrics are generator-quality diagnostics, not the final Phase 5 feature set or model evaluation.

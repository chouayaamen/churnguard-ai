# Data Generation and Preparation Pipeline

## 1. Target scale

- 15,000 synthetic business accounts.
- 24 months of history.
- Daily event records.
- Monthly account snapshots.
- 60-day forward churn labels.

The exact number of daily event rows is not fixed yet. Estimate it from event-rate assumptions before generating the full dataset. Use a small development sample first.

## 2. Pipeline stages

### Stage 0 — Configuration
Approved defaults are stored in `config/generation.yaml` and validated by the Phase 1 config models:
- generation seed, observation window (`2023-01-01` to `2024-12-31`), UTC timezone;
- 15,000 accounts acquired (staggered) across the 24-month window, fully observed from creation (decision D6);
- approved company-size mix, plans (Starter, Professional, Enterprise), billing cycles (monthly, annual);
- approved label interval `(snapshot_date, snapshot_date + 60 days]` and right-censoring policy (decision D5).

Calibrated in the Phase 3 prototype and now stored in `config/generation.yaml`:
- baseline event rate and per-profile event-type mix (8 activity types);
- seven behavior profiles, transition matrix, AR(1) engagement noise/trends, weekday/month seasonality;
- support-ticket rates/categories/priorities and resolution timing;
- churn hazard intercept/coefficients, notice windows, cancellation revocation probability;
- payment failure/retry/dunning parameters, reactivation probability/gap, plan-change probabilities.

`config/generation.prototype.yaml` (500 accounts, 6 months) and `config/generation.calibration.yaml` (800 accounts, 24 months) inherit the same config via `base: generation.yaml`. See `docs/PHASE3_PROTOTYPE_REPORT.md` for measured values. Store configuration in version-controlled YAML, excluding secrets.

### Stage 1 — Generate account master data
Use Faker for plausible fictional company attributes and NumPy for controlled categorical/numerical distributions. Use stable synthetic IDs.

### Stage 2 — Generate subscription lifecycle
Generate subscription start dates, plan assignment, billing cycle, MRR, renewals, upgrades, downgrades, cancellation requests, effective churn, and reactivation events.

Preserve event history. Do not overwrite past plan states.

### Stage 3 — Generate account behavior and daily activity
Generate product events over time. Candidate events:
- login;
- dashboard viewed/created;
- report generated/exported;
- data source connected;
- KPI viewed;
- collaboration action.

Event intensity may vary with latent account behavior, account age, plan, seasonality, and product adoption. Do not make churn a deterministic function of a single feature.

### Stage 4 — Generate support and billing records
Generate support tickets with categories, priorities, open/resolution times. Generate invoices and payment outcomes consistent with subscription billing cycles and MRR.

### Stage 5 — Validate raw synthetic data
Validate:
- primary-key uniqueness;
- foreign-key integrity;
- allowed categories;
- date ordering;
- no impossible negative counts or monetary values;
- invoices consistent with subscription periods;
- no events after effective churn unless reactivation or explicitly allowed lifecycle behavior;
- plausible distributions and row counts.

### Stage 6 — Load PostgreSQL
Use transactions and batch inserts. Support repeatable rebuilds. Record generation metadata and row counts. Avoid loading huge data in one unbounded transaction if that harms reliability.

### Stage 7 — Build daily aggregates
Derive `analytics.account_usage_daily` from `core.activity_events` (decision D9): one row per `(account_id, usage_date)` with fixed count columns per event type plus `active_users`. It is a rebuildable aggregate, not an independent source of truth.

### Stage 8 — Build monthly snapshots
Approved reference date: **calendar month-end (UTC)** (decision D4). Create a snapshot only for accounts active on the snapshot date (`period.start_date <= t < period.end_date`).

For snapshot date `t`, calculate features only from UTC business dates in the half-open window `(t − N days, t]` (decision D4). Approved windows:
- last 30 days;
- last 60 days;
- last 90 days;
- lifetime / tenure features (cumulative as of `t`).

Events on date `t` are included; events on `t + 1` and later are excluded. Use explicit interval boundary definitions and test them.

### Stage 9 — Build 60-day labels
Approved label policy (decision D5), generated independently from features and lifecycle facts only. For each snapshot of an account active at `t`:
- **positive** if an observed effective churn date `E` satisfies `t < E <= t + 60 days` (target date = earliest such `E`);
- **negative** if no effective churn occurs in the window and `t + 60 days <= observation_end_date`;
- **censored** otherwise (`churn_within_horizon = NULL`), never treated as negative.

Cancellation request and effective churn are never confused; a reactivation inside the window does not change a positive label.

### Stage 10 — Feature engineering
Possible features:
- logins_30d, logins_60d, logins_90d;
- active_days_30d / 60d / 90d;
- active_users_30d;
- feature adoption count and change;
- dashboard/report activity;
- support ticket count and severity;
- unresolved ticket count;
- failed payment count and rate;
- MRR and MRR change;
- plan and billing cycle;
- tenure;
- days to renewal;
- inactivity days;
- trends and rolling changes.

Only use information known by snapshot time. Avoid using future cancellation flags, post-snapshot invoice status, future activity, or labels as features.

### Stage 11 — Temporal split
Use chronological partitions, not random row-level splitting. Approved rule: the next split begins at the first month-end strictly greater than the previous split's last snapshot date + 60 days (an embargo of at least the 60-day prediction horizon, preventing overlapping label windows across splits). Exact train/validation/test dates are fixed in Phase 6 after EDA; the test period is evaluated once.

### Stage 12 — Dataset export
Export reproducible train/validation/test datasets with:
- dataset version;
- feature schema;
- label definition;
- snapshot date range;
- generation seed and config hash;
- row counts and class balance;
- censoring/exclusion counts.

## 3. Synthetic data realism

Avoid a toy dataset where churn is directly encoded by a rule such as `logins_30d < 5 => churn`. Instead:
- use latent behavioral states and noisy observations;
- allow multiple combinations of signals;
- include some churn among apparently healthy accounts;
- include some non-churn among accounts showing warning signs;
- model plan, tenure, renewal timing, payment friction, support experience, and adoption as interacting factors;
- include seasonal and random variation;
- ensure the churn signal is learnable but not perfectly separable.

Approved approach (decision D12): dynamic latent behavior profiles with gradual transitions over time. Candidate profiles (parameters calibrated in Phase 3):
- highly engaged;
- stable/moderate;
- low adoption;
- declining engagement;
- new/onboarding;
- expansion/growing;
- support-friction affected.

Accounts transition between latent profiles over time; churn is probabilistic and driven by multiple interacting signals, with a target overall 60-day churn prevalence of roughly 3–6% (calibrated in Phase 3). Latent profiles and propensities are never written to `core` or `analytics` feature tables.

## 4. Performance and volume

Before full generation:
1. Generate 100–500 accounts for a short period.
2. Measure events per account per day and resulting row count.
3. Estimate full 15,000-account volume.
4. Choose batch sizes and indexes.
5. Generate full dataset only after validating logic and resource needs.

## 5. Reproducibility

Every generation run should record:
- seed;
- configuration;
- generator version / Git commit if available;
- start/end timestamps;
- number of rows per table;
- validation results;
- output dataset identifier.

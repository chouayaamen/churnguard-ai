# Data Card — ChurnGuard AI Synthetic InsightFlow Dataset

## Dataset identity

| Field | Value |
|---|---|
| Dataset | InsightFlow synthetic longitudinal B2B SaaS dataset |
| Version label | `insightflow_20230101_20241231_seed42_d926f72a` (id=1) |
| Observation window | 2023-01-01 to 2024-12-31 (24 calendar months, 731 days) |
| Accounts | 15,000 acquired across the window (staggered, lightly seasonal) |
| Seed / config hash | `42` / `d926f72a8e33...` |
| Streaming content hash | `88f441d74b8d7e85...` (chunk-size independent) |
| Feature dataset fingerprint | `c9cd6ff7db2db7c781220a224c2b381ee18cd560a8c38fb3543893aae17f1884` |
| Provenance | 100% synthetic via `churnguard.generation.generator` (v0.1.0); no public or real customer rows |
| License / use | Portfolio demonstration data; fictional company and customers; not real business records |

## How it was generated

- Business population: 3 plans (Starter $49/$490, Professional $199/$1,990, Enterprise $799/$7,990 — monthly/annual USD), 4 company sizes, 9 industries, 9 countries, 1–55 users per account depending on size/plan.
- Lifecycle: subscriptions with contiguous monthly/annual periods; upgrades/downgrades at renewal boundaries; cancellation requests (may be revoked); effective churn at final period end with no renewal; dunning-exhaustion involuntary churn; reactivation as a new linked subscription.
- Behavior: seven latent profiles (onboarding, highly_engaged, stable_moderate, low_adoption, declining, expanding, support_friction), reviewed every 28 days with a Markov transition matrix; AR(1) log-engagement noise; account-level heterogeneity; weekday/month seasonality.
- Churn hazard: probabilistic voluntary logit model with engagement decline, recent support tickets, high-priority tickets, failed payments, tenure, annual renewal, plan, company size, and logistic noise. Latent generator state is never stored in the database or feature tables.
- Payments: invoice due 7 days after issue; 4% base failure with account friction + profile multipliers; retries every 3 days (recovery `[0.55,0.45,0.35,0.25]`); dunning grace 14 days.
- Support: per-profile ticket rates, categories/priorities, first-response and resolution times capped at the observation window.
- Reproducibility: `config/generation.yaml`, seed 42, chunked 30 × 500 accounts; same config/seed reproduces the same rows and streaming hash.

## Structure and volumes

### Core operational tables (`core` schema, PostgreSQL)

| Table | Rows |
|---|---|
| `accounts` | 15,000 |
| `account_users` | 163,105 |
| `subscriptions` | 15,209 |
| `subscription_periods` | 105,994 |
| `subscription_events` | 112,233 |
| `activity_events` | 27,916,080 |
| `support_tickets` | 35,365 |
| `invoices` | 105,994 |
| `payment_attempts` | 116,126 |

### Derived analytics tables (`analytics` schema)

| Table | Rows / summary |
|---|---|
| `account_usage_daily` | 4,493,137 account-day rows |
| `churn_episodes` | 3,071 (2,383 voluntary, 688 involuntary) |
| `account_monthly_snapshots` | 163,333 month-end snapshots for active accounts |
| `churn_labels` | 5,615 positive, 133,991 negative, 23,727 censored |

### Modeling splits (Parquet export)

| Split | Snapshot dates | Rows | Positives | Churn rate |
|---|---|---|---|---|
| train | 2023-02-28 .. 2023-08-31 | 20,986 | 851 | 4.06% |
| validation | 2023-10-31 .. 2024-02-29 | 33,807 | 1,296 | 3.83% |
| test | 2024-04-30 .. 2024-10-31 | 70,506 | 2,710 | 3.84% |

Excluded from modeling: 2023-01-31 warm-up, 2023-09-30 and 2024-03-31 embargo gaps, all 23,727 censored rows (including final Nov/Dec 2024 snapshots). Embargo gaps are 61 days (>60-day horizon).

## Label definition

For account active on month-end `t`: positive if an observed effective churn date lies in `(t, t + 60 days]`; negative if no churn in the window and `t + 60 <= 2024-12-31`; otherwise censored (unknown, never treated as zero). Reactivation inside the window does not change a positive label.

## Quality, distributions, and leakage controls

- All 30 generation chunks passed the 15-rule validator (unique IDs, referential integrity, contiguous periods, effective-dated prices, lifecycle event consistency, churn episode rules, invoice/payment rules, activity/ticket temporal rules).
- Rolling 60-day churn prevalence: 4.02% among observed labeled snapshots (Phase 5); 4.54% in the 24-month calibration check.
- Churn rate by plan: Starter 5.65%, Professional 3.71%, Enterprise 2.41%; by size: Startup 5.87% → Large enterprise 1.48%; billing: monthly 5.96% vs annual 1.08%.
- No activity events outside active subscription periods; no events after churn unless after a recorded reactivation; events/tickets/payment attempts never exceed the observation window.
- Snapshot features use only data with UTC business date `<= snapshot_date`; labels use only lifecycle dates and observation end.
- No real PII; company names/domains are Faker-generated synthetic. `account_users` stores only synthetic roles and timestamps (no names/emails).

## Known limitations and biases

- Synthetic churn occurs only at renewal boundaries, making `days_to_renewal` a disproportionately strong signal.
- Plan changes occur only at billing-period boundaries; no mid-cycle proration, refunds, partial payments, trials, tax, or multi-currency.
- Annual subscriptions have fewer renewal opportunities inside a 60-day window, yielding much lower 60-day churn than monthly subscriptions.
- Industry/country distributions are simplified and stationary; no macroeconomic shocks.
- Public datasets were not merged (decision D10); all distributions are assumptions of the generator, not empirical estimates.
- Censored rows are intentionally excluded from modeling and are not evidence of retention.

## Maintenance / rebuild

```powershell
uv run churnguard-generate --config config/generation.yaml --chunk-size 500 --report reports/phase4_full_report.json
uv run churnguard-build-analytics --json
uv run churnguard-export-dataset --json
```

Generated data and reports are git-ignored and can be rebuilt deterministically from the seed and config.

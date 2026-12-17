# Phase 6 — EDA, Feature Export, and Chronological Dataset Report

**Status:** Complete (2026-12-17). Versioned Parquet modeling datasets, manifest, and EDA summary exported from the full analytics layer.

## Dataset export

Command: `uv run churnguard-export-dataset --json` (2.96 s).

- Dataset version: `insightflow_20230101_20241231_seed42_d926f72a` (id=1)
- Feature schema: v2; label horizon: 60 days
- Dataset fingerprint: `c9cd6ff7db2db7c781220a224c2b381ee18cd560a8c38fb3543893aae17f1884`
- Files (under git-ignored `data/processed/`): `dataset_all.parquet` (163,333 rows, 4.9 MB), `train.parquet` (20,986 rows), `validation.parquet` (33,807 rows), `test.parquet` (70,506 rows), `manifest.json`, `eda_summary.json`.

| Split | Snapshot dates | Rows | Positives | Negatives | Churn rate |
|---|---|---|---|---|---|
| train | 2023-02-28 .. 2023-08-31 | 20,986 | 851 | 20,135 | 4.06% |
| validation | 2023-10-31 .. 2024-02-29 | 33,807 | 1,296 | 32,511 | 3.83% |
| test | 2024-04-30 .. 2024-10-31 | 70,506 | 2,710 | 67,796 | 3.84% |
| **Total modeled** | | **125,299** | **4,857** | **120,442** | **3.88%** |

### Chronological split policy (with 60-day embargo)

- Warm-up `2023-01-31` excluded (only 30 days of history).
- Train: `2023-02-28 .. 2023-08-31`.
- Embargo gap: `2023-09-30` excluded (validation starts 61 days after the last train snapshot).
- Validation: `2023-10-31 .. 2024-02-29`.
- Embargo gap: `2024-03-31` excluded (test starts 61 days after the last validation snapshot).
- Test: `2024-04-30 .. 2024-10-31` (evaluated once in Phase 7).
- Censored final snapshots `2024-11-30` (11,589 censored; 203 observed positives kept in `dataset_all` but not in modeling splits) and `2024-12-31` (12,138 censored) excluded from modeling.
- Total censored rows in `dataset_all`: 23,727. Rows not in train/validation/test: 38,034 (includes warm-up, embargo months, censored months, and censored rows in November 2024).

Manifest stores seed/config hash, generation metadata, feature schema, split policy, row counts, class balance, file SHA-256 hashes, fingerprint, and explicit non-feature columns. Unit tests verify the embargo rule (gap strictly > 60 days), boundaries, and that model features never include IDs, snapshot date, or labels.

## Feature set used for modeling

- 20 numeric features: `tenure_days`, `days_to_renewal`, `mrr`, `mrr_change_30d`, `active_users_30d`, `logins_30d/60d/90d`, `active_days_30d/60d/90d`, `events_30d`, `feature_adoption_count`, `support_tickets_30d`, `high_priority_tickets_30d`, `unresolved_tickets_at_snapshot`, `avg_resolution_hours_90d`, `failed_payments_90d`, `days_since_last_successful_payment`, `plan_changes_90d`.
- 4 categorical features: `plan_code`, `billing_cycle`, `company_size`, `industry`.
- Excluded from features: `snapshot_id`, `account_id`, `subscription_id`, `plan_id`, `snapshot_date` (used only for splitting/stability analysis), `country_code`, label columns, `computed_at`, and schema-version columns.
- Missing values (observed labeled rows): `avg_resolution_hours_90d` 83,178; `mrr_change_30d` 13,973; `days_since_last_successful_payment` 1,794. Preprocessing uses median imputation with missing-indicator columns for numeric features and most-frequent imputation + one-hot encoding for categorical features.

## EDA highlights (observed labeled snapshots: 139,606; churn rate 4.02%)

### Churn rate by segment

| Plan | Rows | Churn rate |
|---|---|---|
| Enterprise | 35,262 | 2.41% |
| Professional | 58,303 | 3.71% |
| Starter | 46,041 | 5.65% |

| Company size | Rows | Churn rate |
|---|---|---|
| Large enterprise | 15,029 | 1.48% |
| Medium business | 30,337 | 2.55% |
| Small business | 49,344 | 4.02% |
| Startup | 44,896 | 5.87% |

| Billing cycle | Rows | Churn rate |
|---|---|---|
| Annual | 55,468 | 1.08% |
| Monthly | 84,138 | 5.96% |

Industry churn rates are stable across sectors (3.3%–4.5%): manufacturing 4.53%, retail 4.08%, professional services 4.05%, education 4.04%, financial services 4.01%, logistics 3.98%, technology 3.98%, healthcare 3.95%, media 3.30%. Company size/plan/billing-cycle are stronger differentiators than industry.

### Selected feature means: churned vs retained snapshots

| Feature | Churned mean | Retained mean | Direction |
|---|---|---|---|
| `logins_30d` | 33.47 | 38.47 | Lower engagement → higher risk |
| `active_days_30d` | 25.49 | 26.75 | Slightly lower activity among churners |
| `support_tickets_30d` | 0.27 | 0.21 | More tickets → higher risk |
| `failed_payments_90d` | 0.37 | 0.13 | Failed payments strongly elevate risk |
| `mrr` | 215.18 | 279.95 | Lower-value plans churn more |
| `tenure_days` | 204.7 | 214.5 | Newer accounts slightly higher risk |
| `days_to_renewal` | 16.18 | 98.05 | Renewal proximity is a dominant signal (annual/monthly boundary timing) |

The strong `days_to_renewal` signal reflects the simulated renewal-boundary hazard (churn only happens at period ends, with annual accounts deciding once a year); it is a genuine process feature available at snapshot time, not leakage.

## Leakage and independence checks

- Labels are computed only from `churn_episodes` (final periods + churned events) and `observation_end_date`; the SQL label builder never references snapshot features.
- Snapshots are computed only from core events/tickets/payments with UTC business date `<= snapshot_date` and the defined windows; generator latent states are not stored.
- Chronological splits never randomly split rows; embargo gaps are at least 61 days; censored labels are excluded from all modeling splits.
- Feature-to-label relationships show overlap: a Phase 3 proxy-snapshot check on generated data found max single-feature absolute AUC ≈ 0.62, far below deterministic separation.

## Reproduction

```powershell
uv run churnguard-build-analytics --json
uv run churnguard-export-dataset --json
```

Artifacts under `data/processed/` are git-ignored; this report captures the versioned results.

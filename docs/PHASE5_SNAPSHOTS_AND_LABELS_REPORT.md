# Phase 5 — Snapshots and Labels Report

**Status:** Complete (2026-12-17). Derived analytics tables rebuilt from the full Phase 4 dataset in the Docker PostgreSQL 17 development database.

## How it was built

- Migration `0002_feature_set_v2` adds the Phase 6 snapshot feature columns (`logins_60d/90d`, `active_days_60d/90d`, `events_30d`, `high_priority_tickets_30d`, `unresolved_tickets_at_snapshot`, `avg_resolution_hours_90d`, `mrr_change_30d`, `plan_changes_90d`, `days_since_last_successful_payment`) with non-negative checks where applicable.
- Command: `uv run churnguard-build-analytics --json` (one database transaction):
  1. Rebuild `analytics.account_usage_daily` from `core.activity_events` (UTC business date × account).
  2. Rebuild `analytics.churn_episodes` from final subscription periods + `churned` events; cancellation request timestamp is the latest non-revoked request before the churn date.
  3. Create month-end snapshots for accounts active on each month-end (`period.start_date <= t < period.end_date`).
  4. Compute every feature using data available on or before `t` with half-open windows `(t - N days, t]` (or cumulative as of `t`).
  5. Build `analytics.churn_labels` independently from churn episodes + `observation_end_date`.
  6. Stamp `meta.dataset_versions.feature_schema_version = 'v2'` and update the dataset manifest.

## Results

| Output | Count |
|---|---|
| `analytics.account_usage_daily` rows | 4,493,137 |
| `analytics.churn_episodes` rows | 3,071 |
| `analytics.account_monthly_snapshots` rows | **163,333** |
| `analytics.churn_labels` rows | 163,333 |
| — positive | **5,615** (3.44% of all snapshots) |
| — negative | **133,991** |
| — censored | **23,727** (14.53% of all snapshots) |
| Labeled rows (positive + negative) | 139,606 |
| Positive rate among labeled snapshots | **4.02%** |
| Build duration | 157.4 s |

### Monthly snapshot and label counts (selected months)

| Snapshot date | Active accounts | Positive | Negative | Censored |
|---|---|---|---|---|
| 2023-01-31 | 660 | 44 | 616 | 0 |
| 2023-02-28 | 1,203 | 64 | 1,139 | 0 |
| 2023-08-31 | 4,561 | 170 | 4,391 | 0 |
| 2024-02-29 | 7,745 | 306 | 7,439 | 0 |
| 2024-10-31 | 11,366 | 410 | 10,956 | 0 |
| 2024-11-30 | 11,792 | 203 | 0 | 11,589 |
| 2024-12-31 | 12,138 | 0 | 0 | 12,138 |

The two final snapshots demonstrate correct right censoring: November 2024 has a partial observed window (churn observed before 2024-12-31 counts positive; the rest of the incomplete window is censored, never negative); December 2024 has no observed future and is entirely censored.

### Feature schema v2 summary

- Identity/context: `dataset_version_id`, `account_id`, `snapshot_date`, `subscription_id`, `plan_id`, `billing_cycle`, `mrr`, `tenure_days`, `days_to_renewal`.
- Engagement: `active_users_30d` (distinct active users), `logins_30d/60d/90d`, `active_days_30d/60d/90d`, `events_30d`, `feature_adoption_count` (distinct event types in 90 days), `last_activity_date`.
- Support: `support_tickets_30d`, `high_priority_tickets_30d`, `unresolved_tickets_at_snapshot`, `avg_resolution_hours_90d`.
- Billing: `mrr`, `mrr_change_30d` (vs previous monthly snapshot within 35 days), `failed_payments_90d`, `days_since_last_successful_payment`.
- Subscription: `plan_changes_90d`.
- Labels: `horizon_days = 60`, `label_status` ∈ {positive, negative, censored}, `churn_within_horizon` (NULL only when censored), `target_churn_date` (earliest effective churn in the window).

## Validation and leakage protection

Integration tests (temporary PostgreSQL database loaded with generated data) verify:

- Every DB label matches an independent Python implementation of the D5 policy for every snapshot, including censoring, earliest target date, and the NULL/boolean consistency rules.
- Every DB snapshot matches the expected active-account month-end set (no snapshot for inactive/churned accounts).
- Every snapshot feature matches an independent as-of computation from the generated rows, including 30/60/90-day windows, active users, feature adoption, support ticket metrics, failed payments, last successful payment, plan changes, MRR, tenure, days to renewal, and MRR change. Events on `t+1` cannot influence snapshot `t`.
- Rebuilding is idempotent (same counts after repeated runs; analytics rows for the dataset version are replaced).
- Unsupported horizons/feature schema versions and missing dataset versions are rejected with clear errors.
- CLI prints the JSON summary and succeeds.

## Notes and limitations

- `analytics.churn_episodes` and `account_usage_daily` are global derived tables for the currently loaded core dataset; replacing core data resets them on the next analytics build.
- `active_users_30d` is counted from the activity event index via a bounded timestamp range per snapshot; full build took ~2.6 minutes on 27.9M events.
- `avg_resolution_hours_90d` uses only tickets resolved on or before the snapshot date (future resolutions are excluded to prevent leakage).
- `mrr_change_30d` is NULL for first snapshots and after reactivation gaps longer than 35 days; the model pipeline imputes missing values and adds missing-indicator columns.
- Snapshot features are deterministic derived data only; no generator latent state (profile, propensity) is stored in analytics.

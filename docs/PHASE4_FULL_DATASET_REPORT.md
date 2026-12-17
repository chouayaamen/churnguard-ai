# Phase 4 — Full Synthetic Dataset Report

**Status:** Complete (2026-12-17). Full 15,000-account, 24-month dataset generated, validated in chunks, and loaded into the Docker PostgreSQL 17 development database.

## 1. How it was produced

| Parameter | Value |
|---|---|
| Config | `config/generation.yaml` (seed `42`, 15,000 accounts, 2023-01-01..2024-12-31) |
| Mode | Chunked full pipeline: 30 chunks × 500 accounts (memory-bounded) |
| Command | `uv run churnguard-generate --config config/generation.yaml --chunk-size 500 --report reports/phase4_full_report.json` |
| Dataset version label | `insightflow_20230101_20241231_seed42_d926f72a` (id=1) |
| Generation run | `generation_run_id=2`, config hash `d926f72a8e33...`, streaming content hash `88f441d74b8d7e85...` |
| Target database | Docker PostgreSQL 17.12 (`churnguard` development DB on port 5433) |
| Alembic schema | upgraded to `0002_feature_set_v2` after the load (v2 snapshot feature columns added) |

Each chunk was generated with continuing deterministic IDs, validated with the full 15+ rule validator, and loaded in its own transaction. The first chunk replaced the previous prototype data; chunks 2–30 appended. After all chunks succeeded, one `meta.generation_runs` row and one `meta.dataset_versions` row (with manifest, seed, hashes, row counts, chunk size) were recorded. The streaming content hash is computed from per-table digests in account order and is independent of chunk size (verified by unit test: 37-account dataset generated in chunks of 13 and 9 matches one-shot generation row-for-row).

## 2. Row counts and storage

| Table | Rows | On-disk size (table + indexes) |
|---|---|---|
| `core.accounts` | 15,000 | 1.8 MB |
| `core.account_users` | 163,105 | 18.0 MB |
| `core.subscriptions` | 15,209 | 1.6 MB |
| `core.subscription_periods` | 105,994 | 21.3 MB |
| `core.subscription_events` | 112,233 | 14.5 MB |
| `core.activity_events` | **27,916,080** | **3,549.1 MB** |
| `core.support_tickets` | 35,365 | 5.5 MB |
| `core.invoices` | 105,994 | 12.4 MB |
| `core.payment_attempts` | 116,126 | 16.1 MB |
| **Total core data** | | **~3,640 MB (3.64 GB)** |

## 3. Lifecycle and engagement measurements

### Lifecycle

| Metric | Value |
|---|---|
| Accounts / users | 15,000 / 163,105 |
| Subscriptions (incl. reactivations) | 15,209 |
| Reactivated subscriptions | 209 |
| Accounts with >1 churn episode | 47 |
| Churned subscriptions (observed) | **3,071** |
| — Voluntary | 2,383 |
| — Involuntary (dunning exhausted) | 688 |
| Cancellation requests : churn episodes | 0.9267 |
| Monthly subscriptions / churned | 9,841 / 2,742 |
| Annual subscriptions / churned | 5,368 / 329 |
| Payment attempts failed / total | 11,659 / 116,126 = **10.04%** |
| Support tickets | 35,365 |

### Engagement

| Metric | Value |
|---|---|
| Observation window | 731 days (2023-01-01..2024-12-31) |
| Active account-days | **4,807,412** |
| Average active accounts | 6,576.5 |
| Events per active account-day | **5.8069** |
| Events per account (24 months) | 1,861.07 |
| Events per account-month | 77.54 |

Prototype projection accuracy (from Phase 3):

| Metric | Projected from 800-account calibration | Actual full run | Difference |
|---|---|---|---|
| Activity events | 27.10M | 27.92M | +3.0% |
| Active account-days | 4.77M | 4.81M | +0.8% |
| Events per active account-day | 5.68 | 5.81 | +2.3% |

## 4. Runtime timings

| Stage | Time | Notes |
|---|---|---|
| Generation (30 chunks) | 165.9 s | ~5.5 s per 500-account chunk |
| Validation (30 chunks) | 34.0 s | ~1.1 s per chunk; all rules passed |
| PostgreSQL load (30 chunks) | **903.7 s** (~15.1 min) | ~30 s per chunk |
| **Total** | **1,103.6 s (~18.4 min)** | Single-threaded on the local laptop |

Load notes:

- `core.activity_events` was loaded with psycopg's `COPY` protocol (`write_row` streaming) inside the per-chunk transaction; the other eight tables used batched `executemany`.
- 27.9M activity rows took most of the load time. This is acceptable for a one-off local rebuild but is the main optimization target if rebuild speed matters later: binary/COPY-from-file streaming, fewer per-chunk table-size lookups, or loading indexes after bulk load.
- Each chunk load is independently atomic; if a later chunk failed, earlier chunks would remain loaded and rerunning the command resets the first chunk (TRUNCATE generated core/analytics tables) and rebuilds cleanly.

## 5. Validation and reproducibility

- Every chunk passed the same validation rule set used in Phase 3 (contiguous periods, effective-dated prices, lifecycle boundary events, voluntary/involuntary churn rules, invoice/payment consistency, active-day activity, ticket timestamps, etc.).
- The loader resolved every `PriceRef` against seeded `core.plan_prices`; `meta.generation_runs` and `meta.dataset_versions` capture seed, config hash, streaming content hash, row counts, and observation window.
- Reproducibility: rerunning the same config/seed/chunking produces the same streaming content hash and row counts (unit + integration tests verify chunk-size independence and deterministic hashing).
- No generated rows or reports are committed to Git (`data/` and `reports/` are git-ignored; only code, configs, and docs are tracked).

## 6. Notes for the next phases

- `analytics` tables are intentionally empty after the Phase 4 load; they are rebuilt from `core` in Phase 5.
- `meta.dataset_versions.feature_schema_version` is populated by the Phase 5 analytics builder (v2) and the manifest is updated accordingly.
- The full dataset contains 15,000 accounts across 24 month-end dates; Phase 5 builds daily usage, churn episodes, ~months snapshots for active accounts, and 60-day labels from this core data.

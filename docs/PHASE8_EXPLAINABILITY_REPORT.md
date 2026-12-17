# Phase 8 - Explainability and Segmentation Report

**Generated:** 2026-12-17T21:06:03.367642+00:00  
**Model:** `hist_gradient_boosting` (decision threshold 0.056062)  
**Dataset:** insightflow_20230101_20241231_seed42_d926f72a (fingerprint `c9cd6ff7db2db7c7...`)

## Global feature importance (permutation, test sample ROC-AUC drop)

| Rank | Feature | Mean ROC-AUC drop | Std |
|---|---|---|---|
| 1 | `days_to_renewal` | 0.23130 | 0.01464 |
| 2 | `days_since_last_successful_payment` | 0.05185 | 0.00935 |
| 3 | `events_30d` | 0.03757 | 0.01149 |
| 4 | `failed_payments_90d` | 0.00460 | 0.00084 |
| 5 | `active_days_60d` | 0.00302 | 0.00149 |
| 6 | `mrr` | 0.00289 | 0.00232 |
| 7 | `industry` | 0.00137 | 0.00232 |
| 8 | `active_days_30d` | 0.00108 | 0.00018 |
| 9 | `avg_resolution_hours_90d` | 0.00088 | 0.00210 |
| 10 | `tenure_days` | 0.00070 | 0.00110 |
| 11 | `high_priority_tickets_30d` | 0.00064 | 0.00018 |
| 12 | `feature_adoption_count` | 0.00025 | 0.00010 |
| 13 | `support_tickets_30d` | 0.00008 | 0.00006 |
| 14 | `mrr_change_30d` | 0.00000 | 0.00000 |
| 15 | `unresolved_tickets_at_snapshot` | 0.00000 | 0.00000 |

## SHAP explanations

Method: shap.TreeExplainer on HistGradientBoostingClassifier (log-odds SHAP values; one-hot and missing-indicator contributions grouped back to original features). Units: model log-odds (positive values increase predicted churn risk).

### Global mean |SHAP| (log-odds, top 15)

| Rank | Feature | Mean abs SHAP |
|---|---|---|
| 1 | `days_to_renewal` | 1.87451 |
| 2 | `events_30d` | 0.17648 |
| 3 | `days_since_last_successful_payment` | 0.14896 |
| 4 | `mrr` | 0.09007 |
| 5 | `active_users_30d` | 0.08581 |
| 6 | `active_days_90d` | 0.06225 |
| 7 | `industry` | 0.05003 |
| 8 | `tenure_days` | 0.03925 |
| 9 | `logins_30d` | 0.03384 |
| 10 | `company_size` | 0.03372 |
| 11 | `active_days_60d` | 0.03366 |
| 12 | `avg_resolution_hours_90d` | 0.03262 |
| 13 | `failed_payments_90d` | 0.03111 |
| 14 | `logins_90d` | 0.01536 |
| 15 | `logins_60d` | 0.00879 |

### Local SHAP explanations (latest test snapshot, highest risk)

#### Account 5357 ? probability 0.493 (high risk)

- `days_to_renewal` = 10.0: SHAP +2.3744 log-odds
- `days_since_last_successful_payment` = 36.0: SHAP +1.0417 log-odds
- `failed_payments_90d` = 2.0: SHAP +0.5658 log-odds
- `events_30d` = 38.0: SHAP +0.2583 log-odds
- `industry` = manufacturing: SHAP +0.1791 log-odds

#### Account 4732 ? probability 0.444 (high risk)

- `days_to_renewal` = 11.0: SHAP +2.4985 log-odds
- `days_since_last_successful_payment` = 40.0: SHAP +1.2995 log-odds
- `failed_payments_90d` = 2.0: SHAP +0.5355 log-odds
- `avg_resolution_hours_90d` = 2.28: SHAP +0.1259 log-odds
- `tenure_days` = 437.0: SHAP -0.0821 log-odds

#### Account 12258 ? probability 0.432 (high risk)

- `days_to_renewal` = 10.0: SHAP +2.3982 log-odds
- `days_since_last_successful_payment` = 41.0: SHAP +1.0984 log-odds
- `failed_payments_90d` = 4.0: SHAP +0.6896 log-odds
- `events_30d` = 51.0: SHAP +0.2039 log-odds
- `active_users_30d` = 14.0: SHAP -0.1348 log-odds

#### Account 11151 ? probability 0.424 (high risk)

- `days_to_renewal` = 8.0: SHAP +2.3176 log-odds
- `days_since_last_successful_payment` = 38.0: SHAP +1.3974 log-odds
- `failed_payments_90d` = 3.0: SHAP +0.5097 log-odds
- `events_30d` = 204.0: SHAP -0.1502 log-odds
- `mrr` = 49.0: SHAP +0.1034 log-odds

#### Account 7798 ? probability 0.409 (high risk)

- `days_to_renewal` = 4.0: SHAP +2.3668 log-odds
- `days_since_last_successful_payment` = 42.0: SHAP +1.4513 log-odds
- `failed_payments_90d` = 5.0: SHAP +0.4978 log-odds
- `events_30d` = 310.0: SHAP -0.3628 log-odds
- `industry` = manufacturing: SHAP +0.1799 log-odds

SHAP values describe model contributions for this synthetic dataset; they are not causal effects.

## Local account explanations (model-agnostic occlusion cross-check)

Method: baseline-replacement contribution. The contribution of a feature is the drop in predicted churn probability when that feature is replaced by its training baseline (median/mode), holding other features fixed. This complements SHAP in probability units and is not causal.

### Account 5357 - probability 0.493 (high risk)

- Context: plan `professional`, size `startup`, MRR $199.00, snapshot 2024-10-31
- `days_since_last_successful_payment` = 36.0 (baseline 20.0): contribution +0.252 probability points
- `days_to_renewal` = 10.0 (baseline 24.0): contribution +0.209 probability points
- `failed_payments_90d` = 2.0 (baseline 0.0): contribution +0.195 probability points
- `tenure_days` = 407.0 (baseline 76.5): contribution -0.058 probability points
- `industry` = manufacturing (baseline technology): contribution +0.053 probability points

### Account 4732 - probability 0.444 (high risk)

- Context: plan `professional`, size `small_business`, MRR $199.00, snapshot 2024-10-31
- `days_since_last_successful_payment` = 40.0 (baseline 20.0): contribution +0.335 probability points
- `days_to_renewal` = 11.0 (baseline 24.0): contribution +0.257 probability points
- `failed_payments_90d` = 2.0 (baseline 0.0): contribution +0.192 probability points
- `tenure_days` = 437.0 (baseline 76.5): contribution -0.071 probability points
- `avg_resolution_hours_90d` = 2.28 (baseline 12.62): contribution +0.019 probability points

### Account 12258 - probability 0.432 (high risk)

- Context: plan `professional`, size `medium_business`, MRR $199.00, snapshot 2024-10-31
- `days_to_renewal` = 10.0 (baseline 24.0): contribution +0.279 probability points
- `days_since_last_successful_payment` = 41.0 (baseline 20.0): contribution +0.268 probability points
- `failed_payments_90d` = 4.0 (baseline 0.0): contribution +0.241 probability points
- `active_users_30d` = 14.0 (baseline 6.0): contribution -0.049 probability points
- `mrr` = 199.0 (baseline 165.83): contribution -0.024 probability points

### Account 11151 - probability 0.424 (high risk)

- Context: plan `starter`, size `startup`, MRR $49.00, snapshot 2024-10-31
- `days_since_last_successful_payment` = 38.0 (baseline 20.0): contribution +0.342 probability points
- `days_to_renewal` = 8.0 (baseline 24.0): contribution +0.251 probability points
- `failed_payments_90d` = 3.0 (baseline 0.0): contribution +0.162 probability points
- `avg_resolution_hours_90d` = 31.17 (baseline 12.62): contribution +0.063 probability points
- `active_days_60d` = 59.0 (baseline 52.0): contribution -0.046 probability points

### Account 7798 - probability 0.409 (high risk)

- Context: plan `professional`, size `startup`, MRR $199.00, snapshot 2024-10-31
- `days_since_last_successful_payment` = 42.0 (baseline 20.0): contribution +0.342 probability points
- `days_to_renewal` = 4.0 (baseline 24.0): contribution +0.234 probability points
- `failed_payments_90d` = 5.0 (baseline 0.0): contribution +0.155 probability points
- `events_30d` = 310.0 (baseline 124.0): contribution -0.094 probability points
- `tenure_days` = 291.0 (baseline 76.5): contribution -0.063 probability points

## Optional behavioral segmentation

- Useful: **True** (k=2, silhouette=0.4555)
- Decision rule: useful when silhouette >= 0.20 and smallest segment share >= 3%
- Features: `logins_30d`, `active_days_30d`, `active_users_30d`, `feature_adoption_count`, `support_tickets_30d`, `failed_payments_90d`, `tenure_days`

| Segment | Rows | Share | Churn rate | Mean MRR |
|---|---|---|---|---|
| segment_0 | 85794 | 93.8% | 3.8% | $281.40 |
| segment_1 | 5698 | 6.2% | 5.4% | $254.24 |

## Wording and limitations

- Feature importance and local contributions describe model associations for this synthetic dataset; they are not causal proof that changing a feature prevents churn.
- No retention impact is estimated here; any future revenue scenario must be labelled as an illustrative simulation.
- Clustering is kept only if the configured usefulness rule passes; otherwise it is reported as not useful and should not be forced into the product.

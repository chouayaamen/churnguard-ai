# Phase 8 - Explainability and Segmentation Report

**Generated:** 2026-12-17T00:35:06.048334+00:00  
**Model:** `hist_gradient_boosting` (decision threshold 0.047506)  
**Dataset:** insightflow_20230101_20241231_seed42_d926f72a (fingerprint `c9cd6ff7db2db7c7...`)

## Global feature importance (permutation, test sample ROC-AUC drop)

| Rank | Feature | Mean ROC-AUC drop | Std |
|---|---|---|---|
| 1 | `days_to_renewal` | 0.21592 | 0.01055 |
| 2 | `events_30d` | 0.03131 | 0.01381 |
| 3 | `days_since_last_successful_payment` | 0.03048 | 0.01105 |
| 4 | `industry` | 0.00427 | 0.00107 |
| 5 | `active_days_30d` | 0.00404 | 0.00165 |
| 6 | `active_days_60d` | 0.00288 | 0.00123 |
| 7 | `active_days_90d` | 0.00265 | 0.00417 |
| 8 | `support_tickets_30d` | 0.00127 | 0.00087 |
| 9 | `plan_code` | 0.00097 | 0.00125 |
| 10 | `mrr` | 0.00076 | 0.00259 |
| 11 | `feature_adoption_count` | 0.00057 | 0.00028 |
| 12 | `billing_cycle` | 0.00050 | 0.00132 |
| 13 | `logins_30d` | 0.00042 | 0.00483 |
| 14 | `high_priority_tickets_30d` | 0.00040 | 0.00039 |
| 15 | `tenure_days` | 0.00035 | 0.00203 |

## SHAP explanations

Method: shap.TreeExplainer on HistGradientBoostingClassifier (log-odds SHAP values; one-hot and missing-indicator contributions grouped back to original features). Units: model log-odds (positive values increase predicted churn risk).

### Global mean |SHAP| (log-odds, top 15)

| Rank | Feature | Mean abs SHAP |
|---|---|---|
| 1 | `days_to_renewal` | 2.36093 |
| 2 | `events_30d` | 0.19812 |
| 3 | `tenure_days` | 0.16358 |
| 4 | `days_since_last_successful_payment` | 0.13411 |
| 5 | `active_users_30d` | 0.11367 |
| 6 | `mrr` | 0.10028 |
| 7 | `active_days_90d` | 0.08539 |
| 8 | `logins_30d` | 0.07978 |
| 9 | `industry` | 0.07137 |
| 10 | `avg_resolution_hours_90d` | 0.06887 |
| 11 | `logins_60d` | 0.06455 |
| 12 | `logins_90d` | 0.05675 |
| 13 | `company_size` | 0.04683 |
| 14 | `active_days_60d` | 0.04578 |
| 15 | `billing_cycle` | 0.02618 |

### Local SHAP explanations (latest test snapshot, highest risk)

#### Account 13461 ? probability 0.697 (high risk)

- `days_to_renewal` = 5.0: SHAP +2.8513 log-odds
- `failed_payments_90d` = 4.0: SHAP +1.0633 log-odds
- `events_30d` = 41.0: SHAP +0.8734 log-odds
- `days_since_last_successful_payment` = nan: SHAP +0.6782 log-odds
- `avg_resolution_hours_90d` = 5.65: SHAP +0.2240 log-odds

#### Account 13374 ? probability 0.691 (high risk)

- `days_to_renewal` = 1.0: SHAP +2.7204 log-odds
- `failed_payments_90d` = 5.0: SHAP +0.9094 log-odds
- `events_30d` = 79.0: SHAP +0.7749 log-odds
- `days_since_last_successful_payment` = nan: SHAP +0.6504 log-odds
- `active_users_30d` = 3.0: SHAP +0.2226 log-odds

#### Account 13558 ? probability 0.639 (high risk)

- `days_to_renewal` = 10.0: SHAP +2.8247 log-odds
- `days_since_last_successful_payment` = nan: SHAP +0.7812 log-odds
- `events_30d` = 56.0: SHAP +0.7216 log-odds
- `failed_payments_90d` = 2.0: SHAP +0.5381 log-odds
- `tenure_days` = 11.0: SHAP +0.2009 log-odds

#### Account 9150 ? probability 0.620 (high risk)

- `days_to_renewal` = 16.0: SHAP +3.1063 log-odds
- `days_since_last_successful_payment` = 35.0: SHAP +1.8636 log-odds
- `industry` = manufacturing: SHAP +0.4164 log-odds
- `active_days_90d` = 90.0: SHAP +0.1974 log-odds
- `events_30d` = 170.0: SHAP +0.1420 log-odds

#### Account 9083 ? probability 0.618 (high risk)

- `days_to_renewal` = 4.0: SHAP +3.4865 log-odds
- `days_since_last_successful_payment` = 37.0: SHAP +2.0193 log-odds
- `failed_payments_90d` = 5.0: SHAP +0.5614 log-odds
- `active_days_90d` = 86.0: SHAP -0.2691 log-odds
- `events_30d` = 133.0: SHAP +0.1913 log-odds

SHAP values describe model contributions for this synthetic dataset; they are not causal effects.

## Local account explanations (model-agnostic occlusion cross-check)

Method: baseline-replacement contribution. The contribution of a feature is the drop in predicted churn probability when that feature is replaced by its training baseline (median/mode), holding other features fixed. This complements SHAP in probability units and is not causal.

### Account 13461 - probability 0.697 (high risk)

- Context: plan `professional`, size `startup`, MRR $199.00, snapshot 2024-10-31
- `failed_payments_90d` = 4.0 (baseline 0.0): contribution +0.462 probability points
- `days_to_renewal` = 5.0 (baseline 24.0): contribution +0.318 probability points
- `events_30d` = 41.0 (baseline 124.0): contribution +0.264 probability points
- `days_since_last_successful_payment` = nan (baseline 20.0): contribution +0.213 probability points
- `avg_resolution_hours_90d` = 5.65 (baseline 12.62): contribution +0.065 probability points

### Account 13374 - probability 0.691 (high risk)

- Context: plan `starter`, size `startup`, MRR $49.00, snapshot 2024-10-31
- `failed_payments_90d` = 5.0 (baseline 0.0): contribution +0.375 probability points
- `events_30d` = 79.0 (baseline 124.0): contribution +0.274 probability points
- `days_to_renewal` = 1.0 (baseline 24.0): contribution +0.236 probability points
- `days_since_last_successful_payment` = nan (baseline 20.0): contribution +0.233 probability points
- `active_users_30d` = 3.0 (baseline 6.0): contribution +0.134 probability points

### Account 13558 - probability 0.639 (high risk)

- Context: plan `starter`, size `startup`, MRR $40.83, snapshot 2024-10-31
- `days_since_last_successful_payment` = nan (baseline 20.0): contribution +0.283 probability points
- `failed_payments_90d` = 2.0 (baseline 0.0): contribution +0.265 probability points
- `events_30d` = 56.0 (baseline 124.0): contribution +0.192 probability points
- `billing_cycle` = annual (baseline monthly): contribution +0.112 probability points
- `company_size` = startup (baseline small_business): contribution +0.084 probability points

### Account 9150 - probability 0.620 (high risk)

- Context: plan `enterprise`, size `small_business`, MRR $799.00, snapshot 2024-10-31
- `days_to_renewal` = 16.0 (baseline 24.0): contribution +0.555 probability points
- `days_since_last_successful_payment` = 35.0 (baseline 20.0): contribution +0.535 probability points
- `industry` = manufacturing (baseline technology): contribution +0.208 probability points
- `tenure_days` = 229.0 (baseline 76.5): contribution +0.139 probability points
- `logins_60d` = 112.0 (baseline 56.0): contribution +0.139 probability points

### Account 9083 - probability 0.618 (high risk)

- Context: plan `professional`, size `small_business`, MRR $199.00, snapshot 2024-10-31
- `days_to_renewal` = 4.0 (baseline 24.0): contribution +0.589 probability points
- `days_since_last_successful_payment` = 37.0 (baseline 20.0): contribution +0.581 probability points
- `failed_payments_90d` = 5.0 (baseline 0.0): contribution +0.174 probability points
- `active_days_90d` = 86.0 (baseline 68.0): contribution -0.123 probability points
- `active_days_60d` = 58.0 (baseline 52.0): contribution -0.050 probability points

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

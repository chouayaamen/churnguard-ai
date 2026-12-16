# Machine Learning Specification

## 1. Problem type

Supervised binary classification with temporal prediction. The model estimates account-level probability of effective subscription churn within 60 days after a monthly snapshot.

## 2. Observation unit

One row per account per eligible monthly snapshot. The same account can appear in multiple months. This repeated-account structure must be considered during evaluation and uncertainty interpretation.

## 3. Target and censoring

Approved definitions (decisions D1, D4, D5):
- `1`: effective churn (final subscription period `end_date`, no renewal) in `(t, t + 60 days]`, observed by `observation_end_date`.
- `0`: no churn in `(t, t + 60 days]` and the full window is observed (`t + 60 <= observation_end_date`).
- censored/unknown: insufficient future observation; `churn_within_horizon = NULL`; never trained or evaluated as a negative.

## 4. Candidate features

### Account profile
- company size;
- industry;
- country/region only if justified;
- tenure.

### Subscription and revenue
- plan;
- billing cycle;
- MRR;
- MRR change;
- days to renewal;
- plan changes in previous 90 days.

### Product engagement
- logins and active days in 30/60/90-day windows;
- active users;
- dashboards created/viewed;
- reports generated/exported;
- feature adoption;
- inactivity duration;
- engagement trend.

### Support
- ticket counts by window;
- high-priority ticket count;
- unresolved tickets;
- resolution time statistics.

### Billing
- failed payments;
- late payments;
- payment failure rate;
- days since last successful payment.

All features must be computable using information available at the snapshot date.

## 5. Baseline and candidate models

Start with:
1. DummyClassifier baseline.
2. Logistic Regression with preprocessing.
3. Random Forest or HistGradientBoosting.
4. XGBoost or LightGBM only if justified and available.

Do not select a model solely because it is more complex.

## 6. Evaluation

Report:
- confusion matrix;
- precision;
- recall;
- F1;
- ROC-AUC;
- PR-AUC / Average Precision;
- calibration curve / Brier score where appropriate;
- threshold analysis;
- performance by plan, company size, industry, and time period where sample sizes allow.

For imbalanced churn, PR-AUC and recall/precision trade-offs are particularly important. Accuracy alone is insufficient.

## 7. Temporal validation

Use chronological train, validation, and test periods. Approved split rule: the next split begins at the first month-end strictly greater than the previous split's last snapshot date + 60 days (embargo of at least the prediction horizon). Exact split dates are fixed in Phase 6 after examining the data. Do not randomly split rows from the same timeline.

Potential later robustness tests:
- train on earlier periods, test on later period;
- rolling-origin backtesting;
- performance stability by month.

## 8. Explainability

- Global feature importance.
- SHAP explanations for a suitable validated model.
- Local account-level explanation with direction and magnitude.
- Avoid causal wording: SHAP describes model contribution, not proof that changing a feature will prevent churn.

## 9. Risk bands and business threshold

Do not arbitrarily equate probability cutoffs with risk bands. Select thresholds using validation data and an explicit business objective (e.g. Customer Success capacity and cost of missed churn). Document the chosen policy.

## 10. Retention simulation

Scenario analysis can estimate potential exposure or hypothetical revenue preserved. Without randomized interventions or credible causal data, do not claim the system estimates actual treatment effect or guaranteed saved revenue.

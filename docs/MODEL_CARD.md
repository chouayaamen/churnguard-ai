# Model Card — ChurnGuard AI 60-Day Account Churn Model

## Model details

| Field | Value |
|---|---|
| Model name | ChurnGuard AI 60-day account-level churn risk model |
| Fictional customer | InsightFlow (B2B SaaS Business Intelligence platform) |
| Model type | `HistGradientBoostingClassifier` inside a scikit-learn preprocessing + classification pipeline |
| Selected on | Validation PR-AUC among Dummy (prior), Logistic Regression, HistGradientBoosting candidates |
| Training timestamp | See `models/metadata.json` (`trained_at_utc`) |
| Random seed | 42 |
| Artifact | `models/model.joblib` (pipeline + metadata bundle, git-ignored generated file) |
| Dataset version | `insightflow_20230101_20241231_seed42_d926f72a` (id=1), fingerprint `c9cd6ff7db2db7c781220a224c2b381ee18cd560a8c38fb3543893aae17f1884` |
| Feature schema | v2 (20 numeric + 4 categorical snapshot features) |
| Message | Account-level risk over the next 60 days after a month-end reference snapshot |

## Intended use

- Decision support for Customer Success and Revenue teams: rank accounts, prioritize outreach, and inspect model risk drivers.
- Educational portfolio demonstration of an end-to-end data engineering + ML + serving workflow.
- Not for automatic cancellation, adverse decisions, or individual employee evaluation.

## Out-of-scope / prohibited uses

- Real customer data without retraining, validation, privacy review, and governance.
- Causal claims (“contacting this account will prevent churn”) or guaranteed saved revenue.
- Credit, employment, housing, or other high-impact decisions.
- Treating risk bands as facts; they are validation-derived prioritization tiers.

## Training data

- 100% synthetic longitudinal data for InsightFlow (see `docs/DATA_CARD.md`).
- 15,000 accounts acquired across 24 months (2023-01-01..2024-12-31), dynamic latent behavior profiles, probabilistic churn hazard, invoices/payment retries/dunning, support tickets, linked reactivation subscriptions.
- Chronological splits with >60-day embargo: train 20,986 rows (851 positives, 4.06%), validation 33,807 rows (1,296 positives, 3.83%), test 70,506 rows (2,710 positives, 3.84%).
- Censored rows are excluded from modeling; no random row-level split.

## Features

- Account/subscription context: `tenure_days`, `days_to_renewal`, `mrr`, `plan_code`, `billing_cycle`, `company_size`, `industry`.
- Engagement (UTC business dates in trailing `(t-N, t]`): `logins_30d/60d/90d`, `active_days_30d/60d/90d`, `active_users_30d`, `events_30d`, `feature_adoption_count`.
- Support: `support_tickets_30d`, `high_priority_tickets_30d`, `unresolved_tickets_at_snapshot`, `avg_resolution_hours_90d`.
- Billing/subscription: `mrr_change_30d`, `failed_payments_90d`, `days_since_last_successful_payment`, `plan_changes_90d`.
- Excluded: account/snapshot/subscription/plan IDs, snapshot date for prediction, labels, provenance/version columns, country code.
- Preprocessing: median imputation with missing indicators for numeric features; most-frequent imputation + one-hot encoding for categorical features.

## Evaluation

### Candidate comparison (validation, display threshold 0.5)

| Model | Train ROC-AUC | Train PR-AUC | Validation ROC-AUC | Validation PR-AUC | Validation Brier |
|---|---|---|---|---|---|
| Dummy (prior) | 0.5000 | 0.0406 | 0.5000 | 0.0383 | 0.0369 |
| Logistic Regression | 0.7888 | 0.1289 | 0.7803 | 0.1151 | 0.0354 |
| **HistGradientBoosting (selected)** | 0.9564 | 0.6488 | **0.7476** | **0.1193** | 0.0357 |

HistGradientBoosting shows a large train/validation gap (train PR-AUC 0.6488 vs validation 0.1193), indicating overfitting to the training period even with `min_samples_leaf=50` and L2 regularization. It was selected because the pre-registered selection metric was validation PR-AUC, where it narrowly beat Logistic Regression (0.1193 vs 0.1151), while Logistic Regression had better validation ROC-AUC (0.7803 vs 0.7476) and Brier score (0.0354 vs 0.0357). This close trade-off is a documented limitation and a reason to prefer a more regularized tree or logistic model after real-data validation; the test split was not used to override the validation selection rule.

### Selected model at validation-derived decision threshold

- Cost-optimal threshold (validation): **0.047506** (illustrative costs: missed churner $2,400, unnecessary outreach $150; not causal impact estimates).

| Split | Rows | Churn rate | ROC-AUC | PR-AUC | Precision | Recall | F1 | Brier |
|---|---|---|---|---|---|---|---|---|
| Validation | 33,807 | 3.83% | 0.7476 | 0.1193 | 0.0877 | 0.4807 | 0.1484 | 0.0357 |
| Test (evaluated once) | 70,506 | 3.84% | **0.7484** | **0.1357** | 0.0870 | 0.4399 | 0.1453 | 0.0355 |

- Validation confusion matrix at threshold 0.047506: TN 26,034; FP 6,477; FN 673; TP 623.
- Test confusion matrix at threshold 0.047506: TN 55,294; FP 12,502; FN 1,518; TP 1,192.
- Test predicted-positive rate: 19.42%.
- Capacity reference threshold (top 5% of validation scores): **0.112071**; on test: precision 0.1471, recall 0.1815, F1 0.1625, predicted-positive rate 4.74%.
- Test top-5% ranking (not threshold-based): 3,525 accounts, precision 0.1424, recall 0.1852, lift **3.71×** over the 3.84% base churn rate.
- Risk band summary on test:
  - Low: 54,284 accounts, actual churn rate 2.50%.
  - Medium: 2,528 accounts, actual churn rate 6.29%.
  - High: 13,694 accounts, actual churn rate 8.70%.
- Temporal stability (test monthly ROC-AUC): 0.741–0.755 across Apr–Oct 2024; monthly PR-AUC 0.114–0.155.
- Calibration (test quantile bins, mean predicted → observed): 0.0001→0.000, 0.0041→0.0146, 0.0130→0.0342, 0.0207→0.0432, 0.0313→0.0519, 0.0498→0.0616, 0.1237→0.1021. Low-probability bins under-predict and the highest bin slightly over-predicts; probabilities should be interpreted as ranking signals with recalibration if used operationally.

## Global and local explanations

- SHAP (`shap.TreeExplainer`, log-odds values, one-hot indicators grouped back to original features) and permutation importance both rank `days_to_renewal` first by a wide margin, followed by `events_30d`, `days_since_last_successful_payment`, `tenure_days`, `active_users_30d`/activity features, support tickets, and failed payments.
- Local account explanations are provided as SHAP log-odds contributions plus model-agnostic occlusion contributions in probability points. They describe model behavior; they are not causal effects.
- Full results: `docs/PHASE7_MODELING_REPORT.md`, `docs/PHASE8_EXPLAINABILITY_REPORT.md`.

## Limitations and risks

- All training data is synthetic; performance reflects recovering the simulated generator's structure, not real-world InsightFlow customers.
- The generator makes churn decisions only at renewal boundaries, so `days_to_renewal` is unusually dominant. In real data this feature would be less clean and would require careful definition.
- HistGradientBoosting overfits the training period relative to validation; its advantage over Logistic Regression is small and within expected sample noise.
- Threshold costs and Customer Success capacity fractions are illustrative assumptions.
- Monthly test metrics are based on seven snapshot dates with overlapping 60-day labels; uncertainty is not quantified with confidence intervals.
- Calibration is imperfect, especially in low-probability bins.
- Fairness across customer segments or protected attributes is not evaluated; company size/industry/plan are synthetic business attributes.
- No retention intervention effect is estimated; any dashboard scenario is explicitly hypothetical.
- MLflow tracking is not enabled; reproducibility relies on versioned configs, dataset fingerprint, seeds, saved metadata/report JSON, and tests.

## Reproduction

```powershell
uv run churnguard-build-analytics --json
uv run churnguard-export-dataset --json
uv run churnguard-train --json
uv run churnguard-explain --json
uv run churnguard-score --json
```

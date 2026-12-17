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
- Regularization (v2): Logistic Regression `C=100`; HistGradientBoosting `max_iter=200`, `learning_rate=0.04`, `max_leaf_nodes=7`, `min_samples_leaf=200`, `l2_regularization=10.0`.

## Evaluation

### Candidate comparison (validation, display threshold 0.5)

| Model | Train ROC-AUC | Train PR-AUC | Validation ROC-AUC | Validation PR-AUC | Validation Brier |
|---|---|---|---|---|---|
| Dummy (prior) | 0.5000 | 0.0406 | 0.5000 | 0.0383 | 0.0369 |
| Logistic Regression | 0.7881 | 0.1310 | 0.7840 | 0.1223 | 0.0353 |
| **HistGradientBoosting (selected)** | 0.8357 | 0.2275 | 0.7628 | **0.1350** | 0.0352 |

The first training round (`max_iter=250`, `learning_rate=0.06`, `max_leaf_nodes=31`, `min_samples_leaf=50`, `l2_regularization=1.0`) overfit badly: train PR-AUC 0.6488 vs validation 0.1193, and it only narrowly beat Logistic Regression on validation PR-AUC (0.1193 vs 0.1151) while losing on ROC-AUC and Brier. In the second round the tree model was deliberately regularized to small trees (7 leaves), a large minimum leaf (200 rows), strong L2 (10.0), and a lower learning rate, and the logistic baseline was tuned to `C=100` (inverse L2 strength, i.e. lighter regularization). This narrowed the HGB train/validation PR-AUC gap to 0.2275 vs 0.1350 and improved validation PR-AUC to 0.1350 (test PR-AUC 0.1600). Logistic Regression still has higher validation ROC-AUC (0.7840 vs 0.7628), while validation Brier is effectively tied (0.0353 vs 0.0352) and test Brier favors HGB (0.0354 vs 0.0349), so the advantage is modest and documented. The test split was not used to override the validation selection rule; hyperparameters were compared on validation only.

### Selected model at validation-derived decision threshold

- Cost-optimal threshold (validation): **0.056062** (illustrative costs: missed churner $2,400, unnecessary outreach $150; not causal impact estimates; validation contact rate 22.0%).
- Risk bands (validation-derived): low < **0.051796** ? medium < **0.056062** ? high. The medium-band lower cutoff uses the 60th percentile of validation scores (`medium_band_quantile: 0.60`) because the cost-optimal threshold sits near the 78th percentile.

| Split | Rows | Churn rate | ROC-AUC | PR-AUC | Precision | Recall | F1 | Brier |
|---|---|---|---|---|---|---|---|
| Validation | 33,807 | 3.83% | 0.7628 | 0.1350 | 0.0949 | 0.5448 | 0.1617 | 0.0352 |
| Test (evaluated once) | 70,506 | 3.84% | **0.7650** | **0.1600** | 0.0938 | 0.5140 | 0.1586 | 0.0349 |

- Validation confusion matrix at threshold 0.056062: TN 25,779; FP 6,732; FN 590; TP 706.
- Test confusion matrix at threshold 0.056062: TN 54,332; FP 13,464; FN 1,317; TP 1,393.
- Test predicted-positive rate: 21.07%.
- Capacity reference threshold (top 5% of validation scores): **0.109525**; on test: precision 0.1612, recall 0.2118, F1 0.1831, predicted-positive rate 5.05%.
- Test top-5% ranking (not threshold-based): 3,525 accounts, precision 0.1623, recall 0.2111, lift **4.22?** over the 3.84% base churn rate.
- Risk band summary on test:
  - Low: 53,515 accounts, actual churn rate 2.22%.
  - Medium: 2,134 accounts, actual churn rate 5.95%.
  - High: 14,857 accounts, actual churn rate 9.38%.
- Temporal stability (test monthly ROC-AUC): 0.751?0.775 across Apr?Oct 2024; monthly PR-AUC 0.145?0.179.
- Calibration (test quantile bins, mean predicted ? observed): 0.0005?0.000, 0.0006?0.000, 0.0116?0.0133, 0.0275?0.0326, 0.0349?0.0387, 0.0443?0.0473, 0.0609?0.0613, 0.1166?0.1144. The two lowest bins contain no observed test churners, so their observed rates are noisy; mid and high bins track closely. Probabilities remain ranking signals and would need recalibration before operational probability use.

### Rolling-origin walk-forward backtest (selected model)

A walk-forward backtest retrains a fresh clone of the selected pipeline for each observed test-period month on all observed snapshots up to 61 days before that month, then scores that month with the fixed validation-derived threshold (0.056062).

| Fold (test month) | Train rows | Test rows | Test churn rate | ROC-AUC | PR-AUC | Brier | Precision | Recall |
|---|---|---|---|---|---|---|---|
| 2024-04-30 | 60,571 | 8,837 | 4.27% | 0.7958 | 0.2085 | 0.0374 | 0.1086 | 0.6021 |
| 2024-05-31 | 68,897 | 9,297 | 4.01% | 0.7854 | 0.1785 | 0.0359 | 0.1009 | 0.5979 |
| 2024-06-30 | 77,734 | 9,682 | 3.55% | 0.7990 | 0.1929 | 0.0314 | 0.0876 | 0.6570 |
| 2024-07-31 | 87,031 | 10,052 | 3.76% | 0.7996 | 0.2061 | 0.0328 | 0.0925 | 0.6481 |
| 2024-08-31 | 96,713 | 10,410 | 4.00% | 0.8025 | 0.1928 | 0.0352 | 0.0999 | 0.6779 |
| 2024-09-30 | 106,765 | 10,862 | 3.79% | 0.8081 | 0.1989 | 0.0333 | 0.1034 | 0.6165 |
| 2024-10-31 | 117,175 | 11,366 | 3.61% | 0.8025 | 0.2068 | 0.0315 | 0.1007 | 0.5561 |
| **Mean (7 folds)** | ? | ? | ? | **0.7990** | **0.1978** | **0.0339** | **0.0991** | **0.6222** |

Fold results are stronger than the single static test split (ROC-AUC 0.765, PR-AUC 0.160) because each walk-forward fold trains on more recent, larger history (60k?117k rows) than the fixed train window (20,986 rows) and evaluates on a single month. They describe temporal stability under retraining, not the performance of a frozen model.

## Global and local explanations

- SHAP (`shap.TreeExplainer`, log-odds values, one-hot indicators grouped back to original features) and permutation importance both rank `days_to_renewal` first by a wide margin, followed by `events_30d`, `days_since_last_successful_payment`, `tenure_days`, `active_users_30d`/activity features, support tickets, and failed payments.
- Local account explanations are provided as SHAP log-odds contributions plus model-agnostic occlusion contributions in probability points. They describe model behavior; they are not causal effects.
- Full results: `docs/PHASE7_MODELING_REPORT.md`, `docs/PHASE8_EXPLAINABILITY_REPORT.md`.

## Limitations and risks

- All training data is synthetic; performance reflects recovering the simulated generator's structure, not real-world InsightFlow customers.
- The generator makes churn decisions only at renewal boundaries, so `days_to_renewal` is unusually dominant. In real data this feature would be less clean and would require careful definition.
- HistGradientBoosting still overfits the training period relative to validation (train PR-AUC 0.2275 vs validation 0.1350), though the gap is far smaller than the initial unregularized baseline (0.6488 vs 0.1193). Its validation PR-AUC advantage over Logistic Regression (0.1350 vs 0.1223) is modest, and Logistic Regression retains higher validation ROC-AUC (0.7840 vs 0.7628), so model choice should be revisited on real data.
- Threshold costs and Customer Success capacity fractions are illustrative assumptions.
- Monthly test metrics are based on seven snapshot dates with overlapping 60-day labels; uncertainty is not quantified with confidence intervals.
- Calibration is imperfect: the lowest-risk bins contain no observed test churners and bin-level rates are noisy. No post-hoc isotonic/Platt calibration layer is applied to the deployment artifact; probabilities should be recalibrated before operational use.
- Feature drift (PSI) between train and test windows is largest for `tenure_days` because the synthetic panel matures over 24 months (accounts in later snapshots are older). Drift monitoring is an offline diagnostic on saved history, not a live production alarm.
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

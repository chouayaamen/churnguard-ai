# Phase 7 - Churn Model Training and Evaluation Report

**Generated:** 2026-12-17T20:57:41.305752+00:00  
**Selected model:** `hist_gradient_boosting` (selected on validation PR-AUC)  
**Dataset:** insightflow_20230101_20241231_seed42_d926f72a (id=1, fingerprint `c9cd6ff7db2db7c7...`)  
**Decision threshold (validation, cost-optimal):** 0.056062

## Setup

- Unit: account at a calendar month-end snapshot.
- Features: 20 numeric + 4 categorical snapshot features (feature schema v2); IDs, snapshot date, and labels are excluded.
- Chronological splits with >60-day embargo between splits: train 2023-02-28..2023-08-31, validation 2023-10-31..2024-02-29, test 2024-04-30..2024-10-31.
- Model selection used train + validation only; the test split was evaluated once for the selected model.
- Illustrative business cost assumptions (not causal impact estimates): C_FN=$2400, C_FP=$150. CS capacity reference: top 5% of accounts.

## Candidate comparison (validation, default 0.5 display threshold)

| Model | Train ROC-AUC | Train PR-AUC | Val ROC-AUC | Val PR-AUC | Val Brier |
|---|---|---|---|---|---|
| dummy_prior | 0.5000 | 0.0406 | 0.5000 | 0.0383 | 0.0369 |
| logistic_regression | 0.7881 | 0.1310 | 0.7840 | 0.1223 | 0.0353 |
| hist_gradient_boosting | 0.8357 | 0.2275 | 0.7628 | 0.1350 | 0.0352 |

## Selected model at the validation-derived decision threshold

| Split | Rows | Churn rate | ROC-AUC | PR-AUC | Precision | Recall | F1 |
|---|---|---|---|---|---|---|---|
| validation | 33807 | 0.0383 | 0.7628 | 0.135 | 0.0949 | 0.5448 | 0.1617 |
| test (evaluated once) | 70506 | 0.0384 | 0.765 | 0.16 | 0.0938 | 0.514 | 0.1586 |

Validation confusion matrix at threshold 0.056062: `{"true_negative": 25779, "false_positive": 6732, "false_negative": 590, "true_positive": 706}`  
Test confusion matrix at the same threshold: `{"true_negative": 54332, "false_positive": 13464, "false_negative": 1317, "true_positive": 1393}`  
Test Brier score: 0.0349

### Threshold policy (validation-derived)

- Decision threshold (minimizes C_FN x FN + C_FP x FP): **0.056062**
- Cost-optimal validation expected cost: $2,425,800, precision 0.0949, recall 0.5448, contact rate 22.0%
- Capacity reference threshold (top 5% on validation): 0.109525
- Risk bands: low < 0.051796 <= medium < 0.056062 <= high

## Temporal stability on test months (threshold applied)

| Snapshot | Rows | Positives | Churn rate | ROC-AUC | PR-AUC | Precision | Recall |
|---|---|---|---|---|---|---|---|
| 2024-04-30 | 8837 | 377 | 0.0427 | 0.7638 | 0.1712 | 0.0997 | 0.504 |
| 2024-05-31 | 9297 | 373 | 0.0401 | 0.7513 | 0.1452 | 0.0892 | 0.4558 |
| 2024-06-30 | 9682 | 344 | 0.0355 | 0.7697 | 0.1594 | 0.0884 | 0.5552 |
| 2024-07-31 | 10052 | 378 | 0.0376 | 0.7752 | 0.1794 | 0.0932 | 0.5529 |
| 2024-08-31 | 10410 | 416 | 0.04 | 0.767 | 0.1535 | 0.0966 | 0.5649 |
| 2024-09-30 | 10862 | 412 | 0.0379 | 0.7635 | 0.1496 | 0.0961 | 0.4976 |
| 2024-10-31 | 11366 | 410 | 0.0361 | 0.7643 | 0.171 | 0.0928 | 0.4707 |

## Rolling-origin walk-forward backtest (test-period months)

- Folds: 7; mean ROC-AUC 0.799; mean PR-AUC 0.1978; mean Brier 0.0339; mean precision 0.0991; mean recall 0.6222
- Method: Walk-forward retraining on expanding observed history with a 61-day embargo before each test month; each fold uses a fresh clone of the selected pipeline and the fixed validation-derived decision threshold.

| Fold snapshot | Train rows | Test rows | ROC-AUC | PR-AUC | Brier | Precision | Recall |
|---|---|---|---|---|---|---|---|
| 2024-04-30 | 60571 | 8837 | 0.7958 | 0.2085 | 0.0374 | 0.1086 | 0.6021 |
| 2024-05-31 | 68897 | 9297 | 0.7854 | 0.1785 | 0.0359 | 0.1009 | 0.5979 |
| 2024-06-30 | 77734 | 9682 | 0.799 | 0.1929 | 0.0314 | 0.0876 | 0.657 |
| 2024-07-31 | 87031 | 10052 | 0.7996 | 0.2061 | 0.0328 | 0.0925 | 0.6481 |
| 2024-08-31 | 96713 | 10410 | 0.8025 | 0.1928 | 0.0352 | 0.0999 | 0.6779 |
| 2024-09-30 | 106765 | 10862 | 0.8081 | 0.1989 | 0.0333 | 0.1034 | 0.6165 |
| 2024-10-31 | 117175 | 11366 | 0.8025 | 0.2068 | 0.0315 | 0.1007 | 0.5561 |

## Calibration (test, quantile bins)

| Mean predicted | Observed churn rate |
|---|---|
| 0.0005 | 0.0 |
| 0.0006 | 0.0 |
| 0.0116 | 0.0133 |
| 0.0275 | 0.0326 |
| 0.0349 | 0.0387 |
| 0.0443 | 0.0473 |
| 0.0609 | 0.0613 |
| 0.1166 | 0.1144 |

## Reproducibility

- Random seed: 42; library versions: `{"python": "3.14.3", "scikit_learn": "1.10.0", "numpy": "2.5.5", "pandas": "3.1.2"}`
- Artifacts: `models\model.joblib` and `models\metadata.json` (git-ignored generated files).
- Dataset fingerprint: `c9cd6ff7db2db7c781220a224c2b381ee18cd560a8c38fb3543893aae17f1884`

## Limitations

- All data is synthetic; metrics show the pipeline can recover the simulated signal and are not evidence of real-world performance.
- Monthly test metrics are based on a limited number of snapshot dates and overlapping 60-day label windows; they show direction, not statistical certainty.
- Threshold costs are illustrative assumptions; replace them with real Customer Success capacity and cost data.
- Predictions are decision support, not causal estimates; retention outreach impact is not estimated here.

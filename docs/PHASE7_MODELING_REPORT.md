# Phase 7 - Churn Model Training and Evaluation Report

**Generated:** 2026-12-17T00:34:45.941599+00:00  
**Selected model:** `hist_gradient_boosting` (selected on validation PR-AUC)  
**Dataset:** insightflow_20230101_20241231_seed42_d926f72a (id=1, fingerprint `c9cd6ff7db2db7c7...`)  
**Decision threshold (validation, cost-optimal):** 0.047506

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
| logistic_regression | 0.7888 | 0.1289 | 0.7803 | 0.1151 | 0.0354 |
| hist_gradient_boosting | 0.9564 | 0.6488 | 0.7476 | 0.1193 | 0.0357 |

## Selected model at the validation-derived decision threshold

| Split | Rows | Churn rate | ROC-AUC | PR-AUC | Precision | Recall | F1 |
|---|---|---|---|---|---|---|---|
| validation | 33807 | 0.0383 | 0.7476 | 0.1193 | 0.0877 | 0.4807 | 0.1484 |
| test (evaluated once) | 70506 | 0.0384 | 0.7484 | 0.1357 | 0.087 | 0.4399 | 0.1453 |

Validation confusion matrix at threshold 0.047506: `{"true_negative": 26034, "false_positive": 6477, "false_negative": 673, "true_positive": 623}`  
Test confusion matrix at the same threshold: `{"true_negative": 55294, "false_positive": 12502, "false_negative": 1518, "true_positive": 1192}`  
Test Brier score: 0.0355

### Threshold policy (validation-derived)

- Decision threshold (minimizes C_FN x FN + C_FP x FP): **0.047506**
- Cost-optimal validation expected cost: $2,586,750, precision 0.0877, recall 0.4807, contact rate 21.0%
- Capacity reference threshold (top 5% on validation): 0.112071
- Risk bands: low < 0.041321 <= medium < 0.047506 <= high

## Temporal stability on test months (threshold applied)

| Snapshot | Rows | Positives | Churn rate | ROC-AUC | PR-AUC | Precision | Recall |
|---|---|---|---|---|---|---|---|
| 2024-04-30 | 8837 | 377 | 0.0427 | 0.7427 | 0.1512 | 0.0914 | 0.435 |
| 2024-05-31 | 9297 | 373 | 0.0401 | 0.741 | 0.114 | 0.0843 | 0.4102 |
| 2024-06-30 | 9682 | 344 | 0.0355 | 0.753 | 0.1299 | 0.0837 | 0.4855 |
| 2024-07-31 | 10052 | 378 | 0.0376 | 0.755 | 0.1548 | 0.0863 | 0.4656 |
| 2024-08-31 | 10410 | 416 | 0.04 | 0.7432 | 0.1314 | 0.084 | 0.4279 |
| 2024-09-30 | 10862 | 412 | 0.0379 | 0.7532 | 0.1306 | 0.0925 | 0.4369 |
| 2024-10-31 | 11366 | 410 | 0.0361 | 0.7501 | 0.1416 | 0.0877 | 0.4244 |

## Calibration (test, quantile bins)

| Mean predicted | Observed churn rate |
|---|---|
| 0.0001 | 0.0 |
| 0.0001 | 0.0 |
| 0.0041 | 0.0146 |
| 0.013 | 0.0342 |
| 0.0207 | 0.0432 |
| 0.0313 | 0.0519 |
| 0.0498 | 0.0616 |
| 0.1237 | 0.1021 |

## Reproducibility

- Random seed: 42; library versions: `{"python": "3.14.3", "scikit_learn": "1.10.0", "numpy": "2.5.5", "pandas": "3.1.2"}`
- Artifacts: `models\model.joblib` and `models\metadata.json` (git-ignored generated files).
- Dataset fingerprint: `c9cd6ff7db2db7c781220a224c2b381ee18cd560a8c38fb3543893aae17f1884`

## Limitations

- All data is synthetic; metrics show the pipeline can recover the simulated signal and are not evidence of real-world performance.
- Monthly test metrics are based on a limited number of snapshot dates and overlapping 60-day label windows; they show direction, not statistical certainty.
- Threshold costs are illustrative assumptions; replace them with real Customer Success capacity and cost data.
- Predictions are decision support, not causal estimates; retention outreach impact is not estimated here.

# Glossary

- **Account:** a business customer organization using InsightFlow.
- **Churn:** effective termination of the relevant subscription/account relationship under the agreed business definition (final subscription period ends with no renewal).
- **Cancellation request:** customer asks to cancel; may precede effective churn and may be revoked. Not churn by itself.
- **Effective churn date:** `end_date` of the final subscription period (exclusive); service is active through the previous day and inactive from this date (00:00 UTC).
- **Reactivation:** a previously churned account resumes service through a new subscription linked to the churned subscription; historical churn is retained.
- **MRR:** Monthly Recurring Revenue, normalized monthly recurring subscription revenue.
- **Snapshot:** point-in-time account record containing only information available at its reference date.
- **Feature:** input variable used by a predictive model.
- **Label / target:** outcome the model is trained to predict.
- **Prediction horizon:** future period over which the outcome is predicted; here 60 days.
- **Right censoring:** future outcome cannot be observed for the full required period.
- **Data leakage:** use of information unavailable at prediction time, often including future outcome information.
- **Temporal split:** train/validation/test partition based on time rather than random row sampling.
- **SHAP:** method for explaining feature contributions to a model prediction; not causal proof.
- **Synthetic data:** artificially generated records, not actual customer records.

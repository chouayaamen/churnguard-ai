# ChurnGuard AI — Project Specification

## 1. Executive summary

ChurnGuard AI is an intelligent customer churn prediction and retention intelligence platform for a fictional B2B SaaS company named **InsightFlow**. InsightFlow provides a Business Intelligence platform that allows business customers to connect data sources, build interactive dashboards, generate automated reports, monitor KPIs, collaborate with teams, and analyze business performance.

ChurnGuard AI aims to identify business accounts at risk of subscription cancellation, estimate their churn probability over a future 60-day horizon, explain the factors behind the risk, and help Customer Success teams prioritize retention actions.

The project is intended as a substantial professional portfolio project demonstrating data engineering, machine learning, explainability, backend/API development, analytics, and software engineering.

## 2. Business context

### Fictional company: InsightFlow

A B2B SaaS Business Intelligence and analytics platform serving:
- startups;
- small businesses;
- medium-sized businesses;
- large enterprises.

### Subscription plans

- Starter
- Professional
- Enterprise

Each plan may be billed monthly or annually. Plan prices, limits, and feature availability should be configurable rather than hard-coded throughout the application.

### Main business problem

Customer churn reduces recurring revenue and creates uncertainty for subscription businesses. InsightFlow wants to detect accounts whose behavior and account context suggest an elevated risk of effective subscription cancellation.

The system is decision support, not an automatic cancellation or customer-contact system.

## 3. Product objectives

1. Understand customer/account behavior over time.
2. Predict account-level churn within 60 days after a reference snapshot.
3. Rank accounts by risk and support prioritization.
4. Explain important global and account-level risk drivers.
5. Segment accounts by behavioral patterns.
6. Support hypothetical retention scenario analysis.
7. Provide reproducible data and model pipelines.

## 4. Users and use cases

### Customer Success Manager
- View high-risk accounts.
- Understand why an account is at risk.
- Prioritize accounts using risk and account value.
- Review historical engagement and support signals.

### Business / Revenue Manager
- Monitor churn rate, MRR, plan mix, and trends.
- Compare risk across customer segments.
- Estimate revenue exposure.

### Data Scientist / ML Engineer
- Inspect dataset versions and feature definitions.
- Train and evaluate models.
- Compare model versions and thresholds.
- Review explanations and drift indicators.

## 5. Prediction definition

### Unit of prediction
One business customer account (`account_id`) at one monthly reference date (`snapshot_date`).

### Target
For an account that is active at the snapshot date:

`churn_within_60d = 1` if its subscription reaches the defined effective churn state during the 60 calendar days immediately after the snapshot date.

`churn_within_60d = 0` if it remains eligible and observable for the complete 60-day future window and no effective churn occurs in that window.

If the full future window cannot be observed, the label is censored/unknown, not zero.

### Important event distinctions
- Cancellation request: customer requests cancellation.
- Effective churn: service/subscription is actually terminated under the business definition.
- Downgrade: plan becomes less expensive; not churn by itself.
- Upgrade: plan becomes more expensive; not churn.
- Renewal: continuation of subscription.
- Expiration: end of a term; whether it counts as churn depends on effective service status.
- Reactivation: previously churned account resumes service; retain the historical churn event and record reactivation separately.

The business definition must be finalized before label code is written.

## 6. Data strategy

Target dataset:
- 15,000 business accounts.
- 24 months of longitudinal history.
- Daily behavioral and operational events.
- Monthly account-level snapshots.

Hybrid strategy:
- Generate the primary longitudinal B2B SaaS dataset synthetically using Python, Faker, and NumPy.
- Use public datasets and research as schema/distribution/methodology references where appropriate.
- A public benchmark from a different domain (e.g. telecom) must remain a separate benchmark, not be naively merged into the SaaS data.
- Record provenance for every source.
- Explicitly disclose that generated records are synthetic.

The exact public datasets and any row-level integration are still to be decided. Do not assume that a dataset described as SaaS is real-world data; verify its provenance.

## 7. Analytical scope

### Customer analytics
- Total accounts and active accounts.
- Churn rate over time.
- MRR and plan distribution.
- Account tenure and engagement trends.
- Support and payment patterns.

### Churn prediction
- Probability of churn within 60 days.
- Risk bands (low/medium/high) based on validated thresholds.
- Ranked account list.
- Segment and plan-level risk analysis.

### Explainable AI
- Global feature importance.
- Local/account-level explanations.
- SHAP where appropriate.
- Clear distinction between association and causation.

### Customer segmentation
- Explore behavioral segments using clustering if it adds value.
- Compare churn outcomes across segments.
- Do not force clustering into the product if it does not produce useful business insight.

### Retention intelligence
- Prioritize accounts by risk and value.
- Provide hypothetical intervention scenarios.
- Any estimated revenue saved must be clearly marked as a simulation, not a causal estimate, unless valid intervention-effect data becomes available.

## 8. Non-functional requirements

- Reproducible data generation and model training.
- Clear separation of source, core, analytical, and ML data.
- Data validation and automated tests.
- No target leakage.
- Chronological validation and test.
- Secure handling of credentials.
- Documented setup and deployment.
- Explainable outputs for business users.
- Reasonable performance for the target dataset scale.

## 9. Proposed deliverables

1. Documented relational database schema and migrations.
2. Synthetic data generation pipeline.
3. Data quality validation suite.
4. PostgreSQL database with reproducible loading.
5. Monthly snapshot and label generation pipelines.
6. Feature engineering pipeline.
7. Exploratory data analysis and data quality report.
8. Baseline and advanced ML models.
9. Model evaluation and explainability report.
10. Prediction API.
11. Dashboard for business users.
12. Tests, documentation, and deployment instructions.
13. LinkedIn-ready project summary and architecture visuals.

## 10. Success criteria

- Data can be regenerated from a fixed seed.
- Foreign-key and business-rule validations pass.
- Snapshots can be rebuilt from source data.
- Labels correctly handle 60-day windows and censoring.
- Feature generation uses only data available at snapshot time.
- Chronological evaluation is reproducible.
- Model performance is assessed with appropriate metrics and business context.
- Account-level explanations are understandable.
- Application setup is documented and repeatable.

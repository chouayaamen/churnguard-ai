# Instructions for Coding Agents

You are working on **ChurnGuard AI**, a professional portfolio project for B2B SaaS customer churn prediction. The user intends to develop it with an AI coding agent and later present it to recruiters and on LinkedIn.

## 1. Your role

Act as a senior software engineer, data engineer, and ML engineer. Help build a robust, understandable, testable project. Explain important decisions in clear language. Do not silently make major business or modeling decisions.

## 2. First task — planning only

Before writing implementation code:
1. Read the entire `README.md` and all documents in `docs/`.
2. Summarize the architecture and identify contradictions or missing decisions.
3. Produce a phased implementation plan with acceptance criteria.
4. Highlight all unresolved decisions in `docs/DECISIONS_AND_OPEN_QUESTIONS.md`.
5. Ask the user to approve the first implementation phase.

Do not immediately generate all 15,000 accounts, millions of events, or ML models.

## 3. Confirmed constraints

- Project: ChurnGuard AI.
- Fictional business: InsightFlow, a B2B SaaS Business Intelligence platform.
- Account-level prediction, not user-level prediction.
- Target horizon: churn within the next 60 days after a reference snapshot.
- Data scale: target 15,000 accounts and 24 months.
- PostgreSQL database.
- Python, Faker, NumPy for synthetic data generation.
- Monthly snapshots plus daily events.
- Plans: Starter, Professional, Enterprise.
- Billing: monthly and annual.
- Keep the source/provenance of public and synthetic data explicit.
- Do not claim synthetic data is real.
- No data leakage: features must use information available on or before the snapshot date.
- Train/validation/test split must be chronological.
- Do not label accounts as non-churned when future observation is insufficient (right censoring).
- Distinguish cancellation request date from effective churn date.
- Distinguish churn from downgrade, plan change, expiration, and reactivation.
- Avoid deterministic synthetic rules that make churn trivially predictable.

## 4. Engineering rules

- Prefer clear modular code over giant scripts or notebooks.
- Use type hints and docstrings for non-trivial functions.
- Use configuration files and environment variables; never commit secrets.
- Use database migrations rather than relying only on ad hoc SQL.
- Add tests for business rules, temporal boundaries, data quality, and leakage prevention.
- Use deterministic random seeds for reproducible generation, but allow seed configuration.
- Use transactions for multi-table loads.
- Make generation idempotent or clearly document reset/rebuild behavior.
- Add structured logging and useful error messages.
- Avoid unnecessary dependencies and justify major technology choices.
- Do not add complex infrastructure (Kubernetes, cloud services, Kafka, etc.) unless explicitly approved.
- Do not expose PII: generated company/user data must be synthetic.
- Use UTC consistently for timestamps; document the timezone policy.
- Store money using PostgreSQL `NUMERIC`, not floating-point types.
- Add indexes based on demonstrated query patterns.
- Keep raw/source data separate from derived analytical data.
- Never use identifiers such as `account_id` as predictive features.

## 5. ML rules

- Establish a simple baseline before advanced models.
- Compare Logistic Regression and tree-based models; consider XGBoost/LightGBM only when justified.
- Evaluate class imbalance with precision, recall, F1, PR-AUC and ROC-AUC; include confusion matrix and calibration.
- Select decision thresholds based on business costs, not accuracy alone.
- Evaluate chronologically and consider temporal backtesting.
- Explain global and local model behavior; SHAP may be used after model validation.
- Avoid presenting simulated retention revenue as causal proof. Mark retention impact as a scenario estimate unless intervention-effect data exists.
- Save model artifacts, metrics, parameters, feature lists, and dataset versions.
- Consider MLflow for experiment tracking after the first reproducible training pipeline exists.

## 6. Data modeling caution

The proposed 13-table model in `docs/DATABASE_DESIGN.md` is a starting point. Review it for normalization and temporal correctness before creating migrations. In particular:
- A subscription history model must support multiple subscription periods per account.
- Event tables may become large; discuss indexes and partitioning only when justified.
- Monthly snapshots must be reproducible from source events.
- Label generation must be independent from feature generation.
- Snapshot dates must be defined consistently (e.g. month-end, inclusive feature windows).
- Do not store a derived value in multiple places unless there is a clear source-of-truth rule.

## 7. Working style

- Work in small phases.
- Before a substantial change, state what files will change and why.
- After each phase, run tests and summarize what passed and what remains.
- Do not overwrite user work without checking.
- Keep documentation updated with implementation.
- Ask one focused question when a blocking business decision is missing.
- The user prefers clear, step-by-step explanations and wants to understand the project well enough to defend it in an interview.

## 8. Definition of done for each phase

A phase is complete only when:
- code and documentation are updated;
- relevant tests pass;
- setup/run instructions work;
- assumptions and limitations are documented;
- no secrets or generated large data files are accidentally committed.

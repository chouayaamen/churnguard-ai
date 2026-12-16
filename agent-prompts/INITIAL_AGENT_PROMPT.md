# Initial Prompt for OpenCode / Claude Code / Codex

You are joining an existing project specification for ChurnGuard AI. Read `AGENTS.md`, `README.md`, and every file under `docs/` before proposing code.

I want you to act as a senior data engineer and ML engineer. Do not start coding immediately.

First deliver:
1. A concise summary of the project and its prediction target.
2. A review of the proposed database model, pointing out normalization or temporal modeling problems.
3. A list of unresolved business decisions that must be answered before migrations.
4. A recommended final ERD (Mermaid is acceptable).
5. A phased implementation plan with files to create and acceptance criteria for Phase 1.
6. A proposed small-scale data-volume estimate for 15,000 accounts, 24 months, monthly snapshots, and daily events.

Important constraints:
- Account-level churn prediction.
- Effective churn within 60 days after a monthly snapshot.
- PostgreSQL.
- Python + Faker + NumPy.
- Monthly snapshots plus daily events.
- No target leakage.
- Right-censored labels must not be treated as negatives.
- Chronological model evaluation.
- Synthetic data must be clearly disclosed and must not use a trivial deterministic churn rule.

The user prefers step-by-step work and wants to understand the design. Ask only the most important blocking question(s). Wait for approval before implementing Phase 1.

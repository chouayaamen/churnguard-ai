# ChurnGuard AI — React Frontend

Premium fintech analytics UI for InsightFlow: **Revenue Command Center**, **Accounts / Account 360**, and **Model Lab**.

## Stack

- Vite + React + TypeScript
- Tailwind CSS v4
- Recharts, TanStack Query, React Router, lucide-react
- Inter Variable + JetBrains Mono Variable (bundled via Fontsource)

## Run locally

1. Start the FastAPI backend from the repository root on port 8000:

   ```powershell
   uv run uvicorn churnguard.api.main:app --port 8000
   ```

2. In this `frontend/` folder:

   ```powershell
   npm install
   npm run dev
   ```

3. Open http://localhost:5173.

The API base URL defaults to `http://127.0.0.1:8000`. Override it with `VITE_API_BASE_URL` in `frontend/.env` (see `.env.example`).

## Build / typecheck

```powershell
npm run typecheck
npm run build
npm run preview
```

## Routes

| Route | Audience | Purpose |
|---|---|---|
| `/` | Revenue Manager / leadership | KPIs, MRR-at-risk trend, renewal calendar, risk × value matrix, segment breakdowns, Scenario Lab |
| `/accounts` | Customer Success / analysis | Searchable/filterable ranked account table, priority heuristic, risk delta, top driver, CSV export |
| `/accounts/:accountId` | Account deep dive | Account 360: risk trend, engagement & billing signals, driver breakdown, plain-English summary, heuristic playbook |
| `/model` | Recruiter / Data Scientist | Model comparison, calibration, monthly stability, Threshold Lab, SHAP & occlusion explanations, segmentation, data lineage, limitations |

## Docker

The full stack is available from the repository root:

```powershell
docker compose up -d --build api frontend
```

Frontend: http://localhost:3000 · API docs: http://localhost:8000/docs. The frontend calls the API at `VITE_API_BASE_URL` (default `http://localhost:8000`, set as a Docker build arg in `docker-compose.yml`).

All data is synthetic; scores and explanations describe model associations, not causal effects.

# Hosting Averta for free

**Current live deployment:** [https://averta-demo.onrender.com](https://averta-demo.onrender.com) (Render free web service, manually created as `averta-demo` with Dockerfile `./Dockerfile.deploy`).

The hosted demo is a **single read-only container**: FastAPI serves the JSON API, interactive
`/docs`, and the built React SPA on the same origin. It needs **no database**, **no secrets**, and
**no CORS configuration**, and uses the committed synthetic snapshot in `deploy/demo_artifacts/`
(~9 MB). All data is synthetic.

## What is in the repository for deployment

| File | Purpose |
|---|---|
| `Dockerfile.deploy` | Multi-stage build: `node:24-alpine` builds the SPA (`VITE_API_BASE_URL=same-origin`), then the Python/uv runtime copies the API source, demo artifacts, and `frontend/dist`. Listens on `${PORT:-7860}`. |
| `.dockerignore` | Keeps the build context small (excludes local `.venv`, `node_modules`, local generated data, tests, docs). |
| `render.yaml` | Render Blueprint for a free Docker web service named `averta-retention-demo` with `/health` check and artifact path env vars. |
| `deploy/demo_artifacts/` | Read-only synthetic demo snapshot: scored accounts/history, manifest/EDA, validation/test splits, precomputed `threshold_scores.parquet`, model bundle, modeling + explainability reports. See its README for provenance. |
| `src/churnguard/api/main.py` | Same-origin support: when `AVERTA_STATIC_DIR` contains `index.html`, FastAPI serves `/assets` and static files, returns the SPA shell for browser navigations (`Accept: text/html`) to `/`, `/accounts`, `/accounts/{id}`, `/cohorts`, `/model` — even where an API route shares the path — while JSON fetches (`Accept: application/json`) keep hitting the API. |
| `frontend/src/lib/api.ts` | `VITE_API_BASE_URL=same-origin` makes API and docs links relative to the page origin. Local dev still defaults to `http://127.0.0.1:8000`. |

## Option 1 — Render (free Blueprint, recommended)

1. Make sure the GitHub repository is up to date (`chouayaamen/churnguard-ai`, branch `main`).
2. Sign in at [render.com](https://render.com) with GitHub (no CLI needed).
3. Dashboard → **New +** → **Blueprint** → select the repository → **Connect**.
4. Render reads `render.yaml` and proposes one free Docker web service,
   `averta-retention-demo`. Click **Apply**.
5. Wait for the first build (~3–6 minutes: npm install/build, Python dependency install, image
   assembly). The service URL appears in the dashboard, typically
   `https://averta-retention-demo.onrender.com` (Render may add a suffix if the name is taken).
6. Verify:
   - `GET https://<your-url>/health` returns `{"status":"ok",...}`
   - `GET https://<your-url>/docs` shows the Averta API docs
   - `https://<your-url>/` loads the Revenue Command Center, `/cohorts` the cohort heatmap, and
     `/model` the Model Lab.

**Free-tier behavior**

- Free web services **sleep after ~15 minutes of inactivity**. The first visit after sleeping
  takes roughly 30–60 seconds to wake. The UI retries transient network errors twice; if a card
  still shows “Cannot reach the Averta API…”, click **Retry** once the service is awake.
- 512 MB RAM. The API is optimized for this: precomputed Threshold Lab scores, lazy artifact
  loading, lightweight account lookup, slim cohort/drift projections, and serialized + cached
  analytics handlers so a page's concurrent requests cannot stack memory spikes (repeat visits
  are near-instant). The first load of a page on the 0.1 CPU instance can take several seconds.
- Free instance hours and plan rules change over time — confirm the current limits in Render.
- Every push to `main` redeploys automatically (`autoDeploy: true`).

**Updating the demo data**

After regenerating artifacts locally (see `deploy/demo_artifacts/README.md`), copy the refreshed
files into `deploy/demo_artifacts/`, commit, and push. Render rebuilds the image from the new
snapshot.


### Enabling live AI on the hosted demo

Ask Averta works without any secrets using deterministic demo templates. To enable live Gateway
answers, open the Render service → **Environment** and add:

- `THESYS_API_KEY` — your Thesys API key (generate with `npx @openuidev/cli@latest generate-api-key` or at console.thesys.dev; never commit it)
- `OPENUI_MODEL` — `google/gemini-4-hydrogen-free` (free model)

Save; Render restarts and `/assistant` switches to **Live AI · model**. The public
`/assistant/status` endpoint only reports configured/provider/model metadata, never the key.
Streaming uses `POST /assistant/ask/stream` (SSE) with the Gateway config prompt and bounded
prior-turn history. See `docs/OPENUI.md` for details, rate limits, and guardrails.

## Local Docker test (same image as production)

```powershell
docker build -f Dockerfile.deploy -t averta-demo .
docker run --rm -p 7860:7860 averta-demo
```

Open http://localhost:7860 (API docs at http://localhost:7860/docs). To confirm the same-origin
routing:

```powershell
curl.exe http://localhost:7860/health
curl.exe -H "Accept: text/html" http://localhost:7860/accounts   # SPA shell (HTML)
curl.exe -H "Accept: application/json" "http://localhost:7860/accounts?limit=2"  # JSON API
```

## Option 2 — Other free Docker hosts

`Dockerfile.deploy` is portable to any container host. It reads `PORT` (default `7860`) and exposes
`/health` for probes.

- **Hugging Face Spaces (Docker, free CPU Basic — 16 GB RAM, no card, sleeps only after ~48 h
  idle):** create a public Docker Space, push this repository's deploy files with
  `Dockerfile.deploy` renamed to `Dockerfile` at the Space root (keep `src/`, `frontend/`,
  `pyproject.toml`, `uv.lock`, `deploy/demo_artifacts/`), and give the Space `README.md` this
  front matter:
  ```yaml
  ---
  title: Averta
  emoji: 📊
  colorFrom: teal
  colorTo: indigo
  sdk: docker
  app_port: 7860
  ---
  ```
- **Railway / Koyeb / Fly.io / Google Cloud Run / a VPS:** point the platform at
  `Dockerfile.deploy` with a 512 MB+ instance and container port `7860` (or let the platform set
  `PORT`). Check each provider's current free-tier rules and card requirements.

## Option 3 — Split frontend and API hosting

The app also works with separate hosts (for example a static host for the SPA and a Docker host
for the API):

1. Build the frontend with `VITE_API_BASE_URL=https://<your-api-host>`.
2. Deploy the API with `AVERTA_STATIC_DIR` unset and
   `CHURN_GUARD_CORS_ORIGINS=https://<your-frontend-host>`.
3. Add an SPA fallback on the static host (`/* /index.html 200`) and include the API runtime
   artifacts in its image.

The single-container option above avoids CORS and cold-start mismatch between two free services,
so it is the recommended path.

## Environment variables in the deploy image

| Variable | Value in `Dockerfile.deploy` | Purpose |
|---|---|---|
| `PORT` | injected by host (default `7860`) | Uvicorn listen port |
| `AVERTA_STATIC_DIR` | `/app/frontend/dist` | Built SPA directory; same-origin serving is enabled when `index.html` exists |
| `CHURN_GUARD_SCORED_PATH` | `/app/data/processed/scored_accounts.parquet` | Latest scored accounts |
| `CHURN_GUARD_MODEL_PATH` | `/app/models/model.joblib` | Model bundle |
| `CHURN_GUARD_DATASET_DIR` | `/app/data/processed` | History, splits, manifest, EDA |
| `CHURN_GUARD_MODELING_REPORT` | `/app/reports/modeling_report.json` | Model Lab Performance tab |
| `CHURN_GUARD_EXPLAINABILITY_REPORT` | `/app/reports/explainability_report.json` | Model Lab Explainability tab |
| `THESYS_API_KEY` (optional) | not set | Enables live AI answers for Ask Averta (`/assistant`) through OpenUI Gateway (`https://api.thesys.dev/v1`). Create a key with `npx @openuidev/cli@latest generate-api-key` or at console.thesys.dev. Without it, Ask Averta serves deterministic demo templates from real analytics data. |
| `OPENUI_MODEL` (optional) | `google/gemini-4-hydrogen-free` | OpenUI Gateway model id; starts on a free model. |
| `AVERTA_LLM_API_KEY`, `AVERTA_LLM_BASE_URL`, `AVERTA_LLM_MODEL` (optional, advanced) | not set | Call a different OpenAI-compatible endpoint instead of OpenUI Gateway. |

No database URL, `.env`, API key, or credential is required by the hosted demo.

## Troubleshooting

- **`/health` works but `/` returns 404 or JSON:** `AVERTA_STATIC_DIR` does not point to a
  directory containing `index.html`. In the deploy image it must be `/app/frontend/dist`.
- **Opening `/accounts` directly in the browser returns JSON:** the request did not send
  `Accept: text/html` (normal browser navigation does; some API clients do not). Use the SPA URL
  in a browser, or request `/accounts?limit=5` with `Accept: application/json` from a client.
- **First load is slow:** free hosts sleep when idle; wait for the cold start and press Retry.
- **Build fails during `npm ci`:** confirm `frontend/package-lock.json` is committed and that the
  build context includes `frontend/` (the root `.dockerignore` excludes only `node_modules`/`dist`).
- **Out-of-memory on a small instance:** the service starts around 250–350 MB RSS with the full
  history; use a 512 MB+ instance and avoid concurrent heavy calls on a free plan.

## Redesign routing note (Signal frontend, 2026-12)

The single-container deploy (Dockerfile.deploy / render.yaml) is unchanged: FastAPI serves the built SPA and API from one origin. The marketing site is served at `/`, the workspace at `/app`, and `/docs` / `/redoc` remain at root. Legacy HTML navigations redirect to `/app/...`; no new environment variables or secrets are required. Render sleep behavior is unchanged; the marketing home is part of the initial bundle for fast first paint.

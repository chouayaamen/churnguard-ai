# Ask Averta — OpenUI generative-UI assistant

**Route:** `/assistant` (sidebar: **Ask Averta**) · **API:** `GET /assistant/status`, `POST /assistant/ask`

Ask Averta is a generative-UI analyst built with [OpenUI](https://www.openui.com/) (the open
standard + React renderer for LLM-generated interfaces). You ask a question in plain English about
the synthetic InsightFlow portfolio; the answer is returned as **OpenUI Lang** and rendered by
`@openuidev/react-lang` using an allowlisted Averta component library — interactive KPI tiles,
tables, charts, account cards, callouts, and follow-up buttons instead of a wall of text.

> OpenUI does **not** restyle the existing dashboards. The Revenue Command Center, Accounts,
> Cohorts, and Model Lab remain deterministic pages; Ask Averta is an additional AI surface that
> composes those analytics into new layouts per question.

## How it works

```
Question
   │
   ▼
FastAPI  POST /assistant/ask
   │  1. RiskService methods (cached, deterministic, synthetic data)
   │  2. build_context(question) → compact JSON (portfolio, segments, movers,
   │     monthly history, cohorts, model metrics, Threshold Lab, drift,
   │     explainability, and full details for any mentioned account IDs)
   │  3. System prompt = generated OpenUI spec (assistant_prompt.txt) + rules/examples
   │  4. OpenAI-compatible Chat Completions call
   ▼
OpenUI Lang program ("root = Stack([...])" …)
   ▼
React <Renderer library={avertaLibrary} response={answer} />
   │  → KpiRow, DataTable, BarChart, TrendChart, RiskAccounts, Callout, FollowUps, …
   ▼
Interactive answer in the conversation (links to Account 360, follow-up questions)
```

### Grounding and guardrails

- **Numbers come from the API, not the model.** The model receives a compact JSON context built
  from the same `RiskService` analytics used by the dashboard (which are cached and read-only). It
  is instructed to use only those values and never invent accounts or metrics.
- **Allowlisted components only.** The model can only emit components from
  `frontend/src/lib/openuiLibrary.tsx`; it cannot inject raw HTML, scripts, or arbitrary links.
  Account links are generated from a numeric `account_id` prop via React Router `<Link>`.
- **No writes, no SQL, no secrets.** The assistant cannot modify data, call arbitrary tools, or
  access environment variables. The API key lives only on the server.
- **Rate limiting & size limits.** Questions are capped at 600 characters, the output at 1,600
  tokens, and requests to 12/minute per visitor IP (in-process sliding window). Cached analytics
  handlers and a single lock keep memory low on small instances.
- **Honest framing.** The prompt forbids causal claims, requires the synthetic-data caveat where
  relevant, and every answer is shown with a disclaimer. Demo templates use the same rules.
- **Non-streaming (v1).** The whole OpenUI Lang program is returned in one JSON response and then
  rendered. `@openuidev/react-lang` supports streaming as a future enhancement.

## Component library (`frontend/src/lib/openuiLibrary.tsx`)

| Component | Purpose |
|---|---|
| `Stack` (root) | Ordered container of blocks (root of every program) |
| `Heading` | Answer title + optional subtitle |
| `TextBlock` | Short plain-text analyst paragraph |
| `KpiRow` | 1–5 KPI tiles (label, formatted value, optional sub/tone) |
| `DataTable` | Compact table (columns, rows, optional title/note) |
| `BarChart` | Horizontal bars for category comparisons (optional unit/tone) |
| `TrendChart` | Recharts line chart over ordered time points |
| `RiskAccounts` | Account rows with risk band, MRR, delta, driver, renewal + Account 360 links |
| `Callout` | `info` / `warning` / `caveat` box |
| `FollowUps` | 1–4 follow-up buttons that send the next question (`@ToAssistant`) |

All components use Averta's Tailwind design tokens, so they follow light/dark mode automatically.

### Regenerating the system prompt

The OpenUI CLI serializes the component library into the prompt that teaches the model OpenUI
Lang, our component signatures, component-group notes, and syntax examples:

```powershell
cd frontend
npm run openui:prompt
# equivalent to:
# openui generate src/lib/openuiLibrary.tsx --out ../src/churnguard/api/assistant_prompt.txt --no-interactive --no-telemetry
```

This writes `src/churnguard/api/assistant_prompt.txt` (loaded by the backend at request time) and
`assistant_prompt.spec.json` (library spec, useful for debugging / future gateway integration).
Re-run it whenever the component library changes. The prompt examples are syntax-only
placeholders; the rules instruct the model never to reuse them.

## Model configuration

Live answers use any **OpenAI-compatible Chat Completions** endpoint. Configure the API server
environment (never commit real keys):

| Variable | Default / behavior |
|---|---|
| `AVERTA_LLM_API_KEY` | Server-side API key. Falls back to `THESYS_API_KEY`, then `OPENAI_API_KEY`. If none is set, Ask Averta stays in **demo-template mode** (no model call). |
| `AVERTA_LLM_BASE_URL` | Base URL including `/v1`. If unset: `https://api.thesys.dev/v1` when using `THESYS_API_KEY`, otherwise `https://api.openai.com/v1`. |
| `AVERTA_LLM_MODEL` | Model name. If unset: `openai/gpt-6.2-sol` for the OpenUI Gateway base URL, otherwise `gpt-4.1-mini`. |

Examples:

- **OpenUI Gateway (Thesys):** sign in at `console.thesys.dev`, create a key, set
  `AVERTA_LLM_API_KEY` (or `THESYS_API_KEY`). Defaults point at `https://api.thesys.dev/v1` and
  `openai/gpt-6.2-sol`.
- **OpenAI (or compatible):** set `AVERTA_LLM_API_KEY` and optionally
  `AVERTA_LLM_BASE_URL=https://api.openai.com/v1`, `AVERTA_LLM_MODEL=gpt-4.1-mini`.
- **Render (hosted demo):** add `AVERTA_LLM_API_KEY` in the service's **Environment** settings
  (and optionally the base URL / model); Render restarts the service with the new secret. Without
  a key the hosted demo remains fully usable with deterministic demo templates.

`GET /assistant/status` returns safe metadata only (`configured`, `provider`, `model`,
`suggested_questions`, `disclaimer`, `setup_hint`) — never the key. The page shows a “Demo
templates · no API key” badge and setup hint when unconfigured.

### Demo templates (no key required)

When no key is configured — or when the client sends `demo: true` — the backend builds an OpenUI
Lang answer deterministically from the real analytics data in Python (`assistant.py`). The
template is chosen by keywords in the question (segments/plan, risk movers, model performance,
thresholds, cohorts, a specific account ID, or a portfolio overview). This keeps the renderer,
tests, local development, and the free hosted demo usable without secrets or model spend, and it
is clearly labelled in the UI (`Demo template · no model call`).

## API contract

`POST /assistant/ask`

```json
{ "question": "Which segments carry the most high-risk MRR?", "demo": false }
```

Response `200`:

```json
{
  "answer": "root = Stack([heading, summary, kpis, ...])\nheading = Heading(...)",
  "demo": false,
  "configured": true,
  "provider": "openui-gateway",
  "model": "openai/gpt-6.2-sol",
  "disclaimer": "AI-generated answer built from Averta's deterministic synthetic analytics. ..."
}
```

Errors use FastAPI `detail` strings: `422` invalid question length, `429` rate limit, `502`
provider/format failure, `503` live AI not configured (and no `demo` flag).

## Frontend UX

- Conversation thread with user bubbles and assistant cards; while waiting a skeleton + “Building
  interactive answer…” state is shown.
- OpenUI `<Renderer>` renders each answer; `onAction` handles `continue_conversation` (follow-up
  buttons send the next question) and `open_url` (internal paths navigate via React Router).
- Empty state + sidebar suggested questions, “How it works”, “Guardrails”, and (when
  unconfigured) a setup snippet showing the environment variables.
- Answers stay in local component state for the session (not persisted to a database).

## Testing

- Backend unit tests (in `tests/unit/test_ml_serving.py`):
  - status + demo answers for segments/model/account questions, validation errors, 503 when
    unconfigured;
  - mocked live LLM call verifying grounded context (portfolio, model, threshold lab, referenced
    account), provider/model resolution, and no demo flag;
  - response cleaning (code fences, prose, missing `root`).
- Browser smoke check (headless Edge + Playwright): suggested question renders KPI + chart + table
  via OpenUI, follow-up button triggers the risk-movers answer with Account 360 links, no console
  errors; dark mode verified.

## Limitations

- Synthetic data only; model output can still contain mistakes or omit nuance. Numbers are
  grounded, but natural-language framing is generated by an LLM when a key is configured.
- Demo templates are deterministic and keyword-routed, not conversational AI.
- Non-streaming; one question at a time in the UI; in-process rate limiter fits a single instance.
- No tool-calling/`Query()` protocol yet: the full context snapshot is sent with each question
  (~28 KB JSON / roughly 7k tokens including account details when an account is mentioned).
  Smaller context per question or model-driven tool calls would reduce cost and latency.
- The model provider must be OpenAI-compatible (Chat Completions). Anthropic/Gemini native APIs
  would need a compatible proxy or adapter.

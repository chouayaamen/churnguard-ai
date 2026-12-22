# Ask Averta — OpenUI generative-UI assistant

**Route:** `/app/assistant` (sidebar: **Ask Averta**) · **API:** `GET /assistant/status`, `POST /assistant/ask`, `POST /assistant/ask/stream`

Ask Averta is a generative-UI analyst built with [OpenUI](https://www.openui.com/) and set up with
the official OpenUI skill (`npx skills add thesysdev/skills`, installed under `.agents/skills/openui`).
You ask a question in plain English about the synthetic InsightFlow portfolio; the answer is
streamed back as **OpenUI Lang** and rendered live by `@openuidev/react-lang` using an allowlisted
Averta component library — interactive KPI tiles, tables, charts, account cards, callouts, and
follow-up buttons instead of a wall of text.

> OpenUI does **not** restyle the existing dashboards. The Revenue Command Center, Accounts,
> Cohorts, and Model Lab remain deterministic pages; Ask Averta is an additional AI surface that
> composes those analytics into new layouts per question.

## How it works

```
Question (+ last 3 prior turns, sent back as their OpenUI Lang)
   │
   ▼  POST /assistant/ask/stream   (or /assistant/ask for non-streaming JSON)
FastAPI
   │  1. RiskService methods (cached, deterministic, synthetic data)
   │  2. build_context(question) → compact JSON (portfolio, segments, movers,
   │     monthly history, cohorts, model metrics, Threshold Lab, drift,
   │     explainability, and full details for any mentioned account IDs)
   │  3. System prompt = OpenUI Gateway config block
   │     (]]>openui:config + library spec + promptOptions + app instructions),
   │     built from assistant_prompt.spec.json + assistant_prompt_options.json
   │  4. POST https://api.thesys.dev/v1/chat/completions  (stream: true)
   │     model = OPENUI_MODEL (free model by default), reasoning_effort=low
   ▼
OpenUI Gateway (validates / corrects OpenUI Lang against the library while streaming)
   │  SSE deltas → Averta SSE events: delta / done / error
   ▼
React <Renderer library={avertaLibrary} response={partialText} isStreaming={...} />
   │  → KpiRow, DataTable, BarChart, TrendChart, RiskAccounts, Callout, FollowUps, …
   ▼
Answer builds up live in the conversation (links to Account 360, follow-up questions)
```

### Inference: OpenUI Gateway

- **Endpoint:** `https://api.thesys.dev/v1` (`/chat/completions`, OpenAI-compatible).
- **Key:** `THESYS_API_KEY` on the server only — never committed, never sent to the browser.
  Create one with `npx @openuidev/cli@latest generate-api-key` or at
  https://console.thesys.dev/keys/create?from=agent.
- **Model:** `OPENUI_MODEL`, default **`google/gemini-4-hydrogen-free`** (a free model with limited
  quota — no credits needed). Switching models is a one-line change to `OPENUI_MODEL`; paid /
  frontier models need Gateway credits or your own provider key (BYOK), configured in the Thesys
  Console. See https://www.openui.com/cloud/gateway/models.
- **Gateway Autofix:** the request uses the Gateway (`cloud: true`) system prompt format
  (`]]>openui:config` + `chatLibrary` schema + `systemPromptOptions`) so Gateway validates and
  corrects streamed OpenUI Lang against the same component library the browser renders.
- `reasoning_effort: "low"` and `max_tokens: 4096` are sent because the free Gemini model is a
  reasoning model; low effort keeps latency (~7–12 s to first delta) and leaves room for the
  OpenUI Lang program.
- **Gateway errors** are surfaced to the user with the provider's `message` verbatim, plus a short
  hint for common types (rate/limit, free-allowance exhaustion, auth, billing, 5xx retry). Error
  chunks received inside a stream are relayed as SSE `error` events.
- **Advanced override:** setting `AVERTA_LLM_BASE_URL` + `AVERTA_LLM_API_KEY` (and optionally
  `AVERTA_LLM_MODEL`) calls a different OpenAI-compatible endpoint with the full CLI-generated
  prompt (`assistant_prompt.txt` + app instructions) instead of the Gateway config prompt.

### Grounding and guardrails

- **Numbers come from the API, not the model.** The model receives a compact JSON context built
  from the same `RiskService` analytics used by the dashboard (cached, read-only). It is instructed
  to use only those values and never invent accounts or metrics.
- **Allowlisted components only.** The model can only emit components from
  `frontend/src/lib/openuiLibrary.tsx`; it cannot inject raw HTML, scripts, or arbitrary links.
  Account links are generated from a numeric `account_id` prop via React Router `<Link>`.
- **No writes, no SQL, no secrets.** The assistant cannot modify data, call arbitrary tools, or
  access environment variables. The key lives only on the server.
- **History is bounded.** The browser sends at most the last 3 completed turns (6 messages) back;
  assistant turns are returned as the OpenUI Lang they were generated as, not summaries. The
  backend re-validates roles and trims to 6 messages × 12,000 characters.
- **Rate limiting & size limits.** Questions are capped at 600 characters; 12 requests/minute per
  visitor IP (in-process sliding window, single-instance demo). Cached analytics handlers and one
  lock keep memory low on small instances.
- **Honest framing.** The prompt forbids causal claims, requires the synthetic-data caveat where
  relevant, and every live answer carries a disclaimer. Demo templates follow the same rules.

## Component library

Defined in `frontend/src/lib/openuiLibrary.tsx`; generator hints/examples live in the
component-free `frontend/src/lib/openuiPromptOptions.ts`.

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

### Regenerating the prompt artifacts

```powershell
cd frontend
npm run openui:prompt
```

This runs the OpenUI CLI (`openui generate ... --prompt-options avertaPromptOptions`) and exports
the prompt options for the Python backend:

- `src/churnguard/api/assistant_prompt.txt` — full prompt for non-Gateway providers
- `src/churnguard/api/assistant_prompt.spec.json` — serialized library spec (schema, root, groups)
- `src/churnguard/api/assistant_prompt_options.json` — preamble, rules, examples

Re-run whenever the component library or prompt options change. The prompt examples are
syntax-only placeholders; the rules instruct the model never to reuse them.

## Demo templates (no key required)

When no key is configured — or when the client sends `demo: true` — the backend builds an OpenUI
Lang answer deterministically from the real analytics data in Python (`assistant.py`). The
template is chosen by keywords in the question (segments/plan, risk movers, model performance,
thresholds, cohorts, a specific account ID, or a portfolio overview). This keeps the renderer,
tests, local development, and the free hosted demo usable without secrets or model spend, and it
is clearly labelled in the UI (`Demo template · no model call`). In demo mode no model is called
and history is ignored.

## API contract

`GET /assistant/status`

```json
{
  "configured": true,
  "provider": "openui-gateway",
  "model": "google/gemini-4-hydrogen-free",
  "demo_available": true,
  "suggested_questions": ["…"],
  "disclaimer": "…",
  "setup_hint": null
}
```

`POST /assistant/ask` (non-streaming JSON)

```json
{
  "question": "Which segments carry the most high-risk MRR?",
  "demo": false,
  "history": [
    { "role": "user", "content": "Earlier question" },
    { "role": "assistant", "content": "root = Stack([...])\n..." }
  ]
}
```

Response `200`: `{ answer, demo, configured, provider, model, disclaimer }`.

`POST /assistant/ask/stream` (SSE — used by the UI)

- Request body identical to `/assistant/ask`.
- Response `text/event-stream` with Averta events:
  - `data: {"type":"delta","text":"…"}` — incremental OpenUI Lang text (Gateway SSE deltas are
    relayed as they arrive; the reply may start with OpenUI's `]]>openui:content` marker and a
    fenced code block, which `Renderer` understands).
  - `data: {"type":"done","demo":false,"configured":true,"provider":"openui-gateway","model":"…","disclaimer":"…"}`
  - `data: {"type":"error","message":"…"}` — mid-stream failure.
- Pre-stream failures (validation, rate limit, missing key, Gateway HTTP error) return ordinary
  JSON HTTP errors (`422` / `429` / `502` / `503`) so the UI shows the real provider message.
- Demo mode streams the deterministic answer as a single `delta` followed by `done`.

## Frontend UX (`frontend/src/pages/Assistant.tsx`)

- Conversation thread with user bubbles and assistant cards; before the first chunk a skeleton +
  “Building interactive answer…” state is shown, then badges switch to **Streaming OpenUI Lang…**
  while `<Renderer isStreaming>` builds the UI live.
- **Stop** aborts the fetch/reader (and the backend closes the upstream Gateway stream); partial
  text stays visible with a “Stopped” badge. **Clear** resets the local conversation.
- Follow-up buttons (`continue_conversation`) and `open_url` events are handled by `onAction`;
  prior completed turns are included as OpenUI Lang history on the next live question.
- Empty state + sidebar suggested questions, “How it works”, “Guardrails”, and (when
  unconfigured) a setup snippet showing `THESYS_API_KEY` / `OPENUI_MODEL`.
- Answers stay in local component state for the session (not persisted to a database).

## Enabling live AI on the hosted demo (Render)

Ask Averta works without any secrets using deterministic demo templates. To enable live Gateway
answers, open the Render service → **Environment** and add:

- `THESYS_API_KEY` = your Thesys API key (create with `npx @openuidev/cli@latest generate-api-key`
  or at https://console.thesys.dev/keys/create?from=agent)
- `OPENUI_MODEL` = `google/gemini-4-hydrogen-free`

Save; Render restarts the service and the `/app/assistant` badge switches to **Live AI · model**.
Never commit the key. `/assistant/status` only reports configured/provider/model metadata.

## Testing

- Backend unit tests (`tests/unit/test_ml_serving.py`):
  - status + demo answers (JSON and SSE stream), validation errors, 503 when unconfigured;
  - mocked live call verifying grounded context (portfolio, model, threshold lab, referenced
    account), provider/model resolution, and prior history forwarding;
  - Gateway cloud prompt format (`]]>openui:config`, `chatLibrary.root == "Stack"`,
    `systemPromptOptions` examples/rules, app instructions, history ordering);
  - Gateway error parsing (provider message kept, advice appended, status mapping);
  - response cleaning (code fences, prose, missing `root`).
- Browser checks (headless Edge + Playwright) against local dev and the production container:
  demo mode renders KPI + chart + table via OpenUI, follow-up buttons work, Account 360 links;
  **live Gateway streaming** verified end-to-end: first delta ~7–11 s, final answer rendered with
  DataTable/Callout/FollowUps, second turn sends OpenUI Lang history, Stop aborts the stream, no
  console errors; dark mode verified.

## Limitations

- Synthetic data only; model output can still contain mistakes or omit nuance. Numbers are
  grounded, but natural-language framing is generated by the model.
- Demo templates are deterministic and keyword-routed, not conversational AI.
- No tool-calling / `Query()` protocol yet: the full context snapshot is sent with each question
  (~28 KB JSON; prompt + schema ≈ 14.7k prompt tokens). Smaller per-question context or model-driven
  tool calls would reduce latency and token use.
- The free model (`google/gemini-4-hydrogen-free`) has limited quota and ~7–12 s time-to-first
  delta due to reasoning; if its allowance runs out, switch `OPENUI_MODEL` or add credits / BYOK.
- History is client-supplied and bounded (no server-side thread storage); no auth (public demo,
  rate-limited per IP in-process).
- `reasoning_effort: "low"` is an OpenAI-compatible extension; other providers may ignore it.
- The model provider must be OpenAI-compatible (Chat Completions) or OpenUI Gateway.

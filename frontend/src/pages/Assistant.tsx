import { Renderer, type LibraryActionEvent } from "@openuidev/react-lang";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Bot,
  Info,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { AvertaLogo } from "../components/Logo";
import {
  Badge,
  Card,
  ErrorState,
  InfoNote,
  SectionHeading,
  Skeleton,
} from "../components/ui";
import { avertaLibrary } from "../lib/openuiLibrary";
import {
  apiGet,
  streamAssistantAnswer,
  type AssistantHistoryMessage,
  type AssistantStatus,
  type AssistantStreamMeta,
} from "../lib/api";
import { cn } from "../lib/format";

interface Turn {
  id: number;
  question: string;
  streaming: boolean;
  text: string;
  meta?: AssistantStreamMeta;
  error?: string;
  stopped?: boolean;
}

const HOW_IT_WORKS = [
  {
    title: "Grounded context",
    body: "Your question is paired with a compact snapshot of Averta's deterministic analytics: portfolio KPIs, segments, risk movers, cohorts, model metrics, drift — plus full details for any account you mention.",
  },
  {
    title: "OpenUI Gateway streaming",
    body: "OpenUI Gateway (on a free model, or your own provider key) receives the OpenUI library config and streams OpenUI Lang back, correcting invalid output against the component library while it streams.",
  },
  {
    title: "Live interactive rendering",
    body: "OpenUI's React renderer parses each chunk as it arrives and builds the answer live from Averta's own components and design tokens, with deep links into Account 360.",
  },
];

const GUARDRAILS = [
  "Approved components only — the model cannot inject raw HTML, scripts, or arbitrary links.",
  "Numbers come from Averta's analytics artifacts via the API; the model is instructed never to invent metrics or accounts.",
  "Read-only analytics context — no database writes, no arbitrary SQL, no access to secrets.",
  "Rate-limited (12 questions per minute per visitor). Without a server-side key, demo answers are generated locally without calling a model.",
  "Synthetic data only. Drivers, playbooks, and probabilities describe model associations, not causal effects.",
];

export default function Assistant() {
  const navigate = useNavigate();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(0);
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const statusQuery = useQuery({
    queryKey: ["assistant-status"],
    queryFn: () => apiGet<AssistantStatus>("/assistant/status"),
    staleTime: 60_000,
  });
  const status = statusQuery.data;
  const configured = status?.configured ?? false;
  const suggested = status?.suggested_questions ?? [];

  useEffect(() => {
    if (turns.length > 0) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [turns.length, busy]);

  const askQuestion = async (raw: string, options?: { demo?: boolean }) => {
    const question = raw.trim();
    if (!question || busy || !status) return;
    const demo = options?.demo ?? !configured;

    // Earlier completed turns go back to the model as the OpenUI Lang they were generated as.
    const history: AssistantHistoryMessage[] = turns
      .filter((turn) => !turn.streaming && !turn.error && turn.meta && turn.text.trim())
      .slice(-3)
      .flatMap((turn) => [
        { role: "user" as const, content: turn.question },
        { role: "assistant" as const, content: turn.text },
      ]);

    const id = ++nextId.current;
    setInput("");
    setTurns((prev) => [...prev, { id, question, streaming: true, text: "" }]);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamAssistantAnswer(
        { question, demo, history: demo ? [] : history },
        {
          onDelta: (delta) =>
            setTurns((prev) =>
              prev.map((turn) => (turn.id === id ? { ...turn, text: turn.text + delta } : turn)),
            ),
          onDone: (meta) =>
            setTurns((prev) =>
              prev.map((turn) => (turn.id === id ? { ...turn, streaming: false, meta } : turn)),
            ),
        },
        controller.signal,
      );
      // Some browsers resolve the reader with {done: true} when aborted instead of rejecting.
      if (controller.signal.aborted) {
        setTurns((prev) =>
          prev.map((turn) =>
            turn.id === id && !turn.meta ? { ...turn, streaming: false, stopped: true } : turn,
          ),
        );
      }
    } catch (error) {
      if (controller.signal.aborted || (error as Error | undefined)?.name === "AbortError") {
        setTurns((prev) =>
          prev.map((turn) =>
            turn.id === id ? { ...turn, streaming: false, stopped: true } : turn,
          ),
        );
      } else {
        setTurns((prev) =>
          prev.map((turn) =>
            turn.id === id
              ? {
                  ...turn,
                  streaming: false,
                  error: error instanceof Error ? error.message : "Unknown error",
                }
              : turn,
          ),
        );
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  };

  const handleAction = (event: LibraryActionEvent<typeof avertaLibrary>) => {
    if (event.type === "continue_conversation") {
      const message = String(event.humanFriendlyMessage ?? "").trim();
      if (message) void askQuestion(message);
      return;
    }
    if (event.type === "open_url") {
      const params = event.params as unknown as Record<string, unknown>;
      const url = String(params.url ?? "");
      if (url.startsWith("/")) navigate(url);
      else if (/^https?:\/\//.test(url)) window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero */}
      <Card className="relative overflow-hidden p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-500">
                  Generative UI · OpenUI
                </p>
                <h2 className="text-xl font-semibold tracking-tight text-ink-950">Ask Averta</h2>
              </div>
            </div>
            <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-500">
              Ask a question about the synthetic InsightFlow portfolio. Averta pairs it with a
              compact, grounded snapshot of its deterministic analytics, sends it to{" "}
              <span className="font-medium text-ink-700">OpenUI Gateway</span>, and the model
              streams <span className="font-medium text-ink-700">OpenUI Lang</span> back —
              validated against our component library and rendered live as interactive KPI tiles,
              tables, charts, and account cards.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">
              <Sparkles className="h-3 w-3" /> OpenUI renderer
            </Badge>
            {status ? (
              configured ? (
                <Badge tone="emerald">Live AI · {status.model}</Badge>
              ) : (
                <Badge tone="amber">Demo templates · no API key</Badge>
              )
            ) : (
              <Skeleton className="h-5 w-32" />
            )}
          </div>
        </div>
      </Card>

      {statusQuery.isError && (
        <ErrorState
          title="Assistant status unavailable"
          message={
            statusQuery.error instanceof Error ? statusQuery.error.message : "Unknown error"
          }
          onRetry={() => statusQuery.refetch()}
        />
      )}
      {status && !configured && (
        <InfoNote>
          <span className="font-semibold">Live AI is not configured on this deployment.</span>{" "}
          {status.setup_hint}
        </InfoNote>
      )}

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Conversation column */}
        <div className="xl:col-span-8">
          <Card padded={false} className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-900">
                <Bot className="h-4 w-4 text-brand-500" /> Conversation
                {turns.length > 0 && (
                  <Badge tone="neutral">
                    {turns.length} question{turns.length === 1 ? "" : "s"}
                  </Badge>
                )}
                {busy && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-normal text-ink-500">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                    streaming…
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {busy && (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-700 shadow-sm transition hover:bg-panel hover:text-ink-950"
                  >
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-current" /> Stop
                  </button>
                )}
                {turns.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTurns([])}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-600 shadow-sm transition hover:bg-panel hover:text-ink-900 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RotateCcw className="h-3 w-3" /> Clear
                  </button>
                )}
              </div>
            </div>

            <div className="scroll-thin max-h-[680px] min-h-[340px] space-y-5 overflow-y-auto bg-panel/40 p-4 sm:p-5">
              {statusQuery.isLoading && !status ? (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-4 w-56" />
                </div>
              ) : turns.length === 0 ? (
                <EmptyState
                  suggested={suggested}
                  disabled={busy || !status}
                  onAsk={(question) => void askQuestion(question)}
                />
              ) : (
                turns.map((turn) => (
                  <TurnView
                    key={turn.id}
                    turn={turn}
                    disabled={busy}
                    onRetry={() => void askQuestion(turn.question)}
                    onAction={handleAction}
                  />
                ))
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void askQuestion(input);
              }}
              className="border-t border-line bg-surface p-3.5 sm:p-4"
            >
              <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2 shadow-sm transition focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/15">
                <input
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  maxLength={600}
                  disabled={busy || !status}
                  placeholder={
                    configured
                      ? "Ask about segments, accounts, cohorts, or the model…"
                      : "Ask a demo question (e.g. 'Explain account 12136')…"
                  }
                  aria-label="Question for Ask Averta"
                  className="min-w-0 flex-1 bg-transparent text-sm text-ink-900 outline-none placeholder:text-ink-400 disabled:opacity-60"
                />
                <span className="hidden text-[10px] tabular text-ink-400 sm:inline">
                  {input.length}/600
                </span>
                <button
                  type="submit"
                  disabled={busy || !input.trim() || !status}
                  aria-label="Send question"
                  title="Send question"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink-950 text-white shadow-sm transition hover:bg-ink-900 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-brand-500 dark:text-slate-950 dark:hover:bg-brand-600"
                >
                  {busy ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="mt-2 px-1 text-[10px] leading-relaxed text-ink-400">
                {configured
                  ? `Streaming from ${status?.provider === "openui-gateway" ? "OpenUI Gateway" : status?.provider} · ${status?.model}. `
                  : "Demo mode: deterministic templates, no model call. "}
                Earlier turns are sent back as their OpenUI Lang programs. Answers use only
                Averta's synthetic analytics and describe model associations, not causal effects.
              </p>
            </form>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-5 xl:col-span-4">
          <Card>
            <SectionHeading
              title="Suggested questions"
              subtitle={
                configured
                  ? "Ask in plain English; the answer streams in as interactive OpenUI components."
                  : "In demo mode, questions return deterministic examples built from the real analytics data."
              }
            />
            <div className="space-y-2">
              {(suggested.length
                ? suggested
                : [
                    "Which segments carry the most high-risk MRR?",
                    "Show the 5 accounts with the biggest risk increase",
                    "Summarize model performance and its main limitations",
                    "What do the cohort churn rates show?",
                  ]
              ).map((question) => (
                <button
                  key={question}
                  type="button"
                  disabled={busy || !status}
                  onClick={() => void askQuestion(question)}
                  className="group flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-left text-xs font-medium text-ink-700 shadow-sm transition hover:border-brand-100 hover:bg-brand-50/50 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>{question}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-ink-300 transition group-hover:text-brand-600" />
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <SectionHeading
              title="How it works"
              subtitle="Grounded analytics → OpenUI Gateway → live OpenUI render."
            />
            <ol className="space-y-3">
              {HOW_IT_WORKS.map((step, index) => (
                <li key={step.title} className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-[10px] font-semibold text-brand-700">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-ink-900">{step.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <Card>
            <SectionHeading
              title="Guardrails"
              subtitle="Read-only, allowlisted components, deterministic numbers."
              action={
                <Badge tone="teal">
                  <ShieldCheck className="h-3 w-3" /> Safe by design
                </Badge>
              }
            />
            <ul className="space-y-2">
              {GUARDRAILS.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-600"
                >
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>

          {status && !configured && (
            <Card>
              <SectionHeading
                title="Enable live AI answers"
                subtitle="Server-side environment variables (never committed, never sent to the browser)."
              />
              <pre className="scroll-thin overflow-x-auto rounded-xl border border-line bg-panel/70 p-3 font-mono text-[10px] leading-relaxed text-ink-700">
{`THESYS_API_KEY=your-key
OPENUI_MODEL=google/gemini-4-hydrogen-free`}
              </pre>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-500">
                Create a key with{" "}
                <span className="font-mono">npx @openuidev/cli@latest generate-api-key</span> or
                at console.thesys.dev. The app starts on a free model; change{" "}
                <span className="font-mono">OPENUI_MODEL</span> to switch later. Without a key,
                Ask Averta stays in demo-template mode.
              </p>
            </Card>
          )}
        </div>
      </div>

      <p className="px-1 text-[11px] leading-relaxed text-ink-400">
        Ask Averta is a generative-UI demonstration built with OpenUI. It is decision support over
        synthetic data, not a production financial or customer-contact system.
      </p>
    </div>
  );
}

function EmptyState({
  suggested,
  disabled,
  onAsk,
}: {
  suggested: string[];
  disabled: boolean;
  onAsk: (question: string) => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-2 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-ink-950 text-white shadow-md shadow-teal-900/20">
        <Sparkles className="h-5 w-5" />
      </span>
      <h3 className="mt-3 text-base font-semibold tracking-tight text-ink-950">
        Ask a question about the portfolio
      </h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-500">
        For example: “Which segments carry the most high-risk MRR?”, “Explain account 12136”, or
        “Summarize model performance and its limitations”. Answers stream in as live OpenUI
        components you can click through.
      </p>
      <div className="mt-4 flex max-w-xl flex-wrap justify-center gap-2">
        {suggested.slice(0, 4).map((question) => (
          <button
            key={question}
            type="button"
            disabled={disabled}
            onClick={() => onAsk(question)}
            className="rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-medium text-ink-700 shadow-sm transition hover:border-brand-100 hover:bg-brand-50/50 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {question}
          </button>
        ))}
      </div>
    </div>
  );
}

function TurnView({
  turn,
  disabled,
  onRetry,
  onAction,
}: {
  turn: Turn;
  disabled: boolean;
  onRetry: () => void;
  onAction: (event: LibraryActionEvent<typeof avertaLibrary>) => void;
}) {
  const showAnswer = turn.streaming || Boolean(turn.stopped) || turn.text.trim().length > 0;
  const waitingForFirstChunk = turn.streaming && !turn.text;
  return (
    <div className="space-y-3">
      {/* User turn */}
      <div className="flex items-start justify-end gap-2.5">
        <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-ink-950 px-3.5 py-2.5 text-[13px] leading-relaxed text-white shadow-sm dark:bg-brand-500/20 dark:text-brand-700 dark:ring-1 dark:ring-brand-500/40">
          {turn.question}
        </div>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-panel-strong text-ink-600">
          <User className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Assistant turn */}
      <div className="flex items-start gap-2.5">
        <AvertaLogo className="h-7 w-7 rounded-lg" />
        <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-surface p-4 shadow-card sm:p-5">
          {waitingForFirstChunk && (
            <div className="space-y-3" aria-live="polite">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="teal">
                  <Sparkles className="h-3 w-3" /> Building interactive answer
                </Badge>
                <span className="inline-flex items-center gap-1 text-[11px] text-ink-500">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                  Sending grounded analytics context to OpenUI Gateway…
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}

          {!waitingForFirstChunk && showAnswer && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {turn.streaming ? (
                  <Badge tone="teal">
                    <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                    Streaming OpenUI Lang…
                  </Badge>
                ) : turn.stopped ? (
                  <Badge tone="amber">Stopped</Badge>
                ) : turn.meta ? (
                  turn.meta.demo ? (
                    <Badge tone="amber">Demo template · no model call</Badge>
                  ) : (
                    <Badge tone="teal">
                      Live AI · {turn.meta.provider} · {turn.meta.model}
                    </Badge>
                  )
                ) : null}
                <Badge tone="neutral">
                  <Sparkles className="h-3 w-3" /> OpenUI Lang
                </Badge>
              </div>
              {turn.text.trim().length > 0 ? (
                <Renderer
                  library={avertaLibrary}
                  response={turn.text}
                  isStreaming={turn.streaming}
                  onAction={onAction}
                  onError={(errors) => {
                    if (errors.length) console.warn("OpenUI render warnings", errors);
                  }}
                />
              ) : null}
              {turn.stopped && turn.streaming === false && (
                <p className="mt-3 text-[11px] text-ink-500">
                  Generation stopped. The partial answer stays visible; ask again to complete it.
                </p>
              )}
              {turn.meta?.disclaimer && (
                <p className="mt-4 border-t border-line pt-3 text-[10px] leading-relaxed text-ink-400">
                  {turn.meta.disclaimer}
                </p>
              )}
              {!turn.streaming && !turn.stopped && !turn.meta && !turn.error && (
                <p className="mt-4 border-t border-line pt-3 text-[10px] leading-relaxed text-ink-400">
                  The stream ended before completion. Try again.
                </p>
              )}
            </>
          )}

          {!turn.streaming && turn.error && (
            <div
              className={cn(
                "flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5",
                showAnswer && "mt-4",
              )}
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-rose-900">Answer unavailable</p>
                <p className="mt-1 break-words text-[11px] leading-relaxed text-rose-800">
                  {turn.error}
                </p>
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={disabled}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-surface px-2.5 py-1.5 text-[11px] font-medium text-rose-800 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" /> Try again
                </button>
              </div>
            </div>
          )}

          {!turn.streaming && turn.stopped && !turn.text.trim() && (
            <p className="text-[11px] text-ink-500">
              Generation stopped before any UI arrived. Ask again when ready.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

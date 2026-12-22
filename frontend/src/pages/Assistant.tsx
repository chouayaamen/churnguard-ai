import { Renderer, type LibraryActionEvent } from "@openuidev/react-lang";
import { useQuery } from "@tanstack/react-query";
import {
  Bot,
  Info,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  User,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { AvertaLogo } from "../components/Logo";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  IconButton,
  InfoNote,
  SectionHeading,
  Skeleton,
  Spinner,
} from "../components/ui";
import {
  apiGet,
  streamAssistantAnswer,
  type AssistantHistoryMessage,
  type AssistantStatus,
  type AssistantStreamMeta,
} from "../lib/api";
import { cn } from "../lib/format";
import { avertaLibrary } from "../lib/openuiLibrary";
import { usePageMeta } from "../lib/usePageMeta";

interface Turn {
  id: number;
  question: string;
  streaming: boolean;
  text: string;
  meta?: AssistantStreamMeta;
  error?: string;
  stopped?: boolean;
}

const SESSION_KEY = "averta-assistant-session";
const FALLBACK_QUESTIONS = [
  "Which segments carry the most high-risk MRR?",
  "What do the cohort churn rates show?",
  "Show the top rising-risk accounts",
  "Summarize model performance and its main limitations",
];

const HOW_IT_WORKS = [
  {
    title: "Grounded context",
    body: "Your question is paired with a compact snapshot of Averta's deterministic analytics: portfolio KPIs, segments, risk movers, cohorts, model metrics, drift, plus full details for any account you mention.",
  },
  {
    title: "OpenUI Gateway streaming",
    body: "OpenUI Gateway receives the OpenUI library specification and streams OpenUI Lang back, validating and correcting output against the component library while it streams.",
  },
  {
    title: "Live interactive rendering",
    body: "OpenUI's React renderer parses each chunk as it arrives and builds the answer from Averta's own components and design tokens, with deep links into Account 360.",
  },
];

const GUARDRAILS = [
  "Approved components only: the model cannot inject raw HTML, scripts, or arbitrary links.",
  "Numbers come from Averta's analytics artifacts via the API; the model is instructed never to invent metrics or accounts.",
  "Read-only analytics context: no database writes, no arbitrary SQL, no access to secrets.",
  "Rate-limited to 12 questions per minute per visitor. Without a server-side key, deterministic demo templates answer locally without calling a model.",
  "Synthetic data only. Drivers, playbooks, and probabilities describe model associations, not causal effects.",
];

function loadSessionTurns(): Turn[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Turn => Boolean(item) && typeof item === "object" && "question" in item)
      .map((item) => ({
        id: Number(item.id) || 0,
        question: String(item.question),
        streaming: false,
        text: typeof item.text === "string" ? item.text : "",
        meta: item.meta,
        error: item.error,
        stopped: item.stopped,
      }))
      .filter((turn) => !turn.error)
      .slice(-12);
  } catch {
    return [];
  }
}

export default function Assistant() {
  usePageMeta(
    "Ask Averta - Averta",
    "Ask plain-English questions about the synthetic InsightFlow portfolio and get grounded OpenUI answers.",
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [turns, setTurns] = useState<Turn[]>(() => loadSessionTurns());
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(turns.reduce((max, turn) => Math.max(max, turn.id), 0));
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const accountParam = Number(searchParams.get("account"));
  const contextAccount = Number.isFinite(accountParam) && accountParam > 0 ? Math.floor(accountParam) : null;

  const statusQuery = useQuery({
    queryKey: ["assistant-status"],
    queryFn: () => apiGet<AssistantStatus>("/assistant/status"),
    staleTime: 60_000,
  });
  const status = statusQuery.data;
  const configured = status?.configured ?? false;
  const suggested = useMemo(() => {
    const source = status?.suggested_questions?.length ? status.suggested_questions : FALLBACK_QUESTIONS;
    const unique = Array.from(new Set(source));
    if (contextAccount) {
      return Array.from(new Set([`Explain account ${contextAccount}`, ...unique]));
    }
    return unique;
  }, [contextAccount, status?.suggested_questions]);

  useEffect(() => {
    try {
      const completed = turns.filter((turn) => !turn.streaming && !turn.error);
      if (completed.length) {
        window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(completed.slice(-12)));
      } else {
        window.sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // Session storage may be unavailable; the conversation still works in memory.
    }
  }, [turns]);

  useEffect(() => {
    if (turns.length > 0) {
      const reduce =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      endRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
    }
  }, [turns.length, busy]);

  const askQuestion = async (raw: string, options?: { demo?: boolean }) => {
    const question = raw.trim();
    if (!question || busy || !status) return;
    const demo = options?.demo ?? !configured;
    const requestQuestion =
      contextAccount && !question.includes(String(contextAccount))
        ? `${question} (for Account #${contextAccount})`
        : question;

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
        { question: requestQuestion, demo, history: demo ? [] : history },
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
          prev.map((turn) => (turn.id === id ? { ...turn, streaming: false, stopped: true } : turn)),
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

  const clearConversation = () => {
    if (busy) abortRef.current?.abort();
    setTurns([]);
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const removeContext = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("account");
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="min-w-0">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="av-eyebrow mb-1">Generative UI · OpenUI</p>
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.015em] text-ink">
            Ask Averta
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-ink-2">
            Ask a question about the synthetic InsightFlow portfolio. Averta pairs it with a
            compact, grounded snapshot of its deterministic analytics and streams an interactive
            OpenUI answer built from approved KPI, table, chart, callout, and account cards.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">
            <Sparkles className="h-3 w-3" aria-hidden="true" /> OpenUI renderer
          </Badge>
          {statusQuery.isLoading ? (
            <Skeleton className="h-6 w-36 rounded-full" />
          ) : configured ? (
            <Badge tone="low">Live AI · {status?.model ?? status?.provider}</Badge>
          ) : (
            <Badge tone="medium">Demo templates · no API key</Badge>
          )}
        </div>
      </div>

      {statusQuery.isError ? (
        <ErrorState
          className="mb-4"
          title="Assistant status unavailable"
          message={
            statusQuery.error instanceof Error
              ? statusQuery.error.message
              : "Could not load /assistant/status."
          }
          onRetry={() => statusQuery.refetch()}
        />
      ) : null}

      {status && !configured ? (
        <InfoNote tone="info" className="mb-4">
          <span className="font-semibold text-ink">Demo templates · no API key.</span>{" "}
          Live AI is not configured on this deployment, so answers are generated deterministically
          from the real analytics snapshot without calling a model.{" "}
          <Link to="/app/model?tab=limitations" className="font-medium text-brand hover:underline">
            See model limits
          </Link>
          .
        </InfoNote>
      ) : null}

      {contextAccount ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-brand-border bg-brand-soft px-3 py-2 text-xs text-ink-2">
          <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
          <span>
            Asking about{" "}
            <Link to={`/app/accounts/${contextAccount}`} className="font-semibold text-ink underline-offset-2 hover:underline">
              Account #{contextAccount}
            </Link>
            . Your next questions include this context automatically.
          </span>
          <button type="button" onClick={removeContext} className="ml-auto inline-flex items-center gap-1 font-medium text-ink-2 hover:text-ink">
            Remove <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="grid min-w-0 gap-4 xl:grid-cols-12">
        <Card className="flex min-w-0 flex-col overflow-hidden xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <Bot className="h-4 w-4 text-brand" aria-hidden="true" /> Conversation
              {turns.length > 0 ? (
                <Badge tone="neutral">
                  {turns.length} question{turns.length === 1 ? "" : "s"}
                </Badge>
              ) : null}
              {busy ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-normal text-ink-2">
                  <Spinner className="text-brand" /> streaming...
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {busy ? (
                <Button variant="secondary" size="sm" onClick={() => abortRef.current?.abort()}>
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" /> Stop
                </Button>
              ) : null}
              {turns.length > 0 ? (
                <Button variant="ghost" size="sm" onClick={clearConversation} disabled={busy}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear
                </Button>
              ) : null}
            </div>
          </div>

          <div className="scroll-thin flex min-h-[360px] flex-1 flex-col gap-5 overflow-y-auto bg-subtle/40 p-4 sm:max-h-[640px] sm:p-5">
            <span role="status" aria-live="polite" className="sr-only">
              {busy ? "Averta is streaming an answer." : turns.length ? "Answer ready." : "No conversation yet."}
            </span>
            {statusQuery.isLoading && !status ? (
              <div className="space-y-3" aria-busy="true">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-4 w-56" />
              </div>
            ) : turns.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-2 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#a78bfa] to-[#6d28d9] text-white">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-3 text-base font-semibold tracking-tight text-ink">
                  Ask a question about the portfolio
                </h2>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-2">
                  For example: “Which segments carry the most high-risk MRR?”, “Explain account
                  12136”, or “Summarize model performance and its limitations”. Answers stream in
                  as interactive OpenUI components you can click through.
                </p>
                <div className="mt-4 flex max-w-xl flex-wrap justify-center gap-2" aria-label="Suggested questions">
                  {suggested.slice(0, 5).map((question) => (
                    <button
                      key={question}
                      type="button"
                      disabled={busy || !status}
                      onClick={() => void askQuestion(question)}
                      className="av-btn av-btn-secondary av-btn-sm h-auto max-w-full whitespace-normal rounded-full py-1.5 text-left"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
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
            className="border-t border-line-subtle bg-surface p-3 sm:p-4"
          >
            <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 transition focus-within:border-[var(--av-accent)] focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--av-focus-ring)_22%,transparent)]">
              <label htmlFor="assistant-input" className="sr-only">
                Question for Ask Averta
              </label>
              <input
                id="assistant-input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                maxLength={600}
                disabled={busy || !status}
                placeholder={
                  configured
                    ? "Ask about segments, accounts, cohorts, or the model..."
                    : "Ask a demo question (e.g. 'Explain account 12136')..."
                }
                aria-label="Question for Ask Averta"
                className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-ink outline-none placeholder:text-ink-3 disabled:opacity-60"
                autoComplete="off"
              />
              <span className="hidden text-[11px] text-ink-3 tabular sm:inline">{input.length}/600</span>
              <button
                type="submit"
                disabled={busy || !input.trim() || !status}
                aria-label="Send question"
                title="Send question"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
              Demo answers are deterministic templates over the real analytics snapshot. Nothing
              you type is used to contact anyone or change account data.
            </p>
          </form>
        </Card>

        <div className="min-w-0 space-y-4 xl:col-span-4">
          <Card className="min-w-0 p-4 sm:p-5">
            <SectionHeading
              eyebrow="OpenUI"
              title="How it works"
              subtitle="A grounded generative-UI pipeline, not a free-form chatbot."
              level={2}
            />
            <ol className="space-y-3">
              {HOW_IT_WORKS.map((item, index) => (
                <li key={item.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-ink-2">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-2">{item.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <Card className="min-w-0 p-4 sm:p-5">
            <SectionHeading eyebrow="Safety" title="Guardrails" level={2} />
            <ul className="space-y-2">
              {GUARDRAILS.map((item) => (
                <li key={item} className="flex gap-2 text-xs leading-relaxed text-ink-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="min-w-0 p-4 sm:p-5">
            <SectionHeading eyebrow="Deployment" title="Enable live AI" level={2} />
            {configured ? (
              <p className="text-xs leading-relaxed text-ink-2">
                Live AI is configured on this deployment with provider{" "}
                <span className="font-medium text-ink">{status?.provider ?? "-"}</span> and model{" "}
                <span className="font-medium text-ink">{status?.model ?? "-"}</span>. Gateway
                errors are shown verbatim with a short fix hint.
              </p>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-ink-2">
                  Set <code className="font-mono text-[11px] text-ink">THESYS_API_KEY</code> and{" "}
                  <code className="font-mono text-[11px] text-ink">OPENUI_MODEL</code> on the API
                  server to use OpenUI Gateway. Without a key, demo-template answers stay available
                  and no model call is made.
                </p>
                {status?.setup_hint ? (
                  <details className="mt-3 text-xs text-ink-2">
                    <summary className="cursor-pointer font-medium text-ink">
                      Setup hint
                    </summary>
                    <p className="mt-2 break-words text-[11px] leading-relaxed text-ink-2">
                      {status.setup_hint}
                    </p>
                  </details>
                ) : null}
              </>
            )}
          </Card>
        </div>
      </div>

      <p className="mt-4 px-1 text-[11px] leading-relaxed text-ink-3">
        Ask Averta is a generative-UI demonstration built with OpenUI. It is decision support over
        synthetic data, not a production financial or customer-contact system.
      </p>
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
  const waitingForFirstChunk = turn.streaming && !turn.text.trim();
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-end gap-2.5">
        <div className="max-w-[85%] rounded-xl rounded-tr-sm bg-ink px-3.5 py-2.5 text-[13px] leading-relaxed text-canvas">
          {turn.question}
        </div>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted text-ink-2" aria-hidden="true">
          <User className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="flex items-start gap-2.5">
        <AvertaLogo className="h-7 w-7 rounded-lg shadow-none" />
        <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm border border-line bg-surface p-4 sm:p-5">
          {waitingForFirstChunk ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand">
                  <Sparkles className="h-3 w-3" aria-hidden="true" /> Building interactive answer
                </Badge>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-3">
                  <Spinner className="text-brand" /> Streaming answer components...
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
          ) : null}

          {!waitingForFirstChunk && showAnswer ? (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {turn.streaming ? (
                  <Badge tone="brand">
                    <Spinner /> Streaming OpenUI Lang...
                  </Badge>
                ) : turn.stopped ? (
                  <Badge tone="medium">Stopped</Badge>
                ) : turn.meta ? (
                  turn.meta.demo ? (
                    <Badge tone="medium">Demo template · no model call</Badge>
                  ) : (
                    <Badge tone="low">
                      Live AI · {turn.meta.provider} · {turn.meta.model}
                    </Badge>
                  )
                ) : null}
                <Badge tone="neutral">
                  <Sparkles className="h-3 w-3" aria-hidden="true" /> OpenUI Lang
                </Badge>
              </div>
              {turn.text.trim().length > 0 ? (
                <div className="av-openui-answer min-w-0">
                  <Renderer
                    library={avertaLibrary}
                    response={turn.text}
                    isStreaming={turn.streaming}
                    onAction={onAction}
                    onError={(errors) => {
                      if (errors.length) console.warn("OpenUI render warnings", errors);
                    }}
                  />
                </div>
              ) : null}
              {turn.stopped && !turn.streaming ? (
                <p className="mt-3 text-[11px] text-ink-3">
                  Generation stopped. The partial answer stays visible; ask again to complete it.
                </p>
              ) : null}
              {turn.meta?.disclaimer ? (
                <p className="mt-4 border-t border-line-subtle pt-3 text-[11px] leading-relaxed text-ink-3">
                  {turn.meta.disclaimer}
                </p>
              ) : null}
              {!turn.streaming && !turn.stopped && !turn.meta && !turn.error ? (
                <p className="mt-4 border-t border-line-subtle pt-3 text-[11px] leading-relaxed text-ink-3">
                  The stream ended before completion. Try again.
                </p>
              ) : null}
            </>
          ) : null}

          {!turn.streaming && turn.error ? (
            <div className={cn(!waitingForFirstChunk && showAnswer && "mt-4")}>
              <ErrorState
                title="Answer unavailable"
                message={turn.error}
                onRetry={disabled ? undefined : onRetry}
              />
            </div>
          ) : null}

          {!turn.streaming && turn.stopped && !turn.text.trim() ? (
            <p className="text-xs text-ink-3">Generation stopped before any UI arrived. Ask again when ready.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

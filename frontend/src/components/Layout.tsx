import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BookOpen,
  ExternalLink,
  FlaskConical,
  LayoutDashboard,
  Layers,
  Sparkles,
  Users,
} from "lucide-react";
import { Suspense } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";

import { API_DOCS_URL, apiGet, type HealthResponse } from "../lib/api";
import { cn } from "../lib/format";
import { AvertaLogo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Badge, Skeleton } from "./ui";

const NAV_ITEMS = [
  {
    to: "/",
    label: "Revenue Command Center",
    shortLabel: "Revenue",
    icon: LayoutDashboard,
    end: true,
  },
  { to: "/accounts", label: "Accounts", shortLabel: "Accounts", icon: Users, end: false },
  { to: "/cohorts", label: "Retention & Cohorts", shortLabel: "Cohorts", icon: Layers, end: false },
  { to: "/model", label: "Model Lab", shortLabel: "Model Lab", icon: FlaskConical, end: false },
  { to: "/assistant", label: "Ask Averta", shortLabel: "Ask Averta", icon: Sparkles, end: false },
];

const PAGE_TITLES: Array<{ match: (pathname: string) => boolean; title: string; subtitle: string }> = [
  {
    match: (pathname) => pathname === "/",
    title: "Revenue Command Center",
    subtitle: "Portfolio MRR exposure, upcoming renewals, and retention scenarios at a glance.",
  },
  {
    match: (pathname) => pathname === "/accounts",
    title: "Accounts",
    subtitle: "Search, filter, and prioritize accounts by risk, value, and renewal timing.",
  },
  {
    match: (pathname) => pathname.startsWith("/accounts/"),
    title: "Account 360",
    subtitle: "Account context, risk trend, model drivers, and suggested retention playbook.",
  },
  {
    match: (pathname) => pathname.startsWith("/cohorts"),
    title: "Retention & Cohorts",
    subtitle: "Observed 60-day churn by first-observed cohort quarter and months since first snapshot.",
  },
  {
    match: (pathname) => pathname.startsWith("/model"),
    title: "Model Lab",
    subtitle: "Model performance, threshold economics, explainability, drift monitoring, and data lineage.",
  },
  {
    match: (pathname) => pathname.startsWith("/assistant"),
    title: "Ask Averta",
    subtitle: "Generative UI analyst: ask questions over grounded portfolio analytics and get interactive cards, charts, and tables.",
  },
];

export default function Layout() {
  const location = useLocation();
  const page =
    PAGE_TITLES.find((item) => item.match(location.pathname)) ?? PAGE_TITLES[0];
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => apiGet<HealthResponse>("/health"),
    staleTime: 5 * 60_000,
  });
  const health = healthQuery.data;

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface/95 lg:flex">
        <div className="flex items-center gap-3 px-5 pb-5 pt-6">
          <AvertaLogo className="h-10 w-10 rounded-2xl" />
          <div className="leading-tight">
            <p className="text-[15px] font-semibold tracking-tight text-ink-950">Averta</p>
            <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-ink-400">
              InsightFlow Intelligence
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3">
          <p className="px-3 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">
            Workspace
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition",
                    isActive
                      ? "bg-ink-950 text-white shadow-sm dark:bg-brand-500/20 dark:text-brand-700 dark:ring-1 dark:ring-brand-500/40"
                      : "text-ink-700 hover:bg-panel hover:text-ink-950",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-teal-200 dark:text-brand-500" : "text-ink-400 group-hover:text-brand-500",
                      )}
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-3 p-4">
          <div className="rounded-2xl border border-line bg-canvas/80 p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-500">
                <Activity className="h-3.5 w-3.5 text-brand-500" />
                Live model
              </span>
              <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Online
              </span>
            </div>
            <dl className="mt-3 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-500">Model</dt>
                <dd className="truncate font-medium text-ink-900">
                  {health ? health.model_name.replace(/_/g, " ") : "Loading…"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-500">Snapshot</dt>
                <dd className="font-medium tabular text-ink-900">{health?.snapshot_date ?? "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-500">Scored accounts</dt>
                <dd className="font-medium tabular text-ink-900">
                  {health ? health.scored_accounts.toLocaleString() : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-500">History months</dt>
                <dd className="font-medium tabular text-ink-900">
                  {health?.history_snapshots ?? "—"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-wrap items-center gap-2 px-1">
            <a
              href={API_DOCS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-500 transition hover:text-brand-600"
            >
              <BookOpen className="h-3.5 w-3.5" /> API docs <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://github.com/chouayaamen/churnguard-ai"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-500 transition hover:text-brand-600"
            >
              <ExternalLink className="h-3.5 w-3.5" /> GitHub <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <p className="px-1 text-[10px] leading-relaxed text-ink-400">
            Synthetic portfolio data. Risk scores describe model associations, not causal effects.
          </p>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-line/80 bg-canvas/85 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="min-w-0">
              <div className="mb-1 flex items-center gap-2 lg:hidden">
                <AvertaLogo className="h-7 w-7 rounded-lg" />
                <span className="text-sm font-semibold text-ink-950">Averta</span>
              </div>
              <h1 className="truncate text-xl font-semibold tracking-tight text-ink-950 sm:text-[22px]">
                {page.title}
              </h1>
              <p className="mt-0.5 hidden text-xs text-ink-500 sm:block">{page.subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ThemeToggle />
              <Badge tone="teal" className="hidden sm:inline-flex">
                <Sparkles className="h-3 w-3" /> Synthetic data
              </Badge>
              {health && (
                <>
                  <Badge tone="neutral">
                    Snapshot <span className="font-semibold tabular">{health.snapshot_date}</span>
                  </Badge>
                  <Badge tone="slate" className="hidden md:inline-flex">
                    {health.scored_accounts.toLocaleString()} accounts
                  </Badge>
                </>
              )}
            </div>
          </div>
          <nav className="scroll-thin flex gap-1 overflow-x-auto border-t border-line/70 px-3 pb-2 pt-1.5 lg:hidden">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition",
                      isActive ? "bg-ink-950 text-white dark:bg-brand-500/20 dark:text-brand-700 dark:ring-1 dark:ring-brand-500/40" : "text-ink-500 hover:bg-surface",
                    )
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.shortLabel}
                </NavLink>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          <Suspense
            fallback={
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-[104px] w-full" />
                  ))}
                </div>
                <Skeleton className="h-[360px] w-full" />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>

        <footer className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center justify-between gap-2 px-4 pb-8 text-[11px] text-ink-400 sm:px-6 lg:px-8">
          <span>
            Averta · InsightFlow · synthetic portfolio data · not causal estimates
          </span>
          <span className="font-mono">v0.1.0</span>
        </footer>
      </div>
    </div>
  );
}

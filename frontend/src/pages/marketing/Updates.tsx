import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Eyebrow } from "../../components/MarketingBits";
import { usePageMeta } from "../../lib/usePageMeta";

const UPDATES = [
  {
    date: "December 2026",
    tag: "In progress",
    title: "Signal redesign & public product site",
    body: "A new design system (tokens, Light/Dark/System themes, accessible primitives), an application shell with command palette and preferences, the workspace moved under /app, redesigned Overview, Accounts, Account 360, Cohorts, Model Lab and Ask Averta, and this public marketing site with a Model & data overview.",
  },
  {
    date: "December 2026",
    tag: "Assistant",
    title: "Ask Averta: OpenUI Gateway streaming, history, and Autofix",
    body: "Upgraded the grounded assistant to stream OpenUI Lang through OpenUI Gateway with validation/correction against the allowlisted component library, prior-turn history, a Stop button, and verbatim gateway error hints. Deterministic demo templates remain when no API key is configured.",
  },
  {
    date: "December 2026",
    tag: "Assistant",
    title: "Ask Averta: grounded OpenUI generative UI",
    body: "Added a generative-UI analyst that answers over a compact analytics snapshot using 10 approved components (KPI tiles, tables, charts, callouts, follow-ups, account cards). No raw HTML, no database writes, rate-limited, and works without a key in demo mode.",
  },
  {
    date: "December 2026",
    tag: "Product",
    title: "Model quality, monitoring & retention product round",
    body: "Regularized HistGradientBoosting, 7-fold rolling-origin backtest, validation-derived threshold and risk bands, Biggest 30-Day Risk Movers, Retention & Cohorts heatmap with censoring and suppression, PSI drift monitoring, URL-addressed Accounts filters, route-level lazy loading, and dark mode.",
  },
  {
    date: "December 2026",
    tag: "Product",
    title: "React frontend v2",
    body: "Replaced the Streamlit-first experience with a custom Vite + React + TypeScript + Tailwind + Recharts SPA: Revenue Command Center, Accounts Explorer, Account 360, Model Lab, Scenario Lab, threshold economics, explainability, drift, and dataset lineage.",
  },
  {
    date: "December 2026",
    tag: "Platform",
    title: "Full synthetic pipeline, model, and API",
    body: "Generated 15,000 accounts and 24 months of synthetic InsightFlow data, loaded PostgreSQL with versioned migrations, built 60-day snapshot labels with censoring and leakage-safe splits, trained and explained the model, and shipped the FastAPI serving layer with public docs.",
  },
];

export default function Updates() {
  usePageMeta(
    "What's new - Averta",
    "Recent releases and milestones in the Averta churn-risk briefing workspace.",
  );
  return (
    <>
      <section className="mk-grid-lines border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container pb-12 pt-14 sm:pt-20">
          <div className="max-w-3xl">
            <Eyebrow>What&apos;s new</Eyebrow>
            <h1 className="mk-h2 mt-4 text-mk-navy">Building Averta in the open.</h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-mk-slate">
              A short, honest log of the milestones that shaped the current product. Detailed
              phase reports and the full roadmap live in the repository.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white">
        <div className="mk-container py-14 sm:py-16">
          <ol className="relative mx-auto max-w-3xl space-y-6 border-l border-mk-guide pl-6 sm:pl-8">
            {UPDATES.map((update, index) => (
              <li key={update.title} className="relative">
                <span
                  className={`absolute -left-[31px] top-2 h-2.5 w-2.5 rounded-full border-2 border-white sm:-left-[39px] ${
                    index === 0 ? "bg-mk-teal" : "bg-[#b9cfd0]"
                  }`}
                  aria-hidden="true"
                />
                <article className="rounded-xl border border-mk-guide bg-mk-soft p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-mk-muted">
                    <span className="font-medium text-mk-slate">{update.date}</span>
                    <span aria-hidden="true">·</span>
                    <span className="rounded-full border border-mk-guide bg-white px-2 py-0.5 font-medium text-mk-teal">
                      {update.tag}
                    </span>
                  </div>
                  <h2 className="mt-2 text-[17px] font-semibold tracking-tight text-mk-navy">
                    {update.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-mk-slate">{update.body}</p>
                </article>
              </li>
            ))}
          </ol>
          <div className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center gap-3">
            <Link to="/app" className="av-btn av-btn-primary">
              Open live demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link to="/model-and-data" className="av-btn av-btn-secondary">
              Model &amp; data notes
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

import { ArrowRight, ArrowUpRight, Code2, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";

import { CheckList, Eyebrow, MarketingSectionHead } from "../../components/MarketingBits";
import { MARKETING_FACTS } from "../../lib/marketingFacts";
import { GITHUB_DOCS, GITHUB_URL } from "../../lib/navigation";
import { usePageMeta } from "../../lib/usePageMeta";

const F = MARKETING_FACTS;

const DEMONSTRATES = [
  "Deterministic synthetic data generation: 15,000 B2B SaaS accounts, 24 months, 27.9M activity events, invoices, payment retries, support tickets, and churn episodes.",
  "PostgreSQL 17 schema and Alembic migrations across meta, core, and analytics schemas with exclusion constraints, provenance, and dataset versions.",
  "Leakage-safe monthly snapshots, 60-day labels with right-censoring semantics, and chronological train/validation/test exports with a 61-day embargo.",
  "Model selection on validation PR-AUC, held-out test evaluation, calibration checks, threshold economics, and a 7-fold rolling-origin backtest.",
  "Explainability with global and local SHAP, permutation importance, baseline-replacement contributions, and drift monitoring with PSI.",
  "A FastAPI service with 22 documented endpoints, Parquet/joblib serving artifacts, and OpenAPI docs.",
  "A React 19 + TypeScript + Vite + Tailwind v4 frontend with a Signal design system, command palette, URL-addressable state, and Light/Dark/System themes.",
  "Ask Averta: a grounded OpenUI generative-UI analyst with streaming answers and deterministic demo templates.",
];

const STACK = [
  {
    group: "Frontend",
    items: ["React 19", "TypeScript 7", "Vite 8", "React Router 7", "TanStack Query 5", "Tailwind CSS v4", "Recharts 3", "OpenUI React Lang", "lucide-react"],
  },
  {
    group: "Backend",
    items: ["Python 3.12+", "FastAPI", "Uvicorn", "Pydantic v2", "pandas", "NumPy", "scikit-learn", "joblib", "SHAP"],
  },
  {
    group: "Data & ML",
    items: ["PostgreSQL 17", "SQLAlchemy 2", "Alembic", "psycopg 3", "Faker", "Parquet", "HistGradientBoosting", "Dummy prior", "Logistic Regression"],
  },
  {
    group: "Delivery & quality",
    items: ["Docker multi-stage build", "Render Blueprint (single container)", "GitHub Actions CI", "pytest", "Ruff", "mypy", "Playwright", "axe-core"],
  },
];

const RUN_STEPS = [
  {
    label: "1 · Backend setup",
    code: `uv sync --extra dev
docker compose up -d postgres
uv run alembic upgrade head
uv run churnguard-db-seed`,
  },
  {
    label: "2 · Pipeline (optional full rebuild)",
    code: `uv run churnguard-generate --config config/generation.yaml --chunk-size 500
uv run churnguard-build-analytics --json
uv run churnguard-export-dataset --json
uv run churnguard-train --json
uv run churnguard-explain --json
uv run churnguard-score --json`,
  },
  {
    label: "3 · Run API + frontend",
    code: `uv run uvicorn churnguard.api.main:app --port 8000
cd frontend && npm install && npm run dev`,
  },
];

export default function About() {
  usePageMeta(
    "About - Averta",
    "Averta is a portfolio-grade churn prediction and retention intelligence project demonstrated on the fictional InsightFlow company and synthetic data.",
  );
  return (
    <>
      {/* Hero */}
      <section className="mk-grid-lines border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container pb-14 pt-14 sm:pb-16 sm:pt-20">
          <div className="max-w-3xl">
            <Eyebrow>About Averta</Eyebrow>
            <h1 className="mk-h2 mt-4 text-mk-navy sm:text-[44px] sm:leading-[1.08]">
              A portfolio-grade churn intelligence product.
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-mk-slate">
              Averta (formerly ChurnGuard AI) began as a professional portfolio project and grew
              into a complete read-only analytics product for a fictional B2B SaaS company,
              InsightFlow. It demonstrates data engineering, machine learning engineering,
              explainability, API design, and frontend craft in one reproducible repository.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full border border-mk-guide bg-white px-3 py-1.5 font-medium text-mk-slate">
                Fictional company: InsightFlow
              </span>
              <span className="rounded-full border border-mk-guide bg-white px-3 py-1.5 font-medium text-mk-slate">
                100% synthetic data · seed {F.dataset.seed}
              </span>
              <span className="rounded-full border border-mk-guide bg-white px-3 py-1.5 font-medium text-mk-slate">
                MIT License
              </span>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="av-btn av-btn-primary av-btn-lg max-sm:w-full"
              >
                <Code2 className="h-4 w-4" aria-hidden="true" /> View on GitHub
              </a>
              <Link to="/app" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
                Open live demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* What it demonstrates */}
      <section className="border-b border-mk-guide bg-white">
        <div className="mk-container py-16 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
            <MarketingSectionHead
              eyebrow="What the project demonstrates"
              title="End-to-end ownership, from synthetic seed to shipped interface."
              lead="Every number in the live demo is produced by code in the repository. There are no static mock dashboards and no hand-edited metrics."
            />
            <CheckList items={DEMONSTRATES} />
          </div>
        </div>
      </section>

      {/* Synthetic data */}
      <section className="border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container py-16 sm:py-20">
          <div className="grid gap-8 rounded-2xl border border-mk-guide bg-white p-6 sm:p-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
            <div>
              <Eyebrow>Fictional context</Eyebrow>
              <h2 className="mk-h2 mt-3 text-mk-navy">
                InsightFlow is fictional. Every record is synthetic.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-mk-slate">
                InsightFlow is a fictional B2B Business Intelligence platform serving startups,
                small businesses, mid-market companies, and large enterprises on Starter,
                Professional, and Enterprise plans billed monthly or annually. Averta predicts the
                probability that an active account reaches effective subscription churn within 60
                days of a monthly snapshot.
              </p>
              <p className="mt-3 text-[15px] leading-relaxed text-mk-slate">
                The dataset is generated deterministically from Python, Faker, and NumPy with seed{" "}
                {F.dataset.seed}. No real customer records, personal data, or third-party customer
                data are used. Drivers, playbooks, and scenarios are non-causal decision support.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                [F.dataset.accounts.toLocaleString("en-US"), "synthetic accounts"],
                ["27.9M", "activity events"],
                [F.dataset.snapshots.toLocaleString("en-US"), "month-end snapshots"],
                [F.accountsScored.toLocaleString("en-US"), "accounts scored at snapshot"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-xl border border-mk-guide bg-mk-soft p-4">
                  <p className="text-2xl font-semibold tracking-tight text-mk-navy tabular">{value}</p>
                  <p className="mt-1 text-xs text-mk-slate">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Stack */}
      <section className="border-b border-mk-guide bg-white">
        <div className="mk-container py-16 sm:py-20">
          <MarketingSectionHead
            eyebrow="Technical stack"
            title="Boring where it should be. Modern where it matters."
            lead="Chosen to keep the architecture understandable, reproducible, and deployable as a single read-only demo container."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {STACK.map((group) => (
              <div key={group.group} className="rounded-xl border border-mk-guide bg-mk-soft p-5">
                <h3 className="text-[15px] font-semibold text-mk-navy">{group.group}</h3>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {group.items.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-mk-guide bg-white px-2.5 py-1 text-xs font-medium text-mk-slate"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Open source & local run */}
      <section className="border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container py-16 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
            <div>
              <MarketingSectionHead
                eyebrow="Open source & local development"
                title="Run it yourself."
                lead="Averta is open source under the MIT License. The repository includes the full pipeline, database migrations, API, frontend, tests, and documentation."
              />
              <div className="mt-6 space-y-2 text-sm">
                <a href={GITHUB_DOCS.readme} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-lg border border-mk-guide bg-white px-3.5 py-2.5 font-medium text-mk-navy hover:border-[#b9d9d4]">
                  README &amp; quickstart <ExternalLink className="h-3.5 w-3.5 text-mk-muted" aria-hidden="true" />
                </a>
                <a href={GITHUB_DOCS.architecture} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-lg border border-mk-guide bg-white px-3.5 py-2.5 font-medium text-mk-navy hover:border-[#b9d9d4]">
                  Architecture <ExternalLink className="h-3.5 w-3.5 text-mk-muted" aria-hidden="true" />
                </a>
                <a href={GITHUB_DOCS.modelCard} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-lg border border-mk-guide bg-white px-3.5 py-2.5 font-medium text-mk-navy hover:border-[#b9d9d4]">
                  Model card <ExternalLink className="h-3.5 w-3.5 text-mk-muted" aria-hidden="true" />
                </a>
                <a href={GITHUB_DOCS.dataCard} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-lg border border-mk-guide bg-white px-3.5 py-2.5 font-medium text-mk-navy hover:border-[#b9d9d4]">
                  Data card <ExternalLink className="h-3.5 w-3.5 text-mk-muted" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-mk-muted">
                The hosted demo uses a committed compact synthetic snapshot and a single FastAPI
                container with the built React SPA; no database or secrets are required to explore it.
              </p>
            </div>
            <div className="space-y-4">
              {RUN_STEPS.map((step) => (
                <div key={step.label} className="overflow-hidden rounded-xl border border-mk-guide bg-[#081522] shadow-pop">
                  <div className="border-b border-white/10 px-4 py-2.5 font-mono text-[11px] text-mk-ink-muted">
                    {step.label}
                  </div>
                  <pre tabIndex={0} className="scroll-thin overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-[#c9d8e8]">
                    <code>{step.code}</code>
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-white">
        <div className="mk-container py-16">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-mk-guide bg-mk-soft p-6 sm:p-10 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <Eyebrow>Next</Eyebrow>
              <h2 className="mk-h2 mt-3 text-mk-navy">Explore the product or inspect the source.</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-mk-slate">
                The live demo is read-only and needs no sign-up. The repository contains the full
                pipeline and documentation.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/app" className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
                Open live demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
                GitHub <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

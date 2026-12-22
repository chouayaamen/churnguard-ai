import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { Link } from "react-router-dom";

import {
  CheckList,
  Eyebrow,
  MarketingSectionHead,
  ProductWindow,
} from "../../components/MarketingBits";
import { MARKETING_FACTS, MARKETING_SCREENSHOTS } from "../../lib/marketingFacts";
import { usePageMeta } from "../../lib/usePageMeta";

const F = MARKETING_FACTS;

const SECTIONS = [
  {
    id: "command-center",
    eyebrow: "01 · Revenue Command Center",
    title: "Start with the money at risk.",
    lead: "The opening briefing answers the questions a revenue leader asks first: how much MRR is exposed, what is renewing next, which accounts moved most in 30 days, and which segments carry the risk?",
    bullets: [
      "Five KPI tiles with prior-snapshot context: active accounts, total MRR, high-risk MRR exposure, MRR at risk, and renewals in the next three months.",
      "24-month MRR-at-risk trend filtered by plan, company size, and billing cycle - filters live in the URL.",
      "Risk movers (rising and falling), a risk × value bubble matrix, and segment breakdowns with direct drill-downs into filtered Accounts views.",
      "Scenario Lab with band, contact coverage, and assumed success rate controls, clearly labelled hypothetical with the API disclaimer kept visible.",
    ],
    answers: [
      `$${(F.highRiskMrr / 1000).toFixed(0)}K high-risk MRR (${(F.highRiskShareOfMrr * 100).toFixed(1)}% of total)`,
      "$2.39M renewing in the next 3 months",
      "Account #12136: 2.9% → 34.9% in 30 days",
    ],
    screenshot: MARKETING_SCREENSHOTS.overviewLight,
    alt: "Revenue Command Center in light theme showing KPI tiles, MRR at risk chart, renewal calendar, and Scenario Lab",
    ctaTo: "/app",
    ctaLabel: "Open Revenue Command Center",
    url: "averta-demo.onrender.com/app",
  },
  {
    id: "accounts",
    eyebrow: "02 · Accounts & Account 360",
    title: "Turn exposure into a triage queue.",
    lead: "Accounts Explorer is the operational workspace; Account 360 is the record page behind each row. Together they take a CSM from a filtered list to a specific account's drivers, signals, and suggested playbook.",
    bullets: [
      "Search by account ID, filter by risk band with live counts, plan, company size, and billing cycle; sort by priority, probability, MRR, renewal, or risk rank.",
      "Preset views such as High-risk renewals, Enterprise at risk, and Starter watchlist are just URLs - reload, bookmark, or share the exact slice.",
      "Quick-view drawer keeps list context with previous/next triage; bulk actions stay read-only: copy IDs or export the filtered CSV.",
      "Account 360 adds a sticky header, five key metrics, monthly risk trend, engagement and billing signals, sortable driver contributions, why-now summary, and context.",
    ],
    answers: [
      "Priority heuristic: risk 60% · value 25% · urgency 15%",
      "Server-streamed CSV for the full filtered set",
      "Playbooks are heuristic suggestions, not CRM actions",
    ],
    screenshot: MARKETING_SCREENSHOTS.accounts,
    alt: "Accounts workspace with search, risk-band tabs, filters, account table, and risk pills",
    ctaTo: "/app/accounts",
    ctaLabel: "Open Accounts",
    url: "averta-demo.onrender.com/app/accounts",
  },
  {
    id: "cohorts",
    eyebrow: "03 · Retention & Cohorts",
    title: "Read cohort churn honestly.",
    lead: "Cohort charts are easy to misread. Averta shows observed 60-day churn by first-observed cohort quarter and month index, while making censoring and low sample sizes explicit.",
    bullets: [
      "Eight cohorts from 2023-Q1 to 2024-Q4 across a selectable 3 to 24 month window.",
      "Observed churn uses only positive/negative labeled snapshots in fully observed months; censored months are excluded, not treated as zero.",
      "Cells with fewer than 25 observed accounts are suppressed; unobservable cells stay blank and explain why on selection.",
      "Summary table, latest-cohort tile, supporting KPIs, and a direct link to the high-risk Accounts worklist.",
    ],
    answers: [
      "8 quarterly cohorts · 14,971 accounts in view",
      "3.9% observed churn across 139,403 labeled snapshots",
      "Peak visible cell around 8.3% (2023-Q2, M11)",
    ],
    screenshot: MARKETING_SCREENSHOTS.cohorts,
    alt: "Retention and Cohorts page showing the cohort churn heatmap, summary table, and latest cohort tiles",
    ctaTo: "/app/cohorts",
    ctaLabel: "Open Retention & Cohorts",
    url: "averta-demo.onrender.com/app/cohorts",
  },
  {
    id: "model-lab",
    eyebrow: "04 · Model Lab",
    title: "Interrogate the model, not just its score.",
    lead: "Model Lab keeps evaluation methodology, threshold economics, explainability, drift monitoring, lineage, and limitations in one transparent workspace for technical reviewers and business owners alike.",
    bullets: [
      "Performance: candidate comparison, held-out test metrics, confusion matrix, calibration curve, monthly stability, and 7-fold rolling-origin backtest.",
      "Threshold Lab: adjust missed-churner cost, outreach cost, and capacity reference; curves and precision/recall/contact metrics recompute from validation and test predictions.",
      "Explainability: global SHAP and permutation importance plus local SHAP and baseline-replacement explanations for selected accounts.",
      "Monitoring & Drift and Data & Pipeline: score and feature PSI against 0.10/0.25 references, monthly score vs observed churn, dataset manifest, splits, feature groups, and lineage.",
    ],
    answers: [
      `Test ROC-AUC ${F.model.testRocAuc.toFixed(3)} · PR-AUC ${F.model.testPrAuc.toFixed(3)} · Brier ${F.model.testBrier.toFixed(4)}`,
      "Top-5% ranking captures 21.1% of churners (4.22× lift)",
      `7 backtest folds · mean ROC-AUC ${F.model.backtestMeanRocAuc.toFixed(3)} · PSI ${F.model.scorePsi.toFixed(4)}`,
    ],
    screenshot: MARKETING_SCREENSHOTS.modelThreshold,
    alt: "Model Lab Threshold Lab with cost and capacity controls beside precision, recall, contact rate, and cost curves",
    ctaTo: "/app/model",
    ctaLabel: "Open Model Lab",
    url: "averta-demo.onrender.com/app/model?tab=threshold",
  },
  {
    id: "ask-averta",
    eyebrow: "05 · Ask Averta",
    title: "Ask follow-ups in plain English.",
    lead: "Ask Averta is a grounded generative-UI analyst. It pairs the question with a compact analytics snapshot and renders the answer from an allowlisted OpenUI component library, so responses are interactive interfaces rather than walls of text.",
    bullets: [
      "Answers compose KPI rows, data tables, bar and trend charts, callouts, follow-up suggestions, and linked account cards.",
      "Works without an API key: deterministic demo templates answer from the real analytics snapshot, streaming through the same UI.",
      "When configured with OpenUI Gateway, the model streams OpenUI Lang that is validated and corrected against the component library; errors are shown verbatim with a short fix hint.",
      "Grounded guardrails: approved components only, no raw HTML, no database writes, rate-limited, and synthetic/non-causal framing preserved.",
    ],
    answers: [
      "10 allowlisted OpenUI components",
      "Demo templates work offline / without secrets",
      "Contextual account questions supported via /app/assistant?account=ID",
    ],
    screenshot: MARKETING_SCREENSHOTS.assistant,
    alt: "Ask Averta page with a streamed answer showing KPI tiles, a bar chart, and exposure tables",
    ctaTo: "/app/assistant",
    ctaLabel: "Try Ask Averta",
    url: "averta-demo.onrender.com/app/assistant",
  },
];

const SUBNAV = [
  { id: "command-center", label: "Command Center" },
  { id: "accounts", label: "Accounts & Account 360" },
  { id: "cohorts", label: "Cohorts" },
  { id: "model-lab", label: "Model Lab" },
  { id: "ask-averta", label: "Ask Averta" },
];

export default function Product() {
  usePageMeta(
    "Product - Averta",
    "Explore Averta's five surfaces: Revenue Command Center, Accounts & Account 360, Retention & Cohorts, Model Lab, and Ask Averta.",
  );
  return (
    <>
      {/* Hero */}
      <section className="mk-grid-lines border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container pb-14 pt-14 sm:pb-16 sm:pt-20">
          <div className="max-w-3xl">
            <Eyebrow>Product overview</Eyebrow>
            <h1 className="mk-h2 mt-4 text-mk-navy sm:text-[44px] sm:leading-[1.08]">
              Five surfaces.{" "}
              <span className="text-mk-muted">One retention briefing.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-mk-slate">
              Averta is a read-only churn-risk workspace demonstrated on the synthetic InsightFlow
              portfolio. Every surface answers a different question in the same flow: exposure,
              prioritization, explanation, proof, and follow-up.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/app" className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
                Open live demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link to="/model-and-data" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
                Read model &amp; data notes
              </Link>
            </div>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-mk-muted">
              <span>No sign-up</span>
              <span>Read-only workspace</span>
              <span>Synthetic data · snapshot {F.snapshotDate}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Sticky anchor subnav */}
      <nav
        aria-label="Product sections"
        className="sticky top-16 z-40 border-b border-mk-guide bg-white/95 backdrop-blur"
      >
        <div className="mk-container">
          <ul className="scroll-thin flex gap-1 overflow-x-auto py-2.5">
            {SUBNAV.map((item) => (
              <li key={item.id} className="shrink-0">
                <a
                  href={`#${item.id}`}
                  className="inline-flex items-center rounded-full border border-transparent px-3 py-1.5 text-[13px] font-medium text-mk-slate transition-colors hover:border-mk-guide hover:bg-mk-soft hover:text-mk-navy"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      {/* Capability sections */}
      {SECTIONS.map((section, index) => (
        <section
          key={section.id}
          id={section.id}
          className={`scroll-mt-32 border-b border-mk-guide ${index % 2 === 0 ? "bg-white" : "bg-mk-paper-soft"}`}
        >
          <div className="mk-container py-16 sm:py-20 lg:py-24">
            <div
              className={`grid min-w-0 items-center gap-10 lg:grid-cols-2 lg:gap-14 ${
                index % 2 === 1 ? "lg:[&>*:first-child]:order-2" : ""
              }`}
            >
              <div className="min-w-0">
                <Eyebrow>{section.eyebrow}</Eyebrow>
                <h2 className="mk-h2 mt-3 text-mk-navy">{section.title}</h2>
                <p className="mt-4 text-[16px] leading-relaxed text-mk-slate">{section.lead}</p>
                <CheckList items={section.bullets} className="mt-6" />
                <div className="mt-6">
                  <p className="mk-eyebrow text-mk-muted">What it answers</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {section.answers.map((answer) => (
                      <span
                        key={answer}
                        className="inline-flex items-center gap-1.5 rounded-full border border-mk-guide bg-white px-3 py-1.5 text-xs font-medium text-mk-slate"
                      >
                        <Check className="h-3 w-3 text-mk-teal" aria-hidden="true" />
                        {answer}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-7 flex flex-wrap items-center gap-4">
                  <Link to={section.ctaTo} className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
                    {section.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link to="/app/model?tab=limitations" className="inline-flex items-center gap-1.5 text-sm font-medium text-mk-teal hover:underline">
                    Read the limits <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
              <div className="min-w-0">
                <ProductWindow src={section.screenshot} alt={section.alt} url={section.url} />
                <p className="mt-3 text-center text-xs text-mk-muted">
                  Real screenshot from the synthetic demo · snapshot {F.snapshotDate}
                </p>
              </div>
            </div>
          </div>
        </section>
      ))}

      {/* Final CTA */}
      <section className="bg-white">
        <div className="mk-container py-16 lg:py-20">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-mk-guide bg-mk-soft p-6 sm:p-10 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <Eyebrow>Ready to explore?</Eyebrow>
              <h2 className="mk-h2 mt-3 text-mk-navy">Open the live workspace.</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-mk-slate">
                No sign-up. Read-only. Every account, event, and outcome is synthetic.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/app" className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
                Open live demo <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link to="/model-and-data" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
                Model &amp; data
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

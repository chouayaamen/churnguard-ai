import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Database,
  Expand,
  FlaskConical,
  Gauge,
  Layers,
  LayoutDashboard,
  Lock,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import {
  CheckList,
  Eyebrow,
  MarketingCta,
  MarketingSectionHead,
  ProductWindow,
  SignalArtwork,
} from "../../components/MarketingBits";
import { Dialog } from "../../components/ui";
import { MARKETING_FACTS, MARKETING_SCREENSHOTS } from "../../lib/marketingFacts";
import { GITHUB_DOCS, GITHUB_URL } from "../../lib/navigation";
import { usePageMeta } from "../../lib/usePageMeta";

const F = MARKETING_FACTS;
const M = F.model;

interface BentoItem {
  id: string;
  eyebrow: string;
  title: string;
  copy: string;
  features: string[];
  ctaTo: string;
  ctaLabel: string;
  screenshot: string;
  screenshotAlt: string;
  icon: typeof LayoutDashboard;
  dialogIntro: string;
}

const BENTO_ITEMS: BentoItem[] = [
  {
    id: "command-center",
    eyebrow: "01 · Overview",
    title: "Revenue Command Center",
    copy: "Start with the money. Exposure, renewals, risk movers, segment risk, and a clearly labelled what-if Scenario Lab in one briefing.",
    features: [
      "Five KPI tiles with prior-snapshot context: accounts, MRR, high-risk exposure, MRR at risk, and renewals.",
      "24-month MRR-at-risk trend and a 12-month renewal calendar stacked by predicted risk band.",
      "Biggest 30-day risk movers, a risk × value bubble matrix, and segment breakdowns that drill into filtered accounts.",
      "Scenario Lab estimates hypothetical MRR preserved from band, contact coverage, and assumed success rate.",
    ],
    ctaTo: "/app",
    ctaLabel: "Open Revenue Command Center",
    screenshot: MARKETING_SCREENSHOTS.overviewLight,
    screenshotAlt: "Averta Revenue Command Center showing KPI tiles, MRR at risk trend, and Scenario Lab",
    icon: LayoutDashboard,
    dialogIntro:
      "The Command Center is a portfolio briefing for revenue leaders: it shows where MRR is exposed, what is renewing, which accounts moved most in 30 days, and what a hypothetical retention scenario would imply.",
  },
  {
    id: "accounts",
    eyebrow: "02 · Accounts & Account 360",
    title: "From worklist to the why",
    copy: "A dense, readable account workspace with URL-addressable filters, a quick-view drawer, and a complete account intelligence record.",
    features: [
      "Search, risk bands, plan/size/billing filters, six sorts, pagination, preset views, and shareable URLs.",
      "Quick-view drawer with previous/next triage, top drivers, and suggested playbook without losing list context.",
      "Account 360: monthly risk trend vs threshold, engagement and billing signals, driver contributions, and plain-English why-now.",
      "Read-only bulk actions: copy account IDs or export the filtered set to CSV from the server.",
    ],
    ctaTo: "/app/accounts",
    ctaLabel: "Open Accounts",
    screenshot: MARKETING_SCREENSHOTS.accounts,
    screenshotAlt: "Averta Accounts workspace with filters, dense account table, and risk pills",
    icon: Users,
    dialogIntro:
      "Accounts Explorer is built for repeated triage, and Account 360 is the record workspace behind each row. Every view lives in the URL so the exact slice can be reloaded, bookmarked, or shared.",
  },
  {
    id: "cohorts",
    eyebrow: "03 · Retention & Cohorts",
    title: "Cohort churn without fiction",
    copy: "Observed 60-day churn by first-observed cohort quarter and month since first snapshot, with censoring and small cells handled honestly.",
    features: [
      "Eight quarterly cohorts (2023-Q1 to 2024-Q4) by month index, with a selectable 3-24 month window.",
      "Cells with fewer than 25 observed accounts are suppressed; censored or not-yet-observed cells stay blank.",
      "Selectable heatmap cells expose rate, churner count, and sample size; a full summary table remains available.",
      "Latest cohort tile and a direct worklist link into high-risk accounts.",
    ],
    ctaTo: "/app/cohorts",
    ctaLabel: "Open Retention & Cohorts",
    screenshot: MARKETING_SCREENSHOTS.cohorts,
    screenshotAlt: "Averta Retention and Cohorts page with observed churn heatmap and cohort summary",
    icon: Layers,
    dialogIntro:
      "Cohort analysis on synthetic panel data is easy to misread. Averta shows only fully observed labels in the rates, suppresses noisy cells, and leaves unobservable cells blank instead of zero.",
  },
  {
    id: "model-lab",
    eyebrow: "04 · Model Lab",
    title: "A model you can interrogate",
    copy: "Performance, threshold economics, local and global explanations, PSI drift, dataset lineage, and limitations - all one click from the workspace.",
    features: [
      "Candidate comparison, held-out test metrics, calibration curve, monthly stability, and 7-fold rolling-origin backtest.",
      "Threshold Lab with live cost/capacity controls; cutoffs are chosen on validation and evaluated on test.",
      "Global SHAP and permutation importance plus local SHAP and baseline-replacement explanations.",
      "Monitoring & Drift with score and feature PSI, band-share shifts, and Data & Pipeline lineage.",
    ],
    ctaTo: "/app/model",
    ctaLabel: "Open Model Lab",
    screenshot: MARKETING_SCREENSHOTS.modelThreshold,
    screenshotAlt: "Averta Model Lab Threshold Lab with precision, recall, contact rate, and cost curves",
    icon: FlaskConical,
    dialogIntro:
      "Model Lab keeps the evaluation methodology visible: chronological splits with a 61-day embargo, selection on validation PR-AUC, one test evaluation, validation-derived thresholds, and honest limitations.",
  },
  {
    id: "ask-averta",
    eyebrow: "05 · Ask Averta",
    title: "Plain-English questions, grounded UI answers",
    copy: "Ask Averta pairs a question with a compact analytics snapshot and streams an interactive answer built from an allowlisted OpenUI component library.",
    features: [
      "Answers render as KPI tiles, tables, charts, callouts, follow-ups, and linked account cards - never raw HTML.",
      "Works without an API key: deterministic demo templates are generated from the real analytics snapshot.",
      "Optional live AI through OpenUI Gateway with streaming, validation, and gateway error hints.",
      "Explore-selected accounts, model performance, cohorts, threshold economics, and more.",
    ],
    ctaTo: "/app/assistant",
    ctaLabel: "Try Ask Averta",
    screenshot: MARKETING_SCREENSHOTS.assistant,
    screenshotAlt: "Ask Averta conversation rendering an OpenUI answer with KPI tiles, chart, and tables",
    icon: Sparkles,
    dialogIntro:
      "Ask Averta is a grounded generative-UI analyst. The hosted demo runs deterministic demo templates so it works without secrets; when configured, OpenUI Gateway streams OpenUI Lang and corrects invalid output against Averta's component library.",
  },
];

const PROOF_POINTS = [
  {
    id: "accounts",
    value: F.accountsScored.toLocaleString("en-US"),
    label: "Scored accounts",
    detailTitle: `${F.accountsScored.toLocaleString("en-US")} accounts · $${(F.totalMrr / 1_000_000).toFixed(2)}M MRR`,
    detailBody:
      "The latest scored snapshot covers every active account in the synthetic InsightFlow panel, including plan mix, billing cycle, company size, MRR, renewal timing, and top risk driver.",
    bullets: [
      `${F.highRiskAccounts.toLocaleString("en-US")} high-risk accounts carrying $${(F.highRiskMrr / 1000).toFixed(0)}K MRR exposure (${(F.highRiskShareOfMrr * 100).toFixed(1)}% of total MRR).`,
      `${F.mediumRiskAccounts.toLocaleString("en-US")} medium-risk and ${F.lowRiskAccounts.toLocaleString("en-US")} low-risk accounts complete the portfolio.`,
      "$2.39M renews in the next three months across 8,422 accounts; $562.4K of that is high-risk MRR.",
    ],
    link: "/app",
    linkLabel: "Explore the live portfolio",
  },
  {
    id: "exposure",
    value: F.highRiskAccounts.toLocaleString("en-US"),
    label: "High-risk accounts",
    detailTitle: `$${(F.highRiskMrr / 1000).toFixed(0)}K high-risk MRR exposure`,
    detailBody:
      "High risk means predicted 60-day churn probability at or above the validation-derived cost-optimal threshold of 5.61%. Risk bands come from validation scores and are evaluated on the held-out test split.",
    bullets: [
      "$562,437 high-risk MRR = 16.0% of total MRR; high + medium MRR at risk is $652,514 (18.5%).",
      "Test actual churn rates by band: high 9.38%, medium 5.95%, low 2.22%.",
      "Renewal timing, payment recency, and failed payments are visible drivers on Account 360.",
    ],
    link: "/app/accounts?risk_band=high&sort=priority_desc",
    linkLabel: "Open high-risk accounts",
  },
  {
    id: "model",
    value: M.testRocAuc.toFixed(3),
    label: "Test ROC-AUC",
    detailTitle: `ROC-AUC ${M.testRocAuc.toFixed(3)} · PR-AUC ${M.testPrAuc.toFixed(3)} · Brier ${M.testBrier.toFixed(4)}`,
    detailBody:
      "A regularized HistGradientBoosting classifier is selected on validation PR-AUC, then evaluated once on the chronological test split. Because churn is rare (3.84% base rate), precision is modest and probabilities are ranking signals.",
    bullets: [
      `At the ${(M.decisionThreshold * 100).toFixed(2)}% validation threshold: test precision ${(M.precisionAtThreshold * 100).toFixed(1)}% and recall ${(M.recallAtThreshold * 100).toFixed(1)}%.`,
      `7-fold rolling-origin backtest mean ROC-AUC ${M.backtestMeanRocAuc.toFixed(3)}, PR-AUC ${M.backtestMeanPrAuc.toFixed(3)}, Brier ${M.backtestMeanBrier.toFixed(4)}.`,
      "Calibration was tested and deliberately not layered on after validation-fitted isotonic degraded test PR-AUC.",
    ],
    link: "/app/model?tab=performance",
    linkLabel: "Inspect Model Lab performance",
  },
  {
    id: "lift",
    value: `${M.top5Lift.toFixed(2)}×`,
    label: "Top-5% churn capture lift",
    detailTitle: `Top 5% ranking captures ${(M.top5Recall * 100).toFixed(1)}% of churners`,
    detailBody:
      "Ranking accounts by predicted probability concentrates churners: the top 3,525 test accounts (5% of rows) capture 572 of 2,710 churners, 4.22× the base churn rate.",
    bullets: [
      `Top-5% precision ${(M.top5Precision * 100).toFixed(1)}% at ${(M.top5Lift).toFixed(2)}× lift over the 3.84% base rate.`,
      `Score drift is moderate: PSI ${M.scorePsi.toFixed(4)} against 0.10 / 0.25 reference thresholds.`,
      "Drivers, playbooks, and scenarios are explicitly non-causal decision support over synthetic data.",
    ],
    link: "/app/model?tab=drift",
    linkLabel: "Inspect monitoring & drift",
  },
];

const ARCH_STEPS = [
  { label: "Generate", sub: "Faker + NumPy", icon: Database },
  { label: "Validate", sub: "15-rule suite", icon: ShieldCheck },
  { label: "Snapshots & labels", sub: "163,333 rows", icon: Layers },
  { label: "Train & backtest", sub: "HistGradientBoosting", icon: FlaskConical },
  { label: "Explain", sub: "SHAP + permutation", icon: Sparkles },
  { label: "Score", sub: "12,138 accounts", icon: Gauge },
  { label: "Serve", sub: "FastAPI + React", icon: Terminal },
];

const STACK_ITEMS = [
  "Python",
  "FastAPI",
  "PostgreSQL 17",
  "Parquet",
  "scikit-learn",
  "SHAP",
  "React",
  "TypeScript",
  "OpenUI",
];

export default function Home() {
  usePageMeta(
    "Averta - Know which accounts are slipping before renewal",
    "Averta is the churn-risk briefing workspace for B2B SaaS revenue and customer-success teams, demonstrated on the synthetic InsightFlow portfolio.",
  );
  const [activeBento, setActiveBento] = useState<BentoItem | null>(null);
  const [activeProof, setActiveProof] = useState(0);
  const proof = PROOF_POINTS[activeProof];

  return (
    <>
      {/* ================================================================ */}
      {/* Hero                                                             */}
      {/* ================================================================ */}
      <section className="mk-ink-grid relative overflow-hidden bg-mk-ink text-mk-text">
        <SignalArtwork className="absolute -right-24 top-0 h-full w-auto max-w-none opacity-90 lg:right-0 lg:w-[58%]" />
        <div className="mk-container relative pb-16 pt-16 sm:pb-20 sm:pt-20 lg:pb-24 lg:pt-24">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-mk-ink-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-mk-bright" aria-hidden="true" />
              Synthetic InsightFlow portfolio · {F.accountsScored.toLocaleString("en-US")} scored accounts · snapshot {F.snapshotDate}
            </span>
            <h1 className="mk-hero-h1 mt-6 text-mk-text">
              Know which accounts are slipping{" "}
              <span className="text-[#c4b5fd]">— before renewal.</span>
            </h1>
            <p className="mk-lead mt-6 max-w-2xl">
              Averta turns account-level churn probabilities into a revenue briefing: where MRR is
              exposed, which accounts deserve attention first, why the model flagged them, and what
              a team could review next.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <MarketingCta to="/app" variant="ink">
                Open live demo
              </MarketingCta>
              <MarketingCta to="/product" variant="inkSecondary">
                Explore the product
              </MarketingCta>
            </div>
            <p className="mt-5 text-xs text-mk-ink-muted">
              No sign-up · Read-only workspace · Fully synthetic data
            </p>
          </div>

          <div className="relative mt-12 lg:mt-16">
            <ProductWindow
              src={MARKETING_SCREENSHOTS.overviewDark}
              alt="Averta Revenue Command Center in dark theme with KPI tiles, MRR at risk over time, and Scenario Lab"
              url="averta-demo.onrender.com/app"
              priority
            />
            <div className="absolute -right-3 top-24 hidden w-52 rounded-xl border border-white/10 bg-[#0b1b2e]/95 p-3.5 shadow-pop backdrop-blur xl:block">
              <p className="mk-eyebrow text-mk-bright">High-risk MRR</p>
              <p className="mt-1 text-xl font-semibold text-mk-text tabular">
                ${(F.highRiskMrr / 1000).toFixed(0)}K
              </p>
              <p className="mt-0.5 text-xs text-mk-ink-muted">16.0% of total MRR · 2,703 accounts</p>
            </div>
            <div className="absolute -left-4 top-1/2 hidden w-56 rounded-xl border border-white/10 bg-[#0b1b2e]/95 p-3.5 shadow-pop backdrop-blur xl:block">
              <p className="mk-eyebrow text-mk-bright">Rising risk</p>
              <p className="mt-1 text-sm font-semibold text-mk-text">Account #12136 · +32.0 pts</p>
              <p className="mt-0.5 text-xs text-mk-ink-muted">
                2.9% → 34.9% in 30 days · renewal in 12 days
              </p>
            </div>
            <div className="absolute -bottom-5 right-10 hidden w-56 rounded-xl border border-white/10 bg-[#0b1b2e]/95 p-3.5 shadow-pop backdrop-blur xl:block">
              <p className="mk-eyebrow text-mk-bright">Renewal window</p>
              <p className="mt-1 text-sm font-semibold text-mk-text">$2.39M next 3 months</p>
              <p className="mt-0.5 text-xs text-mk-ink-muted">8,422 accounts · $562.4K high-risk</p>
            </div>
          </div>
        </div>
      </section>

      {/* Stack strip */}
      <div className="border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container flex flex-wrap items-center justify-center gap-x-6 gap-y-2 py-5 text-xs text-mk-muted">
          <span className="mk-eyebrow text-mk-slate">Built with</span>
          {STACK_ITEMS.map((item) => (
            <span key={item} className="font-medium text-mk-slate">
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* ================================================================ */}
      {/* Problem                                                          */}
      {/* ================================================================ */}
      <section className="mk-grid-lines bg-mk-paper">
        <div className="mk-container py-20 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start">
            <MarketingSectionHead
              eyebrow="The retention gap"
              title={
                <>
                  A churn score is not a briefing.{" "}
                  <span className="text-mk-muted">Averta connects the exposure, the reason, and the next review.</span>
                </>
              }
              lead="Most teams can find a risk score somewhere. The harder questions are operational: how much recurring revenue sits behind it, why this account is flagged now, and what a human should check before renewal."
            />
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {[
                {
                  icon: BarChart3,
                  title: "Exposure",
                  body: "Where is recurring revenue at risk, what is renewing soon, and which segments carry the largest high-risk MRR?",
                },
                {
                  icon: Sparkles,
                  title: "Reason",
                  body: "Which billing, engagement, and renewal signals pushed this account up - and how did its risk move month over month?",
                },
                {
                  icon: Check,
                  title: "Next review",
                  body: "What should a CSM check first? Suggested playbooks stay heuristic, read-only, and clearly separated from causal claims.",
                },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-mk-guide bg-mk-soft p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-mk-guide bg-white text-mk-teal">
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold text-mk-navy">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-mk-slate">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-mk-guide pt-6 text-sm text-mk-slate">
            <p>
              Built on a synthetic 15,000-account B2B SaaS portfolio, with every metric inspectable
              in the public Model Lab.
            </p>
            <Link to="/product" className="inline-flex items-center gap-1.5 font-medium text-mk-teal hover:underline">
              See how the workspace works <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ================================================================ */}
      {/* Product bento                                                    */}
      {/* ================================================================ */}
      <section id="product" className="border-t border-mk-guide bg-mk-paper">
        <div className="mk-container py-20 lg:py-24">
          <MarketingSectionHead
            eyebrow="The product"
            title={
              <>
                One workspace.{" "}
                <span className="text-mk-muted">From portfolio exposure to account-level evidence.</span>
              </>
            }
            lead="Six focused surfaces share one design system, one snapshot, and one vocabulary. Open any card to see what the live surface does."
            align="center"
          />
          <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-6">
            {BENTO_ITEMS.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-haspopup="dialog"
                onClick={() => setActiveBento(item)}
                className={`group flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-mk-guide bg-white p-5 text-left transition duration-150 hover:border-[#d8ccf8] hover:shadow-[0_12px_32px_-20px_rgba(6,27,49,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mk-teal sm:p-6 ${
                  index === 0 ? "xl:col-span-4" : index === 1 ? "xl:col-span-2" : "xl:col-span-2"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="mk-eyebrow text-mk-teal">{item.eyebrow}</p>
                      <h3 className="mk-h3 mt-2 text-mk-navy">{item.title}</h3>
                    </div>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-mk-guide bg-mk-soft text-mk-slate transition-colors group-hover:border-[#d8ccf8] group-hover:text-mk-teal">
                      <Expand className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-mk-slate">{item.copy}</p>
                </div>
                <div className="relative mt-6 h-36 overflow-hidden rounded-lg border border-mk-guide bg-mk-soft sm:h-44">
                  <img
                    src={item.screenshot}
                    alt=""
                    aria-hidden="true"
                    width={1440}
                    height={900}
                    loading="lazy"
                    decoding="async"
                    className="absolute left-0 top-0 w-[185%] max-w-none rounded-tl-lg sm:w-[160%]"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white/90 to-transparent" aria-hidden="true" />
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-mk-slate">Open details</span>
                  <ArrowUpRight className="h-4 w-4 text-mk-teal transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
              </button>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link to="/product" className="inline-flex items-center gap-1.5 text-sm font-medium text-mk-teal hover:underline">
              Explore the full product overview <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Bento detail dialog */}
      <Dialog
        open={activeBento !== null}
        onClose={() => setActiveBento(null)}
        title={activeBento?.title ?? ""}
        description={activeBento?.eyebrow}
        size="lg"
        footer={
          activeBento ? (
            <>
              <button
                type="button"
                onClick={() => setActiveBento(null)}
                className="av-btn av-btn-ghost av-btn-sm"
              >
                Close
              </button>
              <Link
                to={`/product#${activeBento.id}`}
                className="av-btn av-btn-secondary av-btn-sm"
                onClick={() => setActiveBento(null)}
              >
                Read more
              </Link>
              <Link
                to={activeBento.ctaTo}
                className="av-btn av-btn-primary av-btn-sm"
                onClick={() => setActiveBento(null)}
              >
                {activeBento.ctaLabel} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </>
          ) : null
        }
      >
        {activeBento ? (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-ink-2">{activeBento.dialogIntro}</p>
            <ProductWindow
              src={activeBento.screenshot}
              alt={activeBento.screenshotAlt}
              url={activeBento.ctaTo}
            />
            <div>
              <h3 className="text-sm font-semibold text-ink">What the live surface does</h3>
              <CheckList items={activeBento.features} tone="light" className="mt-3" />
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* ================================================================ */}
      {/* Proof metrics                                                    */}
      {/* ================================================================ */}
      <section className="border-y border-mk-guide bg-mk-paper-soft">
        <div className="mk-container py-20 lg:py-24">
          <MarketingSectionHead
            eyebrow="Proof, not promises"
            title={
              <>
                Real numbers from the synthetic snapshot.{" "}
                <span className="text-mk-muted">Nothing is hard-coded fiction.</span>
              </>
            }
            lead="Every figure on this page is computed from the same artifacts that power the live app. Select a metric to see what it means and how to inspect it."
            align="center"
          />
          <div
            role="tablist"
            aria-label="Proof metrics"
            className="mx-auto mt-10 grid max-w-5xl grid-cols-2 border-y border-mk-guide lg:grid-cols-4"
          >
            {PROOF_POINTS.map((point, index) => {
              const active = index === activeProof;
              return (
                <button
                  key={point.id}
                  type="button"
                  role="tab"
                  id={`proof-tab-${point.id}`}
                  aria-selected={active}
                  aria-controls="proof-panel"
                  tabIndex={active ? 0 : -1}
                  onClick={() => setActiveProof(index)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                      event.preventDefault();
                      const next =
                        event.key === "ArrowRight"
                          ? (index + 1) % PROOF_POINTS.length
                          : (index - 1 + PROOF_POINTS.length) % PROOF_POINTS.length;
                      setActiveProof(next);
                      document.getElementById(`proof-tab-${PROOF_POINTS[next].id}`)?.focus();
                    }
                  }}
                  className={`border-b-2 px-4 py-6 text-left transition-colors sm:px-6 ${
                    active
                      ? "border-mk-teal text-mk-navy"
                      : "border-transparent text-mk-muted hover:text-mk-slate"
                  }`}
                >
                  <span className="block text-[34px] font-semibold leading-none tracking-[-0.03em] tabular sm:text-[44px] lg:text-[48px]">
                    {point.value}
                  </span>
                  <span className="mt-2 block text-xs font-medium sm:text-sm">{point.label}</span>
                </button>
              );
            })}
          </div>
          <div
            id="proof-panel"
            role="tabpanel"
            aria-labelledby={`proof-tab-${proof.id}`}
            className="mx-auto mt-8 grid max-w-5xl gap-8 rounded-xl border border-mk-guide bg-white p-6 sm:p-8 lg:grid-cols-[1.1fr_1fr]"
          >
            <div>
              <h3 className="mk-h3 text-mk-navy">{proof.detailTitle}</h3>
              <p className="mt-3 text-sm leading-relaxed text-mk-slate sm:text-[15px]">{proof.detailBody}</p>
              <Link
                to={proof.link}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-mk-teal hover:underline"
              >
                {proof.linkLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <CheckList items={[...proof.bullets]} tone="light" />
          </div>
          <p className="mt-5 text-center text-xs text-mk-muted">
            Snapshot {F.snapshotDate} · InsightFlow is a fictional company · All data is synthetic.
          </p>
        </div>
      </section>

      {/* ================================================================ */}
      {/* Ask Averta highlight                                             */}
      {/* ================================================================ */}
      <section className="bg-mk-paper">
        <div className="mk-container py-20 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="min-w-0">
              <MarketingSectionHead
                eyebrow="Ask Averta"
                title={
                  <>
                    Ask in plain English.{" "}
                    <span className="text-mk-muted">Get a grounded interface back.</span>
                  </>
                }
                lead="Ask Averta is not a free-form chatbot. It pairs your question with a compact analytics snapshot and returns an interactive answer built from an allowlisted OpenUI component library."
              />
              <CheckList
                className="mt-6"
                items={[
                  "Interactive answers: KPI tiles, tables, charts, callouts, follow-ups, and linked account cards.",
                  "Grounded in the same analytics endpoints that power the dashboard - no invented metrics.",
                  "Deterministic demo templates work without an API key; live OpenUI Gateway streaming is optional.",
                ]}
              />
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/app/assistant" className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
                  Try Ask Averta <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link to="/app/model?tab=limitations" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
                  Read the limits
                </Link>
              </div>
            </div>
            <div className="min-w-0">
              <ProductWindow
                src={MARKETING_SCREENSHOTS.assistant}
                alt="Ask Averta demo answer: High-risk MRR by segment with KPI tiles, bar chart, and exposure tables"
                url="averta-demo.onrender.com/app/assistant"
              />
              <p className="mt-3 text-center text-xs text-mk-muted">
                Demo answer rendered from a deterministic template - no model call required.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================ */}
      {/* Architecture dark band                                           */}
      {/* ================================================================ */}
      <section className="mk-ink-grid bg-mk-ink text-mk-text">
        <div className="mk-container py-20 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start">
            <div className="min-w-0">
              <MarketingSectionHead
                eyebrow="Under the hood"
                tone="ink"
                title={
                  <>
                    A reproducible pipeline{" "}
                    <span className="text-mk-ink-muted">behind every score.</span>
                  </>
                }
                lead="From a fixed-seed synthetic generation run to a scored account snapshot, each stage is scripted, versioned, and documented. No hand-edited metrics, no hidden spreadsheet."
              />
              <div className="mt-8 grid gap-2.5 sm:grid-cols-2">
                {ARCH_STEPS.map((step, index) => (
                  <div
                    key={step.label}
                    className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2.5"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-mk-border bg-[#0b1b2e] text-mk-bright">
                      <step.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-mk-text">
                        <span className="mr-1.5 font-mono text-[11px] text-mk-ink-muted">{String(index + 1).padStart(2, "0")}</span>
                        {step.label}
                      </p>
                      <p className="truncate text-xs text-mk-ink-muted">{step.sub}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="min-w-0 space-y-4">
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#081522] shadow-window">
                <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5 text-xs text-mk-ink-muted">
                  <Terminal className="h-3.5 w-3.5 text-mk-bright" aria-hidden="true" />
                  <span className="font-mono">pipeline / reproduce</span>
                </div>
                <pre tabIndex={0} className="scroll-thin overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-[#c9d8e8] sm:text-xs">
                  <code>{`uv run churnguard-generate --config config/generation.yaml
uv run churnguard-build-analytics --json
uv run churnguard-export-dataset --json
uv run churnguard-train --json
uv run churnguard-explain --json
uv run churnguard-score --json`}</code>
                </pre>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  [F.dataset.accounts.toLocaleString("en-US"), "synthetic accounts"],
                  ["27.9M", "activity events"],
                  [F.dataset.snapshots.toLocaleString("en-US"), "monthly snapshots"],
                  ["24", "months of history"],
                ].map(([value, label]) => (
                  <div key={label} className="rounded-lg border border-white/10 bg-white/[0.035] px-3 py-3">
                    <p className="text-lg font-semibold text-mk-text tabular">{value}</p>
                    <p className="mt-0.5 text-[11px] leading-4 text-mk-ink-muted">{label}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={GITHUB_DOCS.architecture} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-mk-bright hover:underline">
                  Architecture docs <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                <span className="text-mk-ink-muted" aria-hidden="true">·</span>
                <Link to="/model-and-data" className="inline-flex items-center gap-1.5 text-xs font-medium text-mk-bright hover:underline">
                  Model &amp; data notes <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================ */}
      {/* Honest by design                                                 */}
      {/* ================================================================ */}
      <section id="honest" className="bg-mk-paper">
        <div className="mk-container py-20 lg:py-24">
          <MarketingSectionHead
            eyebrow="Honest by design"
            title={
              <>
                Decision support, with the caveats kept in view.{" "}
                <span className="text-mk-muted">Not hidden in a footnote.</span>
              </>
            }
            lead="Churn prediction on synthetic data is a demonstration, not a crystal ball. Averta builds that into the interface instead of pretending otherwise."
            align="center"
          />
          <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                icon: Database,
                title: "Synthetic data only",
                body: "Every account, event, invoice, and outcome is generated. InsightFlow is fictional and no real customer records are used.",
              },
              {
                icon: Layers,
                title: "Censoring & suppression",
                body: "Observed churn rates use only fully observed labels; cells below 25 accounts are suppressed and unobservable cells stay blank, not zero.",
              },
              {
                icon: FlaskConical,
                title: "Associations, not causes",
                body: "Drivers, playbooks, and the Scenario Lab describe model behavior or what-if arithmetic. They are not causal treatment effects.",
              },
              {
                icon: Lock,
                title: "Read-only by design",
                body: "The demo never contacts customers, edits account state, or changes scores. Playbooks stay suggestions for a human to review.",
              },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border border-mk-guide bg-mk-soft p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-mk-guide bg-white text-mk-teal">
                  <item.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[15px] font-semibold text-mk-navy">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-mk-slate">{item.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link to="/model-and-data#limits" className="inline-flex items-center gap-1.5 text-sm font-medium text-mk-teal hover:underline">
              Read the full model &amp; data notes <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ================================================================ */}
      {/* Final CTA                                                        */}
      {/* ================================================================ */}
      <section className="bg-mk-paper-soft pb-20 pt-4 lg:pb-24">
        <div className="mk-container">
          <div className="mk-ink-grid relative overflow-hidden rounded-2xl bg-mk-ink px-6 py-12 text-center text-mk-text sm:px-10 lg:py-16">
            <SignalArtwork className="absolute -right-32 top-1/2 hidden h-[520px] -translate-y-1/2 opacity-60 lg:block" />
            <div className="relative mx-auto max-w-2xl">
              <Eyebrow tone="ink">Explore the live demo</Eyebrow>
              <h2 className="mk-h2 mt-3 text-mk-text">
                See where the revenue is exposed - and why.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-[16px] leading-relaxed text-mk-ink-muted">
                Open the read-only workspace and go from portfolio MRR to one account&apos;s risk
                drivers in a few clicks. No sign-up, no API key, no sales call.
              </p>
              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                <MarketingCta to="/app" variant="ink">
                  Open live demo
                </MarketingCta>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="av-btn av-btn-lg border border-white/15 bg-white/[0.04] text-mk-text hover:border-white/25 hover:bg-white/[0.08] max-sm:w-full"
                >
                  View on GitHub <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-4 text-xs text-mk-ink-muted">
                Read-only · Synthetic InsightFlow portfolio · Snapshot {F.snapshotDate}
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

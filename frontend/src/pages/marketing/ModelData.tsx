import { ArrowRight, ArrowUpRight, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";

import {
  CheckList,
  Eyebrow,
  MarketingSectionHead,
  ProductWindow,
} from "../../components/MarketingBits";
import { MARKETING_FACTS, MARKETING_SCREENSHOTS } from "../../lib/marketingFacts";
import { GITHUB_DOCS } from "../../lib/navigation";
import { usePageMeta } from "../../lib/usePageMeta";

const F = MARKETING_FACTS;
const M = F.model;
const D = F.dataset;

const HERO_METRICS = [
  { label: "Test ROC-AUC", value: M.testRocAuc.toFixed(3), sub: "Held-out test split" },
  { label: "Test PR-AUC", value: M.testPrAuc.toFixed(3), sub: `Base churn ${(M.baseChurnRate * 100).toFixed(2)}%` },
  {
    label: "Precision / recall",
    value: `${(M.precisionAtThreshold * 100).toFixed(1)}% / ${(M.recallAtThreshold * 100).toFixed(1)}%`,
    sub: `At ${(M.decisionThreshold * 100).toFixed(2)}% threshold`,
  },
  { label: "Brier score", value: M.testBrier.toFixed(4), sub: "Lower is better" },
  { label: "Top-5% lift", value: `${M.top5Lift.toFixed(2)}×`, sub: `${(M.top5Recall * 100).toFixed(1)}% of churners captured` },
  { label: "Score PSI", value: M.scorePsi.toFixed(3), sub: `${M.driftLevel} drift · test vs train` },
];

const SUBNAV = [
  { id: "how", label: "How the score is built" },
  { id: "thresholds", label: "Thresholds" },
  { id: "explainability", label: "Explainability" },
  { id: "drift", label: "Backtest & drift" },
  { id: "limits", label: "Synthetic data & limits" },
];

const LIMITS = [
  {
    title: "Synthetic data only",
    body: "All 15,000 InsightFlow accounts, 27.9M activity events, invoices, payments, tickets, and outcomes are generated with Faker and NumPy from seed 42. No real customers or PII are used.",
  },
  {
    title: "Ranking signal, not a guarantee",
    body: "Churn is rare (3.84% base rate in test), so precision is modest even at the selected threshold. Probabilities rank accounts; they are not calibrated promises. Post-hoc isotonic calibration degraded test PR-AUC and was not shipped.",
  },
  {
    title: "Illustrative economics",
    body: "The $2,400 missed-churner cost, $150 outreach cost, and 5% capacity reference are illustrative assumptions. Replace them with real business inputs before any operational use.",
  },
  {
    title: "Associations, not causes",
    body: "SHAP values, baseline-replacement contributions, suggested playbooks, and the Scenario Lab describe model behavior or what-if arithmetic. None is a causal treatment effect.",
  },
  {
    title: "Censoring & sample size",
    body: "Observed churn uses only fully observed 60-day labels; censored months are excluded. Cohort cells below 25 observed accounts are suppressed. Monthly test metrics span seven snapshot dates with overlapping labels.",
  },
  {
    title: "Offline drift & scope",
    body: "PSI compares train and test windows on saved scored history; it is an offline diagnostic, not a live alarm. tenure_days drift is expected as the synthetic panel matures. No fairness evaluation across protected groups, single USD currency, no trials or mid-cycle proration.",
  },
];

export default function ModelData() {
  usePageMeta(
    "Model & data - Averta",
    "How the Averta churn model is trained, evaluated, explained, monitored, and limited on the synthetic InsightFlow dataset.",
  );
  return (
    <>
      {/* Hero */}
      <section className="mk-grid-lines border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container pb-14 pt-14 sm:pb-16 sm:pt-20">
          <div className="max-w-3xl">
            <Eyebrow>Model &amp; data</Eyebrow>
            <h1 className="mk-h2 mt-4 text-mk-navy sm:text-[44px] sm:leading-[1.08]">
              A churn model you can interrogate.
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-mk-slate">
              Averta uses a regularized HistGradientBoosting classifier trained on chronological
              monthly snapshots of the synthetic InsightFlow portfolio. This page summarizes how
              the score is built, how thresholds are chosen, what explains an account, what changes
              over time, and what the evidence does not support.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full border border-mk-guide bg-white px-3 py-1.5 font-medium text-mk-slate">
                Selected model: {M.name}
              </span>
              <span className="rounded-full border border-mk-guide bg-white px-3 py-1.5 font-medium text-mk-slate">
                {M.features} features ({M.numericFeatures} numeric · {M.categoricalFeatures} categorical)
              </span>
              <span className="rounded-full border border-mk-guide bg-white px-3 py-1.5 font-medium text-mk-slate">
                Snapshot {F.snapshotDate} · synthetic data
              </span>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/app/model" className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
                Inspect Model Lab <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="/docs" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
                API reference <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Metric strip */}
      <section className="border-b border-mk-guide bg-white">
        <div className="mk-container py-10">
          <div className="grid gap-px overflow-hidden rounded-xl border border-mk-guide bg-mk-guide sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {HERO_METRICS.map((metric) => (
              <div key={metric.label} className="bg-white px-4 py-5">
                <p className="mk-eyebrow text-mk-muted">{metric.label}</p>
                <p className="mt-2 text-[26px] font-semibold leading-7 tracking-[-0.02em] text-mk-navy tabular">
                  {metric.value}
                </p>
                <p className="mt-1.5 text-xs leading-4 text-mk-slate">{metric.sub}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-mk-muted">
            Metrics are reported on the chronological held-out test split at the validation-selected
            threshold; top-5% lift is ranking performance on the same test rows.
          </p>
        </div>
      </section>

      {/* Sticky subnav */}
      <nav aria-label="Model and data sections" className="sticky top-16 z-40 border-b border-mk-guide bg-white/95 backdrop-blur">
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

      {/* How the score is built */}
      <section id="how" className="scroll-mt-32 border-b border-mk-guide bg-white">
        <div className="mk-container py-16 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
            <div>
              <MarketingSectionHead
                eyebrow="01 · Model architecture"
                title="How the score is built"
                lead="A monthly snapshot per active account predicts effective churn within the next 60 days. Features use only information available at the snapshot date; IDs, labels, and target dates are excluded."
              />
              <CheckList
                className="mt-6"
                items={[
                  "Candidates: Dummy prior, Logistic Regression (C=100), and regularized HistGradientBoosting (200 iterations, learning rate 0.04, 7 leaves, min 200 rows per leaf, L2 10.0).",
                  "Model selection uses validation PR-AUC only. Test is evaluated once for the selected model; classification threshold is chosen on validation.",
                  `24 model features (${M.numericFeatures} numeric, ${M.categoricalFeatures} categorical) cover tenure, renewal timing, MRR changes, usage, feature adoption, support, and payment behavior plus plan, billing cycle, company size, and industry.`,
                  "A 61-day embargo between chronological train, validation, and test windows prevents 60-day label overlap from leaking across splits.",
                ]}
              />
            </div>
            <div className="space-y-4">
              <div className="rounded-xl border border-mk-guide bg-mk-soft p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-mk-navy">Chronological splits</h3>
                  <span className="text-xs text-mk-muted">61-day embargo gaps</span>
                </div>
                <div tabIndex={0} className="scroll-thin overflow-x-auto rounded-lg border border-mk-guide bg-white">
                  <table className="w-full min-w-[420px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-mk-guide text-[11px] uppercase tracking-[0.06em] text-mk-muted">
                        <th scope="col" className="px-3 py-2.5 font-semibold">Split</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Window</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-semibold">Rows</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(["train", "validation", "test"] as const).map((split) => (
                        <tr key={split} className="border-b border-mk-guide last:border-b-0">
                          <th scope="row" className="px-3 py-2.5 font-medium capitalize text-mk-navy">{split}</th>
                          <td className="px-3 py-2.5 text-mk-slate">
                            {D.splits[split].start} → {D.splits[split].end}
                          </td>
                          <td className="px-3 py-2.5 text-right text-mk-navy tabular">
                            {D.splits[split].rows.toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-mk-guide bg-white p-4">
                  <p className="mk-eyebrow text-mk-muted">Synthetic core</p>
                  <p className="mt-1.5 text-xl font-semibold text-mk-navy tabular">{D.accounts.toLocaleString("en-US")}</p>
                  <p className="text-xs text-mk-slate">accounts generated</p>
                </div>
                <div className="rounded-xl border border-mk-guide bg-white p-4">
                  <p className="mk-eyebrow text-mk-muted">Activity events</p>
                  <p className="mt-1.5 text-xl font-semibold text-mk-navy tabular">27.9M</p>
                  <p className="text-xs text-mk-slate">over 24 months</p>
                </div>
                <div className="rounded-xl border border-mk-guide bg-white p-4">
                  <p className="mk-eyebrow text-mk-muted">Snapshots</p>
                  <p className="mt-1.5 text-xl font-semibold text-mk-navy tabular">{D.snapshots.toLocaleString("en-US")}</p>
                  <p className="text-xs text-mk-slate">163,333 month-end rows</p>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-mk-muted">
                Validation ROC-AUC 0.763 / PR-AUC 0.135 for the selected model; Logistic Regression
                retains higher validation ROC-AUC (0.784) while HistGradientBoosting wins validation
                PR-AUC (0.135 vs 0.122). That trade-off is shown in Model Lab rather than hidden.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Thresholds */}
      <section id="thresholds" className="scroll-mt-32 border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container py-16 sm:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
            <div>
              <MarketingSectionHead
                eyebrow="02 · Threshold policy"
                title="Thresholds are a business choice."
                lead="A probability only becomes a decision when you choose a cutoff. Averta selects the cutoff on validation data using illustrative costs for a missed churner versus an unnecessary outreach contact, plus a capacity reference."
              />
              <CheckList
                className="mt-6"
                items={[
                  `Cost-optimal threshold ${(M.decisionThreshold * 100).toFixed(2)}% (validation): test precision ${(M.precisionAtThreshold * 100).toFixed(1)}% and recall ${(M.recallAtThreshold * 100).toFixed(1)}% with a 21.1% predicted-positive contact rate.`,
                  "Capacity reference: top 5% of accounts by score, threshold 10.95%, test precision 16.1% and recall 21.2%.",
                  "Risk bands are validation-derived: low < 5.18%, medium 5.18% to 5.61%, high ≥ 5.61%. Test actual churn by band: low 2.22%, medium 5.95%, high 9.38%.",
                  "Threshold Lab lets you change costs and capacity and watch precision, recall, contact rate, and expected cost recalculate.",
                ]}
              />
              <div className="mt-6 flex flex-wrap gap-2">
                <Link to="/app/model?tab=threshold" className="av-btn av-btn-primary">
                  Open Threshold Lab <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link to="/app/model?tab=performance" className="av-btn av-btn-secondary">
                  See performance detail
                </Link>
              </div>
            </div>
            <div className="min-w-0">
              <ProductWindow
                src={MARKETING_SCREENSHOTS.modelThreshold}
                alt="Model Lab Threshold Lab showing cost and capacity controls and precision, recall, contact rate, and cost curves"
                url="averta-demo.onrender.com/app/model?tab=threshold"
              />
              <p className="mt-3 text-center text-xs text-mk-muted">
                Live curves recompute from validation and test predictions on the API.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Explainability */}
      <section id="explainability" className="scroll-mt-32 border-b border-mk-guide bg-white">
        <div className="mk-container py-16 sm:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
            <div className="min-w-0 lg:order-2">
              <MarketingSectionHead
                eyebrow="03 · Explainability"
                title="Why did the model flag this account?"
                lead="Averta looks at the model from three angles: global SHAP importance, permutation importance, and per-account explanations using SHAP values and an independent baseline-replacement method."
              />
              <CheckList
                className="mt-6"
                items={[
                  "Global SHAP mean absolute values in log-odds are grouped back to original features; permutation importance measures ROC-AUC drop when a feature is shuffled on a test sample.",
                  "Renewal timing (days_to_renewal) is the dominant global signal, followed by engagement and payment-recency signals. On Account 360 the drivers are shown in probability points for the selected account.",
                  "Local explanations compare the account's predicted probability with what the model would predict if one feature were replaced by its training baseline.",
                  "Every explanation is framed as model association, not a causal effect. Changing a feature in reality is not guaranteed to change risk.",
                ]}
              />
              <div className="mt-6">
                <Link to="/app/model?tab=explainability" className="av-btn av-btn-primary">
                  Open Explainability <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className="min-w-0 lg:order-1">
              <ProductWindow
                src={MARKETING_SCREENSHOTS.modelExplain}
                alt="Model Lab Explainability tab showing global SHAP importance, permutation importance, and local account explanations"
                url="averta-demo.onrender.com/app/model?tab=explainability"
              />
              <p className="mt-3 text-center text-xs text-mk-muted">
                Global and local explanations for the selected deployment model.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Backtest & drift */}
      <section id="drift" className="scroll-mt-32 border-b border-mk-guide bg-mk-paper-soft">
        <div className="mk-container py-16 sm:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
            <div>
              <MarketingSectionHead
                eyebrow="04 · Backtest & drift"
                title="What changes over time."
                lead="A static split is not enough. Averta retrains a fresh pipeline each month in a rolling-origin backtest and monitors feature and score drift between the training and current test windows."
              />
              <CheckList
                className="mt-6"
                items={[
                  `Rolling-origin walk-forward backtest: 7 monthly folds retrained on expanding observed history with a 61-day embargo; mean ROC-AUC ${M.backtestMeanRocAuc.toFixed(3)}, PR-AUC ${M.backtestMeanPrAuc.toFixed(3)}, Brier ${M.backtestMeanBrier.toFixed(4)}, recall 62.2%.`,
                  `Score drift PSI ${M.scorePsi.toFixed(4)}: ${M.driftLevel} against 0.10 / 0.25 reference thresholds. Current mean predicted risk is slightly lower than the training reference (3.71% vs 4.06%).`,
                  "Feature drift is strongest for tenure_days (PSI 1.66), as expected when newer accounts enter the test window with shorter tenure - a synthetic-panel maturity effect, not necessarily model failure.",
                  "Drift is an offline diagnostic on saved scored history, not a live production alarm.",
                ]}
              />
              <div className="mt-6">
                <Link to="/app/model?tab=drift" className="av-btn av-btn-primary">
                  Open Monitoring &amp; Drift <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className="min-w-0">
              <ProductWindow
                src={MARKETING_SCREENSHOTS.modelDrift}
                alt="Model Lab Monitoring and Drift tab showing score PSI, monthly risk trend, and feature PSI bars"
                url="averta-demo.onrender.com/app/model?tab=drift"
              />
              <p className="mt-3 text-center text-xs text-mk-muted">
                Offline drift diagnostics across saved monthly snapshots.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Synthetic data & limits */}
      <section id="limits" className="scroll-mt-32 border-b border-mk-guide bg-white">
        <div className="mk-container py-16 sm:py-20">
          <MarketingSectionHead
            eyebrow="05 · Synthetic data & known limits"
            title={
              <>
                What this evidence does not support.{" "}
                <span className="text-mk-muted">Stated plainly.</span>
              </>
            }
            lead="Averta is a professional demonstration of churn modeling and product craft on a fully synthetic dataset. It is not a validated production risk engine, and it should not be used to make real customer decisions."
            align="center"
          />
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {LIMITS.map((limit) => (
              <div key={limit.title} className="rounded-xl border border-mk-guide bg-mk-soft p-5">
                <h3 className="text-[15px] font-semibold text-mk-navy">{limit.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-mk-slate">{limit.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link to="/app/model?tab=limitations" className="av-btn av-btn-primary">
              Read Limitations in Model Lab <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a
              href={GITHUB_DOCS.modelCard}
              target="_blank"
              rel="noreferrer"
              className="av-btn av-btn-secondary"
            >
              Model card <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href={GITHUB_DOCS.dataCard}
              target="_blank"
              rel="noreferrer"
              className="av-btn av-btn-secondary"
            >
              Data card <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-mk-paper-soft">
        <div className="mk-container py-16">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-mk-guide bg-white p-6 sm:p-10 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <Eyebrow>Inspect the evidence</Eyebrow>
              <h2 className="mk-h2 mt-3 text-mk-navy">Open Model Lab.</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-mk-slate">
                Every chart on this page is backed by a live tab in the workspace: performance,
                Threshold Lab, explainability, drift, data lineage, and limitations.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/app/model" className="av-btn av-btn-primary av-btn-lg max-sm:w-full">
                Inspect Model Lab <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="/docs" className="av-btn av-btn-secondary av-btn-lg max-sm:w-full">
                API docs <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

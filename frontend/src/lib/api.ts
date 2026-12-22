// VITE_API_BASE_URL behavior:
// - unset / empty: http://127.0.0.1:8000 in dev, same origin in production builds
// - "same-origin": always call the API on the page's own origin (single-container deploy)
// - any URL: call that API base (split frontend/API hosting)
const configuredApiBase = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
const defaultApiBase = import.meta.env.DEV ? "http://127.0.0.1:8000" : "";
export const API_BASE = (
  configuredApiBase === "same-origin" ? "" : configuredApiBase || defaultApiBase
).replace(/\/$/, "");
export const API_DOCS_URL = API_BASE ? `${API_BASE}/docs` : "/docs";

export type RiskBand = "low" | "medium" | "high";

export interface ApiErrorPayload {
  detail?: string | Array<{ msg?: string }>;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiGet<T>(
  path: string,
  params?: Record<string, string | number | boolean | null | undefined>,
): Promise<T> {
  const url = API_BASE
    ? new URL(`${API_BASE}${path}`)
    : new URL(path, window.location.origin);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });
  }
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
      // API paths such as /accounts/:id share a URL with an SPA route; never let the browser
      // replay a cached HTML document for a JSON request.
      cache: "no-store",
    });
  } catch (error) {
    throw new ApiError(
      `Cannot reach the Averta API at ${API_BASE || window.location.origin}. Is the FastAPI server running? (${String(error)})`,
      0,
    );
  }
  if (!response.ok) {
    let message = `Request failed with HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as ApiErrorPayload;
      if (typeof payload.detail === "string") message = payload.detail;
      else if (Array.isArray(payload.detail) && payload.detail[0]?.msg) message = payload.detail[0].msg;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(message, response.status);
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(
      "The Averta API returned an unexpected response instead of JSON. Please retry.",
      response.status,
    );
  }
}

export interface AssistantStatus {
  configured: boolean;
  provider: string;
  model: string | null;
  demo_available: boolean;
  suggested_questions: string[];
  disclaimer: string;
  setup_hint: string | null;
}

export interface AssistantAnswer {
  answer: string;
  demo: boolean;
  configured: boolean;
  provider: string;
  model: string;
  disclaimer: string;
}

export interface AssistantHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantStreamMeta {
  demo: boolean;
  configured: boolean;
  provider: string;
  model: string;
  disclaimer: string;
}

type AssistantStreamEvent =
  | { type: "delta"; text: string }
  | ({ type: "done" } & AssistantStreamMeta)
  | { type: "error"; message: string };

/**
 * Stream an Ask Averta answer over SSE (`POST /assistant/ask/stream`).
 * Deltas are OpenUI Lang text chunks; the caller renders them progressively with isStreaming.
 */
export async function streamAssistantAnswer(
  body: {
    question: string;
    demo?: boolean;
    history?: AssistantHistoryMessage[];
  },
  handlers: {
    onDelta: (text: string) => void;
    onDone: (meta: AssistantStreamMeta) => void;
  },
  signal?: AbortSignal,
): Promise<void> {
  const url = API_BASE
    ? new URL(`${API_BASE}/assistant/ask/stream`)
    : new URL("/assistant/ask/stream", window.location.origin);
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: "POST",
      headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if ((error as Error | undefined)?.name === "AbortError") throw error;
    throw new ApiError(
      `Cannot reach the Averta API at ${API_BASE || window.location.origin}. Is the FastAPI server running? (${String(error)})`,
      0,
    );
  }
  if (!response.ok) {
    let message = `Request failed with HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as ApiErrorPayload;
      if (typeof payload.detail === "string") message = payload.detail;
      else if (Array.isArray(payload.detail) && payload.detail[0]?.msg) message = payload.detail[0].msg;
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(message, response.status);
  }
  if (!response.body) {
    throw new ApiError("The assistant stream is unavailable in this browser.", 0);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const rawEvent = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const dataLine = rawEvent.split("\n").find((line) => line.startsWith("data:"));
        if (dataLine) {
          const data = dataLine.slice(5).trim();
          let payload: AssistantStreamEvent | null = null;
          try {
            payload = JSON.parse(data) as AssistantStreamEvent;
          } catch {
            payload = null;
          }
          if (payload?.type === "delta") {
            handlers.onDelta(payload.text);
          } else if (payload?.type === "done") {
            handlers.onDone(payload);
          } else if (payload?.type === "error") {
            throw new ApiError(payload.message || "The assistant stream failed.", 502);
          }
        }
        boundary = buffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  model_name: string;
  scored_accounts: number;
  snapshot_date: string;
  history_rows: number;
  history_snapshots: number;
}

export interface MetricsBlock {
  rows: number;
  positives: number;
  churn_rate: number | null;
  threshold: number;
  predicted_positive_rate: number;
  roc_auc: number | null;
  pr_auc: number | null;
  precision: number;
  recall: number;
  f1: number;
  brier_score: number | null;
  confusion_matrix: {
    true_negative: number;
    false_positive: number;
    false_negative: number;
    true_positive: number;
  };
  calibration_curve: Array<{ mean_predicted: number; observed_rate: number }>;
}

export interface ModelInfo {
  model_name: string;
  model_class: string;
  decision_threshold: number;
  risk_bands: Record<string, Record<string, number>>;
  threshold_policy: Record<string, any>;
  trained_at_utc: string;
  random_seed: number;
  features: {
    model_features: string[];
    numeric_features: string[];
    categorical_features: string[];
    feature_baseline: Record<string, string | number>;
  };
  dataset: {
    dataset_version_id: number;
    version_label: string;
    dataset_fingerprint: string;
    feature_schema_version: string;
    seed: number;
    config_hash: string;
    split_counts: Record<string, any>;
    split_policy: Array<{ name: string; start_date: string; end_date: string }>;
  };
  validation_metrics: MetricsBlock;
  test_metrics: MetricsBlock;
  library_versions: Record<string, string>;
  serving_snapshot_date: string;
  scored_accounts: number;
  scoring_history_rows: number;
  scoring_history_snapshots: number;
  serving_meta?: Record<string, any>;
}

export interface SummaryResponse {
  snapshot_date: string;
  total_accounts: number;
  total_mrr: number;
  mean_churn_probability: number;
  above_decision_threshold_accounts: number;
  decision_threshold: number;
  risk_bands: Record<
    RiskBand,
    {
      accounts: number;
      share_of_accounts: number;
      mrr: number;
      share_of_mrr: number;
      mean_probability: number | null;
    }
  >;
  by_plan: Record<string, { accounts: number; mrr: number; mean_probability: number; high_risk_accounts: number }>;
  by_company_size: Record<string, { accounts: number; mrr: number; mean_probability: number; high_risk_accounts: number }>;
  by_billing_cycle: Record<string, { accounts: number; mrr: number; mean_probability: number; high_risk_accounts: number }>;
  exposure_note: string;
  history_available: boolean;
  history_snapshots: number;
}

export interface HistoryMonth {
  snapshot_date: string;
  accounts: number;
  mrr: number;
  high_accounts: number;
  high_mrr: number;
  medium_accounts: number;
  medium_mrr: number;
  low_accounts: number;
  low_mrr: number;
  mean_probability: number;
  at_risk_share: number;
  observed_churn_rate: number | null;
  positive: number;
  negative: number;
  censored: number;
}

export interface MrrHistoryResponse {
  months: HistoryMonth[];
  snapshot_date: string;
  note: string;
}

export interface RenewalBucket {
  month: string;
  month_label: string;
  accounts: number;
  mrr: number;
  high_risk_accounts: number;
  high_risk_mrr: number;
  medium_risk_mrr: number;
  low_risk_mrr: number;
  high_risk_mrr_share: number;
  mean_probability: number | null;
}

export interface RenewalsResponse {
  snapshot_date: string;
  months: RenewalBucket[];
  total_mrr: number;
  total_accounts: number;
  note: string;
}

export interface SegmentRow {
  segment: string;
  accounts: number;
  mrr: number;
  high_risk_accounts: number;
  high_risk_mrr: number;
  medium_risk_mrr: number;
  low_risk_mrr: number;
  mean_probability: number;
  observed_churn_rate: number | null;
}

export interface SegmentsResponse {
  snapshot_date: string;
  dimensions: {
    plan: SegmentRow[];
    company_size: SegmentRow[];
    billing_cycle: SegmentRow[];
    industry: SegmentRow[];
  };
  note: string;
}

export interface RiskValueCell {
  prob_bin: string;
  prob_bin_index: number;
  mrr_tier: string;
  mrr_tier_index: number;
  accounts: number;
  mrr: number;
  average_probability: number | null;
  high_risk_accounts: number;
}

export interface RiskValueMatrixResponse {
  snapshot_date: string;
  probability_bins: string[];
  mrr_tiers: string[];
  cells: RiskValueCell[];
  matrix: number[][];
  total_accounts: number;
  total_mrr: number;
  note: string;
}

export interface AccountSummary {
  account_id: number;
  snapshot_date: string;
  plan_code: string;
  billing_cycle: string;
  company_size: string;
  industry: string;
  country_code?: string;
  mrr: number;
  tenure_days: number;
  days_to_renewal: number;
  renewal_date?: string;
  priority_score?: number;
  risk_delta_30d?: number | null;
  top_driver?: string;
  top_driver_contribution?: number;
  churn_probability: number;
  risk_band: RiskBand;
  above_decision_threshold: boolean;
  risk_rank?: number;
}

export interface AccountsAggregates {
  total_mrr: number;
  mean_churn_probability: number | null;
  high_risk_accounts: number;
  medium_risk_accounts: number;
  low_risk_accounts: number;
  high_risk_mrr: number;
}

export interface AccountsResponse {
  total: number;
  limit: number;
  offset: number;
  snapshot_date: string;
  items: AccountSummary[];
  aggregates: AccountsAggregates;
}

/** Build an absolute/relative API URL with the same filtering convention as apiGet. */
export function apiUrl(
  path: string,
  params?: Record<string, string | number | boolean | null | undefined>,
): string {
  const url = API_BASE ? new URL(`${API_BASE}${path}`) : new URL(path, window.location.origin);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });
  }
  return url.toString();
}

/** Trigger the server-streamed CSV export for every account matching the filters. */
export function exportAccountsCsv(
  params?: Record<string, string | number | boolean | null | undefined>,
): void {
  const link = document.createElement("a");
  link.href = apiUrl("/accounts/export.csv", params);
  link.download = "";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export interface AccountDetail extends AccountSummary {
  features: Record<string, string | number | null>;
  decision_threshold: number;
  risk_bands: Record<string, Record<string, number>>;
}

export interface AccountHistoryRow {
  snapshot_date: string;
  churn_probability: number;
  risk_band: RiskBand;
  risk_delta_30d: number | null;
  mrr: number;
  tenure_days?: number;
  days_to_renewal?: number;
  logins_30d?: number;
  logins_60d?: number;
  logins_90d?: number;
  active_days_30d?: number;
  active_days_60d?: number;
  active_days_90d?: number;
  active_users_30d?: number;
  events_30d?: number;
  feature_adoption_count?: number;
  support_tickets_30d?: number;
  high_priority_tickets_30d?: number;
  unresolved_tickets_at_snapshot?: number;
  avg_resolution_hours_90d?: number | null;
  failed_payments_90d?: number;
  days_since_last_successful_payment?: number | null;
  mrr_change_30d?: number | null;
  plan_changes_90d?: number;
  plan_code?: string;
  billing_cycle?: string;
  company_size?: string;
  industry?: string;
  label_status?: string;
  churn_within_horizon?: boolean | null;
  target_churn_date?: string | null;
}

export interface AccountHistoryResponse {
  account_id: number;
  snapshots: AccountHistoryRow[];
  decision_threshold: number;
  risk_bands: Record<string, Record<string, number>>;
}

export interface ExplanationReason {
  feature: string;
  value: string | number | null;
  baseline_value: string | number | null;
  probability_if_baseline: number;
  contribution: number;
}

export interface PlaybookSuggestion {
  title: string;
  category: string;
  urgency: "now" | "soon" | "monitor";
  rationale: string;
  suggested_action: string;
}

export interface ExplanationResponse {
  account_id: number;
  snapshot_date: string;
  churn_probability: number;
  risk_band: RiskBand;
  decision_threshold: number;
  risk_bands: Record<string, Record<string, number>>;
  top_reasons: ExplanationReason[];
  summary_sentences: string[];
  playbook_suggestions: PlaybookSuggestion[];
  playbook_disclaimer: string;
  method: string;
  disclaimer: string;
}

export interface ScenarioResponse {
  snapshot_date: string;
  risk_band: RiskBand;
  accounts_in_band: number;
  contact_coverage_fraction: number;
  contacted_accounts: number;
  contacted_mrr: number;
  hypothetical_success_rate: number;
  simulated_monthly_mrr_preserved: number;
  simulated_annualized_mrr_preserved: number;
  disclaimer: string;
}

export interface ModelingReport {
  trained_at_utc: string;
  duration_seconds: number;
  random_seed: number;
  dataset: ModelInfo["dataset"];
  model_comparison: Record<
    string,
    { train: MetricsBlock; validation: MetricsBlock }
  >;
  selected_model: {
    name: string;
    selection_metric: string;
    hyperparameters: Record<string, Record<string, number>>;
  };
  validation_metrics: MetricsBlock;
  test_metrics: MetricsBlock;
  threshold_policy: Record<string, any>;
  threshold_metrics: Record<string, any>;
  validation_capacity_threshold_metrics: MetricsBlock;
  test_capacity_threshold_metrics: MetricsBlock;
  test_risk_band_summary: Record<
    string,
    { predicted_accounts: number; actual_churn_rate: number | null }
  >;
  test_top_k_summary: {
    k_fraction: number;
    k: number;
    positives_captured: number;
    total_positives: number;
    recall_at_k: number;
    precision_at_k: number;
    lift_vs_base_rate: number;
  };
  temporal_stability: {
    validation_by_month: MonthlyRow[];
    test_by_month: MonthlyRow[];
  };
  rolling_origin_backtest?: RollingOriginBacktest;
  library_versions: Record<string, string>;
  artifact_path: string;
  metadata_path: string;
}

export interface MonthlyRow {
  snapshot_date: string;
  rows: number;
  positives: number;
  churn_rate: number;
  roc_auc: number | null;
  pr_auc: number | null;
  precision: number;
  recall: number;
  predicted_positive_rate: number;
}

export interface ThresholdGridPoint {
  threshold: number;
  val_precision: number;
  val_recall: number;
  val_f1: number;
  val_contact_rate: number;
  val_expected_cost: number;
  test_precision: number;
  test_recall: number;
  test_f1: number;
  test_contact_rate: number;
}

export interface ThresholdAnalysis {
  model_name: string;
  default_threshold: number;
  cost_false_negative: number;
  cost_false_positive: number;
  capacity_fraction: number;
  validation_rows: number;
  test_rows: number;
  grid: ThresholdGridPoint[];
  optimal: {
    threshold: number;
    expected_cost: number;
    validation: MetricsBlock;
    test: MetricsBlock;
    expected_cost_summary: Record<string, number>;
  };
  capacity: {
    threshold: number;
    validation: MetricsBlock;
    test: MetricsBlock;
  };
  note: string;
}

export interface ExplainReport {
  generated_at_utc: string;
  model: {
    name: string;
    decision_threshold: number;
    risk_bands: Record<string, Record<string, number>>;
    artifact: string;
    dataset_fingerprint: string;
    version_label: string;
  };
  global_permutation_importance: {
    method: string;
    sample_rows: number;
    n_repeats: number;
    features: Array<{ feature: string; importance_mean: number; importance_std: number }>;
  };
  logistic_coefficients: Array<{ transformed_feature: string; coefficient_log_odds: number }>;
  local_explanations: Array<{
    account_id: number;
    snapshot_date: string;
    churn_probability: number;
    risk_band: RiskBand;
    plan_code: string;
    company_size: string;
    mrr: number;
    baseline_probability: number;
    top_reasons: Array<{
      feature: string;
      value: string | number | null;
      baseline_value: string | number | null;
      probability_if_baseline: number;
      contribution: number;
    }>;
    method: string;
  }>;
  shap: {
    available: boolean;
    reason?: string;
    method?: string;
    units?: string;
    note?: string;
    global_mean_abs_shap?: Array<{ feature: string; mean_abs_shap_log_odds: number }>;
    local_explanations?: Array<{
      account_id: number;
      snapshot_date: string;
      churn_probability: number;
      risk_band: RiskBand;
      top_reasons: Array<{
        feature: string;
        value: string | number | null;
        shap_value_log_odds: number;
      }>;
    }>;
  };
  segmentation: {
    useful: boolean;
    k: number | null;
    silhouette_score?: number;
    candidate_silhouette_scores?: Record<string, number>;
    smallest_segment_share?: number;
    decision_rule?: string;
    features_used?: string[];
    segments?: Array<{
      segment: string;
      rows: number;
      share_of_rows: number;
      churn_rate: number;
      mean_mrr: number;
      feature_means: Record<string, number>;
    }>;
  };
  wording_and_limitations: string[];
}

export interface DatasetOverview {
  manifest: Record<string, any> | null;
  eda_summary: Record<string, any> | null;
  serving_meta: Record<string, any> | null;
  documentation: Record<string, string>;
}

export interface ScoredAccount {
  account_id: number;
  snapshot_date: string;
  plan_code: string;
  billing_cycle: string;
  company_size: string;
  industry: string;
  country_code?: string;
  mrr: number;
  tenure_days: number;
  days_to_renewal: number;
  renewal_date?: string;
  priority_score?: number;
  risk_delta_30d?: number | null;
  top_driver?: string;
  top_driver_contribution?: number;
  churn_probability: number;
  risk_band: RiskBand;
  risk_rank?: number;
}

export interface RollingOriginFold {
  snapshot_date: string;
  train_cutoff_date: string;
  train_rows: number;
  train_positives: number;
  test_rows: number;
  test_positives: number;
  test_churn_rate: number;
  roc_auc: number | null;
  pr_auc: number | null;
  brier_score: number | null;
  precision: number;
  recall: number;
  f1: number;
  predicted_positive_rate: number;
}

export interface RollingOriginSummary {
  n_folds: number;
  mean_roc_auc: number | null;
  mean_pr_auc: number | null;
  mean_brier_score: number | null;
  mean_precision: number | null;
  mean_recall: number | null;
  mean_f1: number | null;
  method: string;
}

export interface RollingOriginBacktest {
  folds: RollingOriginFold[];
  summary: RollingOriginSummary | null;
  note?: string;
}

export interface RiskMoverItem extends AccountSummary {
  previous_probability?: number;
}

export interface RiskMoversResponse {
  direction: "up" | "down";
  snapshot_date: string;
  total_with_delta: number;
  items: RiskMoverItem[];
  note: string;
}

export interface CohortCell {
  month_index: number;
  observed_rows: number;
  positives: number;
  churn_rate: number | null;
  suppressed_low_sample?: boolean;
}

export interface CohortRow {
  cohort: string;
  accounts: number;
  cells: CohortCell[];
  observed_positive: number;
  observed_negative: number;
  observed_churn_rate: number | null;
}

export interface CohortsResponse {
  cohorts: CohortRow[];
  max_month_index: number;
  max_months: number;
  min_cell_rows: number;
  metric: string;
  cohort_definition: string;
  note: string;
}

export interface DriftFeatureRow {
  feature: string;
  feature_type: "numeric" | "categorical";
  psi: number;
  drift_level: "low" | "moderate" | "high";
  reference_summary: string;
  current_summary: string;
}

export interface DriftMonthRow {
  snapshot_date: string;
  accounts: number;
  mean_probability: number;
  high_risk_share: number;
  observed_churn_rate: number | null;
  labeled_share: number;
}

export interface ModelDriftResponse {
  reference_period: { name: string; start_date: string; end_date: string; rows: number };
  current_period: { name: string; start_date: string; end_date: string; rows: number };
  features: DriftFeatureRow[];
  score_drift: {
    psi: number;
    drift_level: "low" | "moderate" | "high";
    reference_mean: number;
    current_mean: number;
    reference_risk_band_share: Record<RiskBand, number>;
    current_risk_band_share: Record<RiskBand, number>;
  };
  months: DriftMonthRow[];
  psi_thresholds: { low_lt: number; moderate_lt: number };
  note: string;
}

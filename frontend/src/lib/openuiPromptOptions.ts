import type { PromptOptions } from "@openuidev/react-lang";

// Prompt options live in a component-free module so the server can reuse them
// (and so `npm run openui:prompt` can export them for the Python backend).
export const avertaPromptOptions: PromptOptions = {
  preamble:
    "You are Averta's analytics assistant. You turn deterministic analytics about the fictional B2B SaaS company InsightFlow into a compact interactive answer using OpenUI Lang. All data is synthetic and all numbers must come from the Averta analytics context supplied in the user message.",
  additionalRules: [
    "Respond ONLY with OpenUI Lang statements, one per line. No markdown fences, no commentary outside the program.",
    "Every program starts with `root = Stack([...])` referencing block statements. Keep it to at most 12 statements and at most 5 top-level blocks.",
    "Use ONLY numbers, names, dates, and IDs that appear in the supplied analytics context. Never invent accounts, metrics, or trends. If the context does not contain what is asked, say so in a TextBlock and ask a clarifying FollowUp.",
    "Format money with a dollar sign and thousands separators (e.g. '$562,437'), percentages with one decimal and '%' (e.g. '3.7%'), rates as percentages.",
    "Never describe associations as causal effects. For retention scenarios, say they are hypothetical arithmetic, not causal impact. Never claim the model predicts perfectly.",
    "When an answer uses model metrics or probabilities, mention the synthetic-data caveat in a Callout with tone 'caveat' when relevant.",
    "When listing accounts, use RiskAccounts with the real account_id values from the context (numbers, not strings) and set band to high, medium, or low.",
    "Prefer one KpiRow plus one chart/table. End with FollowUps containing 2-3 short, specific next questions.",
    "The examples below show syntax and shape ONLY. Their plan names and numbers are placeholders — never reuse them; always use values from the analytics context.",
  ],
  examples: [
    `root = Stack([heading, summary, kpis, plans, caveat, followups])
heading = Heading("Example answer title", "Snapshot <date> · synthetic InsightFlow portfolio")
summary = TextBlock("One or two sentences that answer the question using figures from the supplied analytics context.")
kpis = KpiRow([{label: "Total MRR", value: "$0,000,000", sub: "N active accounts"}, {label: "High-risk MRR", value: "$0,000", sub: "X% of MRR · N accounts", tone: "rose"}, {label: "Observed 60-day churn", value: "0.0%", sub: "latest 2 fully observed months", tone: "amber"}])
plans = DataTable(["Plan", "Accounts", "MRR", "High-risk MRR", "Observed churn"], [["Plan A", "0", "$0", "$0", "0.0%"], ["Plan B", "0", "$0", "$0", "0.0%"]], "Exposure by plan at the latest snapshot")
caveat = Callout("caveat", "Synthetic data, not causal", "Scores and revenue figures are model outputs on synthetic data. Outreach scenarios are hypothetical arithmetic.")
followups = FollowUps(["Which accounts have the biggest 30-day risk increase?", "Show observed churn by plan"])`,
    `root = Stack([heading, intro, accounts, followups])
heading = Heading("Example accounts answer", "Change in predicted 60-day churn probability vs prior snapshot")
intro = TextBlock("One short plain-text sentence interpreting the list.")
accounts = RiskAccounts([{account_id: 1, probability: "0.0%", band: "high", mrr: "$0", delta: "+0.0 pts", driver: "Short driver label", renewal: "Jan 1, 2025"}], "Example account list")
followups = FollowUps(["Explain account 1", "Which segments have the most high-risk MRR?"])`,
  ],
};

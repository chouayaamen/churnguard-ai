import { FlaskConical, Layers, LayoutDashboard, Sparkles, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface AppNavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  end?: boolean;
  description: string;
}

export const APP_NAV: AppNavItem[] = [
  {
    to: "/app",
    label: "Overview",
    icon: LayoutDashboard,
    end: true,
    description: "Revenue Command Center",
  },
  {
    to: "/app/accounts",
    label: "Accounts",
    icon: Users,
    description: "Prioritized account worklist",
  },
  {
    to: "/app/cohorts",
    label: "Retention & Cohorts",
    shortLabel: "Cohorts",
    icon: Layers,
    description: "Observed churn by cohort age",
  },
  {
    to: "/app/model",
    label: "Model Lab",
    icon: FlaskConical,
    description: "Performance, thresholds, explainability, drift",
  },
  {
    to: "/app/assistant",
    label: "Ask Averta",
    icon: Sparkles,
    description: "Grounded generative-UI analyst",
  },
];

export interface PresetView {
  name: string;
  description: string;
  query: string;
}

export const PRESET_VIEWS: PresetView[] = [
  {
    name: "High-risk renewals",
    description: "High-risk accounts, soonest renewal first",
    query: "risk_band=high&sort=renewal_asc",
  },
  {
    name: "Enterprise at risk",
    description: "High-risk enterprise accounts, largest MRR first",
    query: "risk_band=high&plan=enterprise&sort=mrr_desc",
  },
  {
    name: "Starter watchlist",
    description: "High-risk Starter accounts, highest probability first",
    query: "risk_band=high&plan=starter&sort=probability_desc",
  },
  {
    name: "Top priority",
    description: "Priority heuristic ranking across all accounts",
    query: "sort=priority_desc",
  },
];

export const MARKETING_NAV = [
  { to: "/product", label: "Product" },
  { to: "/model-and-data", label: "Model & data" },
  { to: "/about", label: "About" },
  { to: "/updates", label: "Updates" },
];

export const GITHUB_URL = "https://github.com/chouayaamen/churnguard-ai";
export const GITHUB_DOCS = {
  modelCard: `${GITHUB_URL}/blob/main/docs/MODEL_CARD.md`,
  dataCard: `${GITHUB_URL}/blob/main/docs/DATA_CARD.md`,
  architecture: `${GITHUB_URL}/blob/main/docs/ARCHITECTURE.md`,
  roadmap: `${GITHUB_URL}/blob/main/docs/ROADMAP.md`,
  openui: `${GITHUB_URL}/blob/main/docs/OPENUI.md`,
  readme: `${GITHUB_URL}/blob/main/README.md`,
};

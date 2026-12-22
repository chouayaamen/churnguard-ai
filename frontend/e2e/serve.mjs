/**
 * Deterministic local server for Playwright E2E tests.
 * Serves the built SPA + FastAPI API from deploy/demo_artifacts on port 3100.
 * Live-LLM environment variables are blanked so Ask Averta always uses demo templates.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const repoDir = path.resolve(frontendDir, "..");
const artifacts = path.join(repoDir, "deploy", "demo_artifacts");
const port = process.env.E2E_PORT || "3100";

const candidates = [
  process.env.E2E_PYTHON,
  path.join(repoDir, ".venv", "Scripts", "python.exe"),
  path.join(repoDir, ".venv", "bin", "python"),
  "python",
].filter(Boolean);
const python = candidates.find((candidate) => candidate === "python" || fs.existsSync(candidate)) ?? "python";

const env = {
  ...process.env,
  PYTHONDONTWRITEBYTECODE: "1",
  AVERTA_STATIC_DIR: path.join(frontendDir, "dist"),
  CHURN_GUARD_SCORED_PATH: path.join(artifacts, "data", "processed", "scored_accounts.parquet"),
  CHURN_GUARD_MODEL_PATH: path.join(artifacts, "models", "model.joblib"),
  CHURN_GUARD_DATASET_DIR: path.join(artifacts, "data", "processed"),
  CHURN_GUARD_MODELING_REPORT: path.join(artifacts, "reports", "modeling_report.json"),
  CHURN_GUARD_EXPLAINABILITY_REPORT: path.join(artifacts, "reports", "explainability_report.json"),
  // A single space is stripped to empty by the assistant config resolver, overriding any local .env.
  THESYS_API_KEY: " ",
  OPENAI_API_KEY: " ",
  AVERTA_LLM_API_KEY: " ",
};

const child = spawn(
  python,
  ["-m", "uvicorn", "churnguard.api.main:app", "--host", "127.0.0.1", "--port", port],
  { cwd: repoDir, env, stdio: "inherit" },
);

const shutdown = () => {
  if (!child.killed) child.kill();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
child.on("exit", (code) => process.exit(code ?? 0));

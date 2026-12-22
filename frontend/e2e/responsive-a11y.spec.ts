import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

const RESPONSIVE_ROUTES = [
  "/",
  "/product",
  "/model-and-data",
  "/about",
  "/updates",
  "/app",
  "/app/accounts",
  "/app/accounts/12136",
  "/app/cohorts",
  "/app/model",
  "/app/model?tab=threshold",
  "/app/model?tab=explainability",
  "/app/model?tab=drift",
  "/app/model?tab=data",
  "/app/model?tab=limitations",
  "/app/assistant",
];

const WIDTHS = [360, 390, 768, 1024, 1280, 1440];

test.describe("Responsive overflow matrix", () => {
  for (const width of WIDTHS) {
    test(`no document-level horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      for (const route of RESPONSIVE_ROUTES) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await page.locator("main").waitFor({ state: "visible", timeout: 20_000 });
        // Let lazy route chunks, charts, and queries render before measuring.
        await page.waitForTimeout(route.startsWith("/app") ? 1300 : 700);
        await expectNoHorizontalOverflow(page, `${route} @ ${width}px`);
      }
    });
  }
});

const AXE_ROUTES = [
  { name: "marketing home", path: "/", ready: "Know which accounts are slipping" },
  { name: "product", path: "/product", ready: "Five surfaces." },
  { name: "model & data", path: "/model-and-data", ready: "A churn model you can interrogate." },
  { name: "about", path: "/about", ready: "A portfolio-grade churn intelligence product." },
  { name: "updates", path: "/updates", ready: "Building Averta in the open." },
  { name: "overview", path: "/app", ready: "Revenue Command Center" },
  { name: "accounts", path: "/app/accounts", ready: "Showing" },
  { name: "account 360", path: "/app/accounts/12136", ready: "Why this account, why now" },
  { name: "cohorts", path: "/app/cohorts", ready: "Cohort churn heatmap" },
  { name: "model performance", path: "/app/model", ready: "Candidate model comparison" },
  { name: "model threshold", path: "/app/model?tab=threshold", ready: "Threshold economics simulator" },
  { name: "model explainability", path: "/app/model?tab=explainability", ready: "Global SHAP importance" },
  { name: "model drift", path: "/app/model?tab=drift", ready: "Score PSI drift" },
  { name: "model data", path: "/app/model?tab=data", ready: "Dataset version & lineage" },
  { name: "model limitations", path: "/app/model?tab=limitations", ready: "What this model is and is not" },
  { name: "assistant", path: "/app/assistant", ready: "Ask a question about the portfolio" },
];

test.describe("Accessibility (axe)", () => {
  for (const route of AXE_ROUTES) {
    test(`${route.name} has no serious or critical axe violations`, async ({ page }) => {
      await page.goto(route.path);
      await expect(page.locator("main")).toContainText(route.ready);
      await page.waitForTimeout(route.path.startsWith("/app") ? 1000 : 300);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const serious = results.violations.filter(
        (violation) => violation.impact === "critical" || violation.impact === "serious",
      );
      const summary = serious.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.slice(0, 4).map((node) => ({
          target: node.target.join(" "),
          summary: node.failureSummary?.slice(0, 220),
        })),
      }));
      expect(serious, JSON.stringify(summary, null, 2)).toEqual([]);
    });
  }

  test("dark theme primary routes have no serious axe violations", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    for (const route of [
      { path: "/", ready: "Know which accounts are slipping" },
      { path: "/app", ready: "Revenue Command Center" },
      { path: "/app/accounts", ready: "Showing" },
      { path: "/app/model?tab=threshold", ready: "Threshold economics simulator" },
    ]) {
      await page.goto(route.path);
      await expect(page.locator("main")).toContainText(route.ready);
      await page.waitForTimeout(900);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const serious = results.violations.filter(
        (violation) => violation.impact === "critical" || violation.impact === "serious",
      );
      expect(
        serious.map((violation) => ({ id: violation.id, impact: violation.impact, nodes: violation.nodes.slice(0, 3).map((n) => n.target.join(" ")) })),
        `dark ${route.path}`,
      ).toEqual([]);
    }
  });
});

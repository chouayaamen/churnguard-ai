import { expect, test } from "@playwright/test";

import { setRangeValue } from "./helpers";

test.describe("Model Lab", () => {
  test("performance tab exposes evaluation methodology and backtest", async ({ page }) => {
    await page.goto("/app/model");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Model Lab");
    await expect(page.locator("main")).toContainText("HistGradientBoosting");
    await expect(page.locator("main")).toContainText("Candidate model comparison");
    await expect(page.locator("main")).toContainText("Calibration curve (test)");
    await expect(page.locator("main")).toContainText("Temporal stability on test months");
    await expect(page.locator("main")).toContainText("Rolling-origin walk-forward backtest");
    await expect(page.locator("main")).toContainText("Cost-optimal threshold policy (validation)");
    await expect(page.locator("main")).toContainText("Test risk bands & top-5% ranking");
    await expect(page.locator("main")).toContainText("0.765");
    await expect(page.locator("main")).toContainText("4.22×");
    const selectedRow = page.locator("main table tbody tr", { hasText: "HistGradientBoosting" }).first();
    await expect(selectedRow).toContainText("Selected");
    await expect(page.locator("main table").first().locator("tbody tr")).toHaveCount(3);
    // Selected tab is reflected in ARIA state.
    await expect(page.getByRole("tab", { name: "Performance" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: "Performance" })).toHaveAttribute("aria-controls", "model-tabs-panel-performance");
  });

  test("threshold lab updates via API, URL params, reload, reset and copy link", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/app/model?tab=threshold");
    await expect(page.getByRole("tab", { name: "Threshold Lab" })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("main")).toContainText("Threshold economics simulator");
    await expect(page.locator("main")).toContainText("Precision, recall, contact rate & cost curves");
    await expect(page.locator("main")).toContainText("Test metrics at selected cutoffs");
    const costSlider = page.getByLabel(/Cost of a missed churner/i);
    await expect(costSlider).toHaveValue("2400");

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/model/threshold-analysis") &&
        response.url().includes("cost_false_negative=3600") &&
        response.status() === 200,
    );
    await setRangeValue(page, /Cost of a missed churner/i, 3600);
    await responsePromise;
    await expect(page).toHaveURL(/cost_fn=3600/);
    await expect(costSlider).toHaveValue("3600");

    // Second slider: capacity reference updates URL as well.
    const capacityResponse = page.waitForResponse(
      (response) =>
        response.url().includes("capacity_fraction=0.1") &&
        response.url().includes("cost_false_negative=3600") &&
        response.status() === 200,
    );
    await setRangeValue(page, /Customer Success capacity reference/i, 0.1);
    await capacityResponse;
    await expect(page).toHaveURL(/capacity=0.1/);
    await expect(page.getByLabel(/Customer Success capacity reference/i)).toHaveValue("0.1");

    // Reload reproduces the scenario from the URL.
    await page.reload();
    await expect(page.getByLabel(/Cost of a missed churner/i)).toHaveValue("3600");
    await expect(page.getByLabel(/Customer Success capacity reference/i)).toHaveValue("0.1");
    await expect(page.locator("main")).toContainText("$3,600");

    // Reset defaults restores the clean URL.
    await page.getByRole("button", { name: /Reset defaults/i }).click();
    await expect(page.getByLabel(/Cost of a missed churner/i)).toHaveValue("2400");
    await expect(page).not.toHaveURL(/cost_fn=/);
    await expect(page).not.toHaveURL(/capacity=/);

    // Copy scenario link action gives feedback.
    await page.getByRole("button", { name: /Copy scenario link/i }).click();
    await expect(page.getByRole("status").filter({ hasText: "Scenario link copied" })).toBeVisible();
  });

  test("explainability, drift, data and limitations tabs are URL-addressable", async ({ page }) => {
    await page.goto("/app/model?tab=explainability");
    await expect(page.locator("main")).toContainText("Global SHAP importance");
    await expect(page.locator("main")).toContainText("Permutation importance");
    await expect(page.locator("main")).toContainText("Why did the model flag this account?");
    const accountSelect = page.getByLabel("Account", { exact: true });
    const values = await accountSelect.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    expect(values.length).toBeGreaterThan(1);
    await accountSelect.selectOption(values[1]);
    await expect(page).toHaveURL(new RegExp(`account=${values[1]}`));
    await expect(page.locator("main")).toContainText(`SHAP local explanation · Account #${values[1]}`);
    await expect(page.locator("main")).toContainText("Behavioral segments");

    // Drift tab: real PSI + feature detail.
    await page.getByRole("tab", { name: "Monitoring & Drift" }).click();
    await expect(page).toHaveURL(/tab=drift/);
    await expect(page.locator("main")).toContainText("Score PSI drift");
    await expect(page.locator("main")).toContainText("0.101");
    await expect(page.locator("main")).toContainText("Moderate drift");
    await expect(page.locator("main")).toContainText("Score drift and observed churn");
    await expect(page.locator("main")).toContainText("Feature drift detail");
    const featureTable = page.locator("main table").filter({ hasText: "Reference / current summary" });
    await expect(featureTable.locator("tbody tr")).toHaveCount(24);
    await expect(featureTable).toContainText("Tenure days");

    // Data & Pipeline.
    await page.getByRole("tab", { name: "Data & Pipeline" }).click();
    await expect(page).toHaveURL(/tab=data/);
    await expect(page.locator("main")).toContainText("Dataset version & lineage");
    await expect(page.locator("main")).toContainText("insightflow_20230101_20241231_seed42_d926f72a");
    await expect(page.locator("main")).toContainText("Train / validation / test windows");
    await expect(page.locator("main")).toContainText("Generated InsightFlow rows");
    await expect(page.locator("main")).toContainText("Model feature groups");
    await expect(page.locator("main")).toContainText("27,916,080");
    await expect(page.locator("main")).toContainText("163,333");

    // Limitations.
    await page.getByRole("tab", { name: "Limitations" }).click();
    await expect(page).toHaveURL(/tab=limitations/);
    await expect(page.locator("main")).toContainText("What this model is and is not");
    await expect(page.locator("main")).toContainText("Synthetic data only");
    await expect(page.locator("main")).toContainText("Associations, not causal effects");
    await expect(page.locator("main")).toContainText("Offline drift diagnostic");
    await expect(page.locator("main h2")).toHaveCount(11);

    // Invalid tab falls back to Performance without crashing.
    await page.goto("/app/model?tab=not-a-real-tab");
    await expect(page.getByRole("tab", { name: "Performance" })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("main")).toContainText("Candidate model comparison");
  });
});

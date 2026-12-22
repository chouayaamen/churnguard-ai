import { expect, test } from "@playwright/test";

test.describe("Account 360", () => {
  test("section tabs, sortable drivers, cross-links and back-navigation preserve list query", async ({ page }) => {
    // Navigate from Accounts so the back link carries the list query.
    await page.goto("/app/accounts?risk_band=high&search=12136");
    await expect(page.locator("main table tbody tr")).toHaveCount(1);
    await page.getByRole("link", { name: "Account #12136" }).click();
    await expect(page).toHaveURL(/\/app\/accounts\/12136$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Account #12136");
    await expect(page.locator("main")).toContainText("34.9%");
    await expect(page.locator("main")).toContainText("Why this account, why now");
    await expect(page.locator("main")).toContainText("Risk history timeline");

    // Back link restores the previous list view.
    await page.getByRole("link", { name: "Back to accounts" }).click();
    await expect(page).toHaveURL(/\/app\/accounts\?risk_band=high&search=12136$/);
    await expect(page.locator("main table tbody tr")).toHaveCount(1);
    await page.getByRole("link", { name: "Account #12136" }).click();

    // Drivers tab + sortable table.
    await page.getByRole("tab", { name: "Drivers" }).click();
    await expect(page).toHaveURL(/tab=drivers/);
    await expect(page.getByRole("tabpanel")).toContainText("Risk driver breakdown");
    await expect(page.getByRole("tabpanel")).toContainText("Driver contribution table");
    const sortButton = page.getByRole("button", { name: /Sort by contribution ascending/i });
    const headerCell = page.locator("th", { has: sortButton });
    await expect(headerCell).toHaveAttribute("aria-sort", "descending");
    await sortButton.click();
    await expect(page.locator("th", { has: page.getByRole("button", { name: /Sort by contribution descending/i }) })).toHaveAttribute("aria-sort", "ascending");
    await expect(page.getByRole("tabpanel").locator("table tbody tr")).toHaveCount(8);

    // Signals.
    await page.getByRole("tab", { name: "Signals" }).click();
    await expect(page.getByRole("tabpanel")).toContainText("Engagement & billing signals");
    await expect(page.getByRole("tabpanel")).toContainText("Active days (30d)");
    await expect(page.getByRole("tabpanel")).toContainText("Failed payments (90d)");

    // Playbook.
    await page.getByRole("tab", { name: "Playbook" }).click();
    await expect(page.getByRole("tabpanel")).toContainText("Suggested playbook");
    await expect(page.getByRole("tabpanel")).toContainText("Suggested action:");
    await expect(page.getByRole("tabpanel")).toContainText("Averta is read-only");

    // Context.
    await page.getByRole("tab", { name: "Context" }).click();
    await expect(page.getByRole("tabpanel")).toContainText("Account & model context");
    await expect(page.getByRole("tabpanel")).toContainText("Decision threshold");
    await expect(page.getByRole("tabpanel")).toContainText("Financial Services");

    // Keyboard arrow navigation between tabs.
    await page.getByRole("tab", { name: "Context" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("tab", { name: "Playbook" })).toHaveAttribute("aria-selected", "true");

    // Cross-navigation to Model Lab and Ask Averta.
    await page.getByRole("link", { name: "How scores work" }).click();
    await expect(page).toHaveURL(/\/app\/model\?tab=explainability$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Model Lab");

    await page.goto("/app/accounts/12136");
    await page.getByRole("link", { name: /Ask about this account/i }).click();
    await expect(page).toHaveURL(/\/app\/assistant\?account=12136$/);
    await expect(page.locator("main")).toContainText("Asking about");
    await expect(page.locator("main")).toContainText("Account #12136");
  });
});

test.describe("Retention & Cohorts", () => {
  test("month-range selector, heatmap details, summary and worklist link", async ({ page }) => {
    await page.goto("/app/cohorts");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Retention & Cohorts");
    await expect(page.locator("main")).toContainText("8 cohorts");
    await expect(page.locator("main")).toContainText("12-month view");
    await expect(page.locator("main")).toContainText("Cohort summary");

    // Heatmap cells are accessible buttons with a details region.
    const cells = page.locator("main table button[aria-pressed]");
    await expect(cells.first()).toBeVisible();
    const pressedBefore = await page.locator("main table button[aria-pressed='true']").count();
    expect(pressedBefore).toBe(0);
    await cells.first().click();
    await expect(page.locator("main table button[aria-pressed='true']")).toHaveCount(1);
    const details = page.locator('[aria-live="polite"]').filter({ hasText: /2023-Q1|2024-Q4/ }).first();
    await expect(details).toContainText(/observed 60-day churn|Suppressed|No observed labeled snapshots/);

    // Month range control updates API + URL.
    const apiResponse = page.waitForResponse((response) => response.url().includes("/analytics/cohorts?max_months=6"));
    await page.getByLabel("Month range", { exact: true }).selectOption("6");
    await apiResponse;
    await expect(page).toHaveURL(/months=6/);
    await expect(page.locator("main")).toContainText("6-month view");
    await expect(page.locator("main table thead th", { hasText: /^M5$/ }).first()).toBeVisible();
    await expect(page.locator("main table thead th", { hasText: /^M6$/ })).toHaveCount(0);

    // Reload preserves the selected range.
    await page.reload();
    await expect(page.getByLabel("Month range", { exact: true })).toHaveValue("6");
    await expect(page).toHaveURL(/months=6/);

    // Worklist link routes into Accounts with URL filters.
    await page.getByRole("link", { name: "Open high-risk accounts" }).first().click();
    await expect(page).toHaveURL(/\/app\/accounts\?risk_band=high&sort=priority_desc$/);
    await expect(page.getByRole("tab", { name: /^High/ })).toHaveAttribute("aria-selected", "true");
  });
});

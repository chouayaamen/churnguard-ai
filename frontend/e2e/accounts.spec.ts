import fs from "node:fs";

import { expect, test } from "@playwright/test";

test.describe("Accounts Explorer", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/app/accounts");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounts");
    await expect(page.locator("main table tbody tr").first()).toBeVisible();
  });

  test("search, filters, sorting, pagination and URL state round-trip", async ({ page }) => {
    const search = page.getByRole("searchbox", { name: "Search accounts by ID" });
    await search.fill("12136");
    await expect(page).toHaveURL(/search=12136/);
    await expect(page.locator("main")).toContainText("1–1 of 1 accounts");
    await expect(page.locator("main table tbody tr")).toHaveCount(1);
    await expect(page.locator("main table tbody")).toContainText("Account #12136");

    // Clear search and filter to High + Professional.
    await search.fill("");
    await expect(page).not.toHaveURL(/search=12136/);
    await page.getByRole("tab", { name: /^High/ }).click();
    await expect(page).toHaveURL(/risk_band=high/);
    await expect(page.locator("main")).toContainText("of 2,703 accounts");
    await expect(page.getByRole("tab", { name: /^High/ })).toHaveAttribute("aria-selected", "true");

    await page.getByLabel("Plan", { exact: true }).selectOption("professional");
    await expect(page).toHaveURL(/plan=professional/);
    await expect(page.locator("main")).toContainText("of 986 accounts");

    await page.getByLabel("Sort by", { exact: true }).selectOption("mrr_desc");
    await expect(page).toHaveURL(/sort=mrr_desc/);
    await page.getByLabel("Rows per page", { exact: true }).selectOption("50");
    await expect(page).toHaveURL(/limit=50/);

    // Reload restores the exact view from the URL.
    await page.reload();
    await expect(page.getByRole("tab", { name: /^High/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Plan", { exact: true })).toHaveValue("professional");
    await expect(page.getByLabel("Sort by", { exact: true })).toHaveValue("mrr_desc");
    await expect(page.getByLabel("Rows per page", { exact: true })).toHaveValue("50");
    await expect(page.locator("main")).toContainText("of 986 accounts");

    // Direct deep link with URL parameters recovers the same view on a cold load.
    await page.goto("/app/accounts?risk_band=medium&plan=starter&sort=renewal_asc&limit=10&offset=0");
    await expect(page.getByRole("tab", { name: /^Medium/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Plan", { exact: true })).toHaveValue("starter");
    await expect(page.getByLabel("Sort by", { exact: true })).toHaveValue("renewal_asc");
    await expect(page.getByLabel("Rows per page", { exact: true })).toHaveValue("10");
    await expect(page.locator("main")).toContainText("of 215 accounts");

    // Reset returns to the clean URL and full portfolio.
    await page.getByRole("button", { name: /^Reset$/ }).click();
    await expect(page).toHaveURL(/\/app\/accounts$/);
    await expect(page.locator("main")).toContainText("of 12,138 accounts");
    await expect(page.getByRole("tab", { name: /^All/ })).toHaveAttribute("aria-selected", "true");
  });

  test("pagination next/prev updates offset and rows", async ({ page }) => {
    await expect(page.locator("main")).toContainText("1–25 of 12,138 accounts");
    await page.getByRole("button", { name: /^Next/ }).click();
    await expect(page).toHaveURL(/offset=25/);
    await expect(page.locator("main")).toContainText("26–50 of 12,138 accounts");
    await expect(page.locator("main")).toContainText("Page 2 of 486");
    await page.getByRole("button", { name: /^Prev/ }).click();
    await expect(page).not.toHaveURL(/offset=25/);
    await expect(page.locator("main")).toContainText("1–25 of 12,138 accounts");
  });

  test("preset view, active filter chips, and quick-view drawer", async ({ page }) => {
    await page.getByLabel("View", { exact: true }).selectOption({ label: "High-risk renewals" });
    await expect(page).toHaveURL(/risk_band=high&sort=renewal_asc/);
    await expect(page.getByRole("tab", { name: /^High/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("main")).toContainText("of 2,703 accounts");
    await expect(page.getByRole("button", { name: /Remove filter High risk/ })).toBeVisible();

    // Remove the risk filter chip.
    await page.getByRole("button", { name: /Remove filter High risk/ }).click();
    await expect(page).not.toHaveURL(/risk_band=high/);

    // Search for one account and open quick view.
    await page.goto("/app/accounts?search=12136");
    await expect(page.locator("main table tbody tr")).toHaveCount(1);
    await page.getByRole("button", { name: "Quick view account 12136" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("heading", { name: "Account #12136" })).toBeVisible();
    await expect(drawer).toContainText("Why this account, why now");
    await expect(drawer).toContainText("Top risk drivers");
    await expect(drawer).toContainText("Suggested playbook");
    await expect(page).toHaveURL(/preview=12136/);
    await drawer.getByRole("button", { name: "Close panel" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).not.toHaveURL(/preview=12136/);
  });

  test("CSV export downloads the full filtered set and selected rows", async ({ page }) => {
    await page.goto("/app/accounts?risk_band=high&plan=professional&sort=priority_desc");
    await expect(page.locator("main")).toContainText("of 986 accounts");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Export CSV$/ }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("averta_accounts_2024-12-31.csv");
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const lines = fs.readFileSync(filePath as string, "utf8").trim().split("\n");
    expect(lines[0]).toBe(
      "risk_rank,account_id,plan_code,billing_cycle,company_size,industry,mrr,churn_probability,risk_band,priority_score,renewal_date,days_to_renewal,risk_delta_30d,top_driver",
    );
    expect(lines.length).toBe(987); // header + 986 filtered accounts
    expect(lines[1]).toContain("professional");
    expect(lines[1]).toContain("high");

    // Read-only bulk actions: select two rows, export selected, clear.
    await page.goto("/app/accounts");
    await expect(page.locator("main table tbody tr").first()).toBeVisible();
    const checkboxes = page.locator('main table tbody input[type="checkbox"]');
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
    const bulk = page.getByRole("region", { name: "Bulk actions for selected accounts" });
    await expect(bulk).toContainText("2 selected");
    const [selectedDownload] = await Promise.all([
      page.waitForEvent("download"),
      bulk.getByRole("button", { name: /Export selected/ }).click(),
    ]);
    expect(selectedDownload.suggestedFilename()).toBe("averta_accounts_selected_2024-12-31.csv");
    const selectedPath = await selectedDownload.path();
    const selectedLines = fs.readFileSync(selectedPath as string, "utf8").trim().split("\n");
    expect(selectedLines.length).toBe(3);
    await bulk.getByRole("button", { name: "Clear selection" }).click();
    await expect(bulk).toHaveCount(0);
  });

  test("empty result state offers a clear-filters recovery", async ({ page }) => {
    await page.getByRole("searchbox", { name: "Search accounts by ID" }).fill("999999999");
    await expect(page.locator("main")).toContainText("No accounts match these filters");
    await page.getByRole("button", { name: "Clear all filters" }).last().click();
    await expect(page.locator("main")).toContainText("of 12,138 accounts");
  });
});

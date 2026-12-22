import { expect, test } from "@playwright/test";

import { waitForMain } from "./helpers";

test.describe("Marketing website and routing", () => {
  test("home page → live demo journey and key marketing pages", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Averta/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Know which accounts are slipping");

    // Top marketing navigation contains Product, Model & data, About only (no Updates / Docs).
    const marketingNav = page.getByRole("navigation", { name: "Marketing" });
    await expect(marketingNav.getByRole("link")).toHaveText(["Product", "Model & data", "About"]);

    // Product window image loaded (real screenshot from /screenshots).
    const heroImg = page.locator('main img[alt*="Revenue Command Center" i]').first();
    await expect(heroImg).toBeVisible();
    await expect
      .poll(async () => heroImg.evaluate((img) => (img as HTMLImageElement).naturalWidth), { timeout: 10_000 })
      .toBeGreaterThan(0);

    // Proof metrics tab keyboard/click interaction.
    await page.getByRole("tab", { name: /2,703/ }).click();
    await expect(page.locator("#proof-panel")).toContainText("high-risk MRR exposure");
    await expect(page.locator("#proof-panel")).toContainText("$562,437");

    // Bento card opens accessible dialog and closes with Escape.
    const bento = page.locator('button[aria-haspopup="dialog"]').first();
    await bento.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("What the live surface does");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Primary CTA goes to the live application.
    await page.locator("main").getByRole("link", { name: /Open live demo/i }).first().click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Revenue Command Center");
    await expect(page.locator("main")).toContainText("12,138");
    await expect(page.locator("main")).toContainText("$562,437");

    // Marketing sub-pages render their H1 and key content.
    for (const [path, heading, snippet] of [
      ["/product", "Five surfaces.", "Turn exposure into a triage queue."],
      ["/model-and-data", "A churn model you can interrogate.", "Thresholds are a business choice."],
      ["/about", "A portfolio-grade churn intelligence product.", "InsightFlow is fictional."],
      ["/updates", "Building Averta in the open.", "Ask Averta"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
      await expect(page.locator("main")).toContainText(snippet);
    }
  });

  test("marketing mobile navigation sheet opens, navigates and closes", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Open navigation menu" });
    await expect(trigger).toBeVisible();
    await trigger.click();
    const sheet = page.getByRole("dialog", { name: "Site navigation" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("link", { name: "Updates" })).toHaveCount(0);
    await expect(sheet.getByRole("link", { name: /docs/i })).toHaveCount(0);
    await sheet.getByRole("link", { name: "Product" }).click();
    await expect(page).toHaveURL(/\/product$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Five surfaces.");
    await expect(page.getByRole("dialog", { name: "Site navigation" })).toHaveCount(0);
  });

  test("legacy application routes redirect to /app preserving query strings", async ({ page }) => {
    await page.goto("/accounts?risk_band=high&plan=professional&sort=mrr_desc");
    await expect(page).toHaveURL(/\/app\/accounts\?risk_band=high&plan=professional&sort=mrr_desc$/);
    await waitForMain(page);
    await expect(page.getByRole("tab", { name: /^High/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Plan", { exact: true })).toHaveValue("professional");
    await expect(page.getByLabel("Sort by", { exact: true })).toHaveValue("mrr_desc");

    await page.goto("/model?tab=explainability");
    await expect(page).toHaveURL(/\/app\/model\?tab=explainability$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Model Lab");

    await page.goto("/cohorts");
    await expect(page).toHaveURL(/\/app\/cohorts$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Retention & Cohorts");

    await page.goto("/assistant");
    await expect(page).toHaveURL(/\/app\/assistant$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask Averta");

    await page.goto("/demo");
    await expect(page).toHaveURL(/\/app$/);
  });

  test("API routes stay at root and are never redirected", async ({ request }) => {
    const health = await request.get("/health");
    expect(health.status()).toBe(200);
    expect((await health.json()).snapshot_date).toBe("2024-12-31");

    const accounts = await request.get("/accounts?limit=5&risk_band=high", { headers: { Accept: "application/json" } });
    expect(accounts.status()).toBe(200);
    expect(accounts.headers()["content-type"]).toContain("application/json");
    const accountsJson = await accounts.json();
    expect(accountsJson.total).toBe(2703);
    expect(accountsJson.aggregates.high_risk_accounts).toBe(2703);
    expect(accountsJson.aggregates.total_mrr).toBeGreaterThan(0);

    const info = await request.get("/model/info");
    expect(info.status()).toBe(200);
    expect((await info.json()).model_name).toBe("hist_gradient_boosting");

    const status = await request.get("/assistant/status");
    expect(status.status()).toBe(200);
    const statusJson = await status.json();
    expect(statusJson.configured).toBe(false);
    expect(statusJson.provider).toBe("none");
    expect(statusJson.demo_available).toBe(true);

    const docs = await request.get("/docs");
    expect(docs.status()).toBe(200);
    const openapi = await request.get("/openapi.json");
    expect(openapi.status()).toBe(200);
    const paths = Object.keys((await openapi.json()).paths);
    expect(paths).toEqual(expect.arrayContaining(["/accounts", "/accounts/export.csv", "/analytics/summary"]));
    // Existing API paths preserved.
    for (const preserved of [
      "/health",
      "/model/info",
      "/accounts",
      "/accounts/{account_id}",
      "/accounts/{account_id}/history",
      "/accounts/{account_id}/explanation",
      "/analytics/summary",
      "/analytics/mrr-at-risk-history",
      "/analytics/renewals",
      "/analytics/segments",
      "/analytics/risk-value-matrix",
      "/analytics/risk-movers",
      "/analytics/cohorts",
      "/analytics/retention-scenario",
      "/model/report",
      "/model/explain",
      "/model/dataset",
      "/model/threshold-analysis",
      "/model/drift",
      "/assistant/status",
      "/assistant/ask",
      "/assistant/ask/stream",
    ]) {
      expect(paths, `missing API path ${preserved}`).toContain(preserved);
    }

    const exportResponse = await request.get("/accounts/export.csv?risk_band=high&plan=enterprise&sort=mrr_desc");
    expect(exportResponse.status()).toBe(200);
    expect(exportResponse.headers()["content-type"]).toContain("text/csv");
    expect(exportResponse.headers()["content-disposition"]).toContain("averta_accounts_2024-12-31.csv");
    const csvLines = (await exportResponse.text()).trim().split("\n");
    expect(csvLines[0]).toBe(
      "risk_rank,account_id,plan_code,billing_cycle,company_size,industry,mrr,churn_probability,risk_band,priority_score,renewal_date,days_to_renewal,risk_delta_30d,top_driver",
    );
    const filtered = await request.get("/accounts?risk_band=high&plan=enterprise&limit=1");
    const expectedTotal = (await filtered.json()).total as number;
    expect(expectedTotal).toBeGreaterThan(0);
    expect(csvLines.length).toBe(expectedTotal + 1);
    expect(csvLines[1]).toContain("enterprise");
  });

  test("cold-cache deep links, not-found and error states", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(String(error)));

    await page.goto("/app/accounts/12136");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Account #12136");
    await expect(page.locator("main")).not.toContainText("Unexpected token");
    await expect(page.locator("main")).toContainText("Why this account, why now");
    expect(pageErrors).toEqual([]);

    await page.goto("/app/accounts/999999");
    await expect(page.locator("main")).toContainText("Account not found");
    await expect(page.locator("main")).toContainText("Account #999999 was not found in the current snapshot.");
    await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);

    await page.goto("/app/accounts/not-a-number");
    await expect(page.locator("main")).toContainText("Invalid account");

    await page.goto("/app/does-not-exist");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("find that page");

    await page.goto("/definitely-not-a-marketing-page");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found.");
  });
});

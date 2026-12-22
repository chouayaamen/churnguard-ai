import { expect, test } from "@playwright/test";

test.describe("Ask Averta", () => {
  test("demo mode answers with OpenUI, clears, persists in session, and contextual account flow works", async ({ page }) => {
    await page.goto("/app/assistant");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask Averta");
    await expect(page.locator("main")).toContainText("Demo templates · no API key");

    // Exactly one suggestion button per question (duplicate buttons removed).
    const suggestion = "Which segments carry the most high-risk MRR?";
    await expect(page.getByRole("button", { name: suggestion, exact: true })).toHaveCount(1);

    const input = page.getByRole("textbox", { name: "Question for Ask Averta" });
    await input.fill(suggestion);
    await input.press("Enter");
    await expect(page.locator("main")).toContainText("Demo template · no model call");
    await expect(page.getByRole("heading", { name: "High-risk MRR by segment" })).toBeVisible();
    await expect(page.locator("main")).toContainText("$562,437");
    await expect(page.locator("main table").first()).toContainText("Enterprise");
    await expect(page.getByRole("button", { name: /Show the top rising-risk accounts/i }).first()).toBeVisible();
    await expect(input).toBeEnabled();

    // Session persistence: reload restores the completed turn.
    await page.reload();
    await expect(page.getByRole("heading", { name: "High-risk MRR by segment" })).toBeVisible();

    // Clear resets the conversation and storage.
    await page.getByRole("button", { name: /^Clear$/ }).click();
    await expect(page.getByRole("heading", { name: "Ask a question about the portfolio" })).toBeVisible();
    const stored = await page.evaluate(() => window.sessionStorage.getItem("averta-assistant-session"));
    expect(stored).toBeNull();

    // Contextual account flow: chip visible, suggested question explains the account.
    await page.goto("/app/assistant?account=12136");
    await expect(page.locator("main")).toContainText("Asking about");
    await expect(page.locator("main")).toContainText("Account #12136");
    await expect(page.getByRole("button", { name: "Explain account 12136", exact: true })).toHaveCount(1);
    await page.getByRole("button", { name: "Explain account 12136", exact: true }).click();
    await expect(page.locator("main")).toContainText("Demo template · no model call");
    await expect(page.locator("main")).toContainText("12136");
    await page.getByRole("button", { name: /^Remove$/ }).click();
    await expect(page).not.toHaveURL(/account=12136/);
  });
});

test.describe("Application shell", () => {
  test("command palette navigates, searches accounts, and closes with Escape", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Revenue Command Center");

    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await expect(palette).toContainText("Navigate");
    await expect(palette).toContainText("Views");
    await expect(palette).toContainText("Actions");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);

    // `/` opens the palette when not typing.
    await page.keyboard.press("/");
    await expect(palette).toBeVisible();
    const search = palette.getByRole("combobox", { name: "Search pages, accounts and actions" });
    await search.fill("12136");
    const accountOption = palette.getByRole("option", { name: /Account #12136/ });
    await expect(accountOption).toBeVisible();
    await accountOption.click();
    await expect(page).toHaveURL(/\/app\/accounts\/12136$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Account #12136");

    // Palette can also navigate to a page.
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search pages, accounts and actions" }).fill("Retention");
    await page.getByRole("option", { name: /Retention & Cohorts/ }).click();
    await expect(page).toHaveURL(/\/app\/cohorts$/);
  });

  test("preferences: Light / Dark / System themes and density persist across reload", async ({ page }) => {
    await page.goto("/app");
    const trigger = page.getByRole("button", { name: "Preferences: theme and density" });
    await trigger.click();
    const prefs = page.getByRole("dialog", { name: "Preferences" });
    await expect(prefs).toBeVisible();

    await prefs.getByRole("button", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(prefs.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => localStorage.getItem("averta-theme"))).toBe("dark");

    // Density preference persists.
    await prefs.getByRole("button", { name: "Compact" }).click();
    await expect(page.locator("html")).toHaveClass(/density-compact/);

    // Escape closes the popover and returns focus.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Preferences" })).toHaveCount(0);

    // Reload keeps the selected theme and density.
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveClass(/density-compact/);
    expect(await page.evaluate(() => localStorage.getItem("averta-density"))).toBe("compact");

    // Switch to system: resolved theme follows the emulated OS colour scheme.
    await page.getByRole("button", { name: "Preferences: theme and density" }).click();
    await page.getByRole("dialog", { name: "Preferences" }).getByRole("button", { name: "System" }).click();
    expect(await page.evaluate(() => localStorage.getItem("averta-theme"))).toBe("system");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveClass(/dark/);

    // Light preference.
    await page.getByRole("dialog", { name: "Preferences" }).getByRole("button", { name: "Light" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    expect(await page.evaluate(() => localStorage.getItem("averta-theme"))).toBe("light");
  });

  test("sidebar navigation, brand-to-landing link, and mobile drawer work", async ({ page }) => {
    await page.goto("/app");
    const primaryNav = page.getByRole("navigation", { name: "Primary" });
    await expect(primaryNav).toBeVisible();
    await primaryNav.getByRole("link", { name: "Model Lab" }).click();
    await expect(page).toHaveURL(/\/app\/model$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Model Lab");

    // Brand logo at the top of the workspace returns to the public landing page.
    await page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "Averta home" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Know which accounts are slipping");

    // Back to the workspace for the remaining checks.
    await page.goto("/app");
    // Preset view link in sidebar opens filtered Accounts.
    await primaryNav.getByRole("link", { name: /Enterprise at risk/ }).click();
    await expect(page).toHaveURL(/\/app\/accounts\?risk_band=high&plan=enterprise&sort=mrr_desc$/);
    await expect(page.getByRole("tab", { name: /^High/ })).toHaveAttribute("aria-selected", "true");

    // Mobile navigation drawer.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app");
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeHidden();
    await page.getByRole("button", { name: "Open navigation" }).click();
    const drawer = page.getByRole("dialog", { name: "Navigation" });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: "Accounts" }).click();
    await expect(page).toHaveURL(/\/app\/accounts$/);
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
  });

  test("legacy sidebar collapsible rail and status survive reload", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/app");
    const aside = page.locator("aside");
    await expect(aside).toContainText("InsightFlow demo");
    await expect(aside).toContainText("Synthetic portfolio");
    await expect(aside).toContainText("Snapshot 2024-12-31");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
  });
});

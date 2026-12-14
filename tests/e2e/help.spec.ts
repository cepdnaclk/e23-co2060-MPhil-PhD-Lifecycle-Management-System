import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { helpQuestions } from "../support/help-questions";
import { loadExternalTestAccounts, signInAs } from "./support/external-test-accounts";

const accounts = loadExternalTestAccounts();
const dashboardHelp = "/dashboard/help";
const controls = "[data-help-controls]";

test.use({ screenshot: "off", trace: "off", video: "off" });

async function submitSearch(page: Page, question: string) {
  await page.getByRole("searchbox", { name: "Search help articles" }).fill(question);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Search results" })).toBeVisible();
}

async function expectLauncherPosition(page: Page) {
  const dock = page.locator(controls);
  const help = dock.getByRole("link", { name: "Help", exact: true });
  await expect(dock).toHaveCount(1);
  await expect(page.getByRole("button", { name: "AI Assistant" })).toHaveCount(0);
  await expect(dock).toHaveCSS("position", "fixed");
  await expect(help).toBeInViewport({ ratio: 1 });
  const helpBox = (await help.boundingBox())!;
  const messages = (await page.getByRole("link", { name: /^Messages/ }).boundingBox())!;
  expect(helpBox.width).toBeGreaterThanOrEqual(44);
  expect([helpBox.width, helpBox.height]).toEqual([messages.width, messages.height]);
  expect(helpBox.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  const bottom = page.viewportSize()!.height - helpBox.y - helpBox.height;
  const isDev = await dock.getAttribute("data-development") !== null;
  expect(bottom).toBeGreaterThanOrEqual(isDev ? 58 : 10);
  if (isDev) {
    const indicator = page.locator("nextjs-portal").getByRole("button", { name: /Open Next\.js Dev Tools/i });
    if (await indicator.isVisible()) {
      const box = (await indicator.boundingBox())!;
      expect(helpBox.y + helpBox.height).toBeLessThanOrEqual(box.y - 4);
    }
  }
  return helpBox;
}

async function expectCompactWorkspaceTools(page: Page) {
  const header = page.getByRole("navigation", { name: "Dashboard header" });
  const tools = header.locator(controls);
  await expect(tools).toHaveCSS("position", "static");
  await expect(tools.getByRole("link", { name: "Help", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(header.getByRole("link", { name: /^Messages/ })).toBeInViewport({ ratio: 1 });
  const dock = (await tools.boundingBox())!;
  const content = (await page.locator("#dashboard-content").boundingBox())!;
  expect(dock.y + dock.height).toBeLessThanOrEqual(content.y);
}

test.describe("public Help Center", () => {
  test("opens from application and login and finds both public workflows", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    for (const entry of ["/apply", "/login"]) {
      await page.goto(entry);
      await page.getByRole("navigation").getByRole("link", { name: "Help", exact: true }).click();
      await expect(page).toHaveURL("/help");
      await expect(page.getByRole("heading", { name: "Help Center" })).toBeVisible();
    }
    for (const entry of helpQuestions.filter(({ role }) => role === null)) {
      await page.goto("/help");
      await submitSearch(page, entry.question);
      const first = page.getByRole("region", { name: "Search results" }).getByRole("list").getByRole("link").first();
      await expect(first).toHaveAttribute("href", `/help/${entry.article}`);
      await first.click();
      await expect(page.getByRole("article")).toContainText(entry.essential);
      await page.getByRole("article").locator(`a[href="${entry.route}"]`).click();
      await expect(page).toHaveURL(entry.route);
    }
    await page.goto("/help");
    await submitSearch(page, "sourdough");
    await expect(page.getByText("No articles match your search.", { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Clear search" }).click();
    await expect(page.getByRole("heading", { name: "Applications and sign-in" })).toBeVisible();
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(axe.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
  });

  test("filters direct article URLs and requires sign-in for dashboard help", async ({ page, request }) => {
    const retired = await request.post("/api/help/assistant", { data: {} });
    expect(retired.status()).toBe(404);
    const response = await request.get("/help/hod-admission");
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain("Record an admission decision");
    const missing = await page.goto("/help/no-such-article");
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole("link", { name: /help center|help/i }).first()).toBeVisible();
    await page.goto(`${dashboardHelp}/student-progress`);
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fhelp$/);
  });
});

test.describe("signed-in Help Center", { tag: "@external" }, () => {
  test.skip(!accounts, "Configure isolated synthetic browser accounts.");

  for (const entry of helpQuestions) {
    const { role } = entry;
    if (!role) continue;
    test(`${role} searches its own guides and opens the documented destination`, async ({ page }) => {
      await signInAs(page, accounts!, role);
      await expectLauncherPosition(page);
      await page.locator(controls).getByRole("link", { name: "Help", exact: true }).click();
      await expect(page).toHaveURL(dashboardHelp);
      await submitSearch(page, entry.question);
      const results = page.getByRole("region", { name: "Search results" });
      const first = results.getByRole("list").getByRole("link").first();
      await expect(first).toHaveAttribute("href", `${dashboardHelp}/${entry.article}`);
      await first.click();
      await expect(page.getByRole("article")).toContainText(entry.essential);
      await page.getByRole("article").locator(`a[href="${entry.route}"]`).click();
      await expect(page).toHaveURL(entry.route);
      const forbidden = role === "HOD" ? "student-progress" : "hod-admission";
      const result = await page.goto(`${dashboardHelp}/${forbidden}`);
      expect(result?.headers()["cache-control"]).toContain("no-store");
      await expect(page.getByRole("heading", { name: "Help article unavailable" })).toBeVisible();
      await expect(page.getByRole("article")).toHaveCount(0);
    });
  }

  test("keeps Help reachable in the role and account shells with both sidebars, themes, and keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 680 });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await signInAs(page, accounts!, "STUDENT");
    await page.bringToFront();
    const toggle = page.getByRole("button", { name: "Expand or collapse dashboard navigation" });
    const dock = page.locator(controls);
    const help = dock.getByRole("link", { name: "Help", exact: true });
    await expect(page.getByRole("button", { name: /^Open profile panel for / })).toBeVisible();
    await help.focus();
    await expect(page.getByRole("tooltip")).toHaveText("Help");
    if (await dock.getAttribute("data-sidebar-expanded")) await toggle.click();
    const collapsed = await expectLauncherPosition(page);
    await toggle.click();
    await expect(dock).toHaveAttribute("data-sidebar-expanded", "true");
    expect((await expectLauncherPosition(page)).x).toBeGreaterThan(collapsed.x);

    await page.goto(dashboardHelp);
    const beforeScroll = await expectLauncherPosition(page);
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    expect(await expectLauncherPosition(page)).toEqual(beforeScroll);

    await page.goto("/dashboard/account");
    await expectLauncherPosition(page);
    const theme = page.getByRole("button", { name: "Dark mode" });
    if (await theme.getAttribute("aria-pressed") === "true") await theme.click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    const light = await help.evaluate((element) => getComputedStyle(element).backgroundColor);
    await theme.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect.poll(() => help.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(light);

    await page.setViewportSize({ width: 320, height: 200 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expectCompactWorkspaceTools(page);
    await page.evaluate(() => window.scrollTo({ top: 150, behavior: "instant" }));
    await expect(page.getByRole("link", { name: "Back to top" })).toBeInViewport();

    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.getByRole("button", { name: "Open dashboard navigation" }).click();
    await expect(dock).toBeHidden();
    await page.getByRole("button", { name: "Close dashboard navigation" }).click();
    await expectCompactWorkspaceTools(page);
    await help.press("Enter");
    await expect(page).toHaveURL(dashboardHelp);
    await expect(page.getByRole("heading", { name: "Help Center" })).toBeVisible();

    await page.goto(`${dashboardHelp}/student-progress`);
    await expect(page.getByRole("heading", { name: "Submit a progress milestone" })).toBeVisible();
    await page.context().clearCookies();
    await signInAs(page, accounts!, "SUPERVISOR");
    await page.goto(`${dashboardHelp}/student-progress`);
    await expect(page.getByRole("heading", { name: "Help article unavailable" })).toBeVisible();
  });
});

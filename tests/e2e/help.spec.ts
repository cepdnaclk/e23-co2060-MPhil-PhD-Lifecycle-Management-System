import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { ACCOUNT_SESSION_STORAGE } from "../../src/lib/account/client";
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
  const row = page.locator(controls);
  const help = row.getByRole("link", { name: "Help", exact: true });
  const assistant = row.getByRole("button", { name: "AI Assistant", exact: true });
  await expect(row).toHaveCount(1);
  await expect(row).toHaveCSS("position", "fixed");
  await expect(help).toBeInViewport({ ratio: 1 });
  await expect(assistant).toBeInViewport({ ratio: 1 });
  const first = (await help.boundingBox())!;
  const second = (await assistant.boundingBox())!;
  const messages = (await page.getByRole("link", { name: /^Messages/ }).boundingBox())!;
  expect(first.x).toBe(second.x);
  expect(first.y + first.height).toBeLessThan(second.y);
  expect(first.width).toBeGreaterThanOrEqual(44);
  expect([first.width, first.height]).toEqual([messages.width, messages.height]);
  expect([second.width, second.height]).toEqual([messages.width, messages.height]);
  expect(first.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  const bottom = page.viewportSize()!.height - second.y - second.height;
  const isDev = await row.getAttribute("data-development") !== null;
  expect(bottom).toBeGreaterThanOrEqual(isDev ? 58 : 10);
  if (isDev) {
    const indicator = page.locator("nextjs-portal").getByRole("button", { name: /Open Next\.js Dev Tools/i });
    if (await indicator.isVisible()) {
      const box = (await indicator.boundingBox())!;
      expect(second.y + second.height).toBeLessThanOrEqual(box.y - 4);
    }
  }
  return first;
}

async function expectCompactWorkspaceTools(page: Page) {
  const header = page.getByRole("navigation", { name: "Dashboard header" });
  const tools = header.locator(controls);
  await expect(tools).toHaveCSS("position", "static");
  await expect(tools.getByRole("link", { name: "Help", exact: true })).toBeInViewport({ ratio: 1 });
  await expect(tools.getByRole("button", { name: "AI Assistant", exact: true })).toBeInViewport({ ratio: 1 });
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
    await expect(page.getByRole("button", { name: "AI Assistant", exact: true })).toHaveCount(0);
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

  test("denies anonymous assistant requests and filters direct article URLs", async ({ page, request }) => {
    const response = await request.get("/help/hod-admission");
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain("Record an admission decision");
    const missing = await page.goto("/help/no-such-article");
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole("link", { name: /help center|help/i }).first()).toBeVisible();
    await page.goto(`${dashboardHelp}/student-progress`);
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fhelp$/);
    const assistant = await request.post("/api/help/assistant", { data: { question: "Submit a progress report" } });
    expect(assistant.status()).toBe(401);
    expect(assistant.headers()["cache-control"]).toBe("private, no-store");
  });
});

test.describe("signed-in Help Center and AI Assistant", { tag: "@external" }, () => {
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

  test("keeps controls reachable in the role and account shells with both sidebars, themes, and keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 680 });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await signInAs(page, accounts!, "STUDENT");
    await page.bringToFront();
    const toggle = page.getByRole("button", { name: "Expand or collapse dashboard navigation" });
    const row = page.locator(controls);
    await expect(page.getByRole("button", { name: /^Open profile panel for / })).toBeVisible();
    await row.getByRole("link", { name: "Help", exact: true }).focus();
    await expect(page.getByRole("tooltip")).toHaveText("Help");
    await row.getByRole("button", { name: "AI Assistant", exact: true }).focus();
    await expect(page.getByRole("tooltip")).toHaveText("AI Assistant");
    if (await row.getAttribute("data-sidebar-expanded")) await toggle.click();
    const collapsed = await expectLauncherPosition(page);
    await toggle.click();
    await expect(row).toHaveAttribute("data-sidebar-expanded", "true");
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
    const button = row.getByRole("link", { name: "Help" });
    const light = await button.evaluate((element) => getComputedStyle(element).backgroundColor);
    await theme.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect.poll(() => button.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(light);

    await page.setViewportSize({ width: 320, height: 200 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expectCompactWorkspaceTools(page);
    await page.evaluate(() => window.scrollTo({ top: 150, behavior: "instant" }));
    await expect(page.getByRole("link", { name: "Back to top" })).toBeInViewport();

    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.getByRole("button", { name: "Open dashboard navigation" }).click();
    await expect(row).toBeHidden();
    await page.getByRole("button", { name: "Close dashboard navigation" }).click();
    await expectCompactWorkspaceTools(page);
    const trigger = row.getByRole("button", { name: "AI Assistant", exact: true });
    await trigger.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Workspace guide" });
    await expect(dialog).toBeVisible();
    const question = dialog.getByRole("textbox", { name: "Your question" });
    await expect(question).toBeFocused();
    await expect(question).toBeInViewport({ ratio: 1 });
    await question.fill("How do I submit a progress milestone report?");
    await dialog.getByRole("button", { name: "Send question" }).click();
    await expect(dialog.getByRole("button", { name: "Read complete response" })).toBeVisible();
    const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(axe.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.press("Enter");
    await expect(question).toHaveValue("");
    await page.evaluate((key) => window.dispatchEvent(new StorageEvent("storage", { key })), ACCOUNT_SESSION_STORAGE);
    await expect(dialog).toBeHidden();

    await page.goto(`${dashboardHelp}/student-progress`);
    await expect(page.getByRole("heading", { name: "Submit a progress milestone" })).toBeVisible();
    await page.context().clearCookies();
    await signInAs(page, accounts!, "SUPERVISOR");
    await page.goto(`${dashboardHelp}/student-progress`);
    await expect(page.getByRole("heading", { name: "Help article unavailable" })).toBeVisible();
  });
});

import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { ACCOUNT_SESSION_STORAGE } from "../../src/lib/account/client";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "../../src/lib/security/request-shared";
import {
  EXTERNAL_TEST_ROLES, loadExternalTestAccounts, ROLE_DASHBOARD_PATHS, signInAs, type ExternalTestRole,
} from "./support/external-test-accounts";

const accounts = loadExternalTestAccounts();
const emulatorOrigin = process.env.PGLMS_MESSAGING_AUTH_EMULATOR_ORIGIN;
const messagesPath = "/dashboard/messages";

test.use({ screenshot: "off", trace: "off", video: "off" });

async function signIn(page: Page, role: ExternalTestRole) {
  if (!accounts) throw new Error("Messaging browser tests require synthetic accounts.");
  if (!emulatorOrigin) return signInAs(page, accounts, role);

  await page.goto("/login");
  const origin = new URL(page.url());
  const emulator = new URL(emulatorOrigin);
  if ([origin, emulator].some((url) => url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error("Messaging emulator sign-in requires a loopback application and Auth Emulator.");
  }
  const token = await page.request.post(new URL("/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local-test", emulator).href, {
    data: { ...accounts[role], returnSecureToken: true },
  });
  if (!token.ok()) throw new Error("Synthetic Firebase sign-in failed.");
  const { idToken } = await token.json() as { idToken: string };
  const session = await page.request.post("/api/auth/session", { headers: { origin: origin.origin }, data: { idToken } });
  if (!session.ok()) throw new Error(`Synthetic application session creation failed with ${session.status()}.`);
  await page.goto(ROLE_DASHBOARD_PATHS[role]);
}

async function openMessages(page: Page, keyboard = false) {
  await page.bringToFront();
  const link = page.getByRole("link", { name: /^Messages/ });
  if (keyboard) await link.press("Enter");
  else await link.click();
  await expect(page).toHaveURL(messagesPath);
  await expect(page.getByRole("heading", { name: "Messages", exact: true })).toBeVisible();
}

async function expectFixedMessages(page: Page) {
  const messages = page.getByRole("link", { name: /^Messages/ });
  await expect(messages).toBeInViewport({ ratio: 1 });
  await expect(messages).toHaveCSS("position", "fixed");
  await expect(messages).not.toHaveCSS("box-shadow", "none");
  const initial = (await messages.boundingBox())!;

  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeGreaterThan(92);
  await page.evaluate(() => window.scrollTo({ top: Math.min(260, document.documentElement.scrollHeight - innerHeight - 2), behavior: "instant" }));
  const backToTop = page.getByRole("link", { name: "Back to top" });
  await expect(page.locator('[data-scroll-control="bottom"]')).toHaveAttribute("data-placement", "floating");
  await expect(backToTop).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await backToTop.boundingBox())?.x).toBeCloseTo(initial.x);
  await expect.poll(async () => (await backToTop.boundingBox())!.y - (initial.y + initial.height)).toBeGreaterThan(6);
  expect(await messages.boundingBox()).toEqual(initial);

  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect(page.locator('[data-scroll-control="bottom"]')).toHaveAttribute("data-placement", "docked");
  expect(await messages.boundingBox()).toEqual(initial);
}

async function officialName(page: Page) {
  const response = await page.request.get("/api/account");
  expect(response.status()).toBe(200);
  const account = await response.json() as { identity: { officialName: string } };
  return account.identity.officialName;
}

async function newSession(browser: Browser, baseURL: string | undefined, role: ExternalTestRole) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await signIn(page, role);
  return { context, page };
}

async function csrfHeaders(context: BrowserContext, origin: string) {
  const token = (await context.cookies()).find((cookie) => cookie.name === CSRF_COOKIE_NAME)?.value;
  if (!token) throw new Error("Synthetic browser session is missing a CSRF token.");
  return { origin, [CSRF_HEADER_NAME]: token };
}

test.describe("private messaging", { tag: "@external" }, () => {
  test("redirects anonymous dashboard requests and denies anonymous API requests", async ({ page }) => {
    await page.goto(messagesPath);
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fmessages$/);
    const response = await page.request.get("/api/messages");
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
  });

  for (const role of EXTERNAL_TEST_ROLES) {
    test(`${role} can open Messages from the dashboard`, async ({ page }) => {
      test.skip(!accounts, "Configure the repository's isolated synthetic browser accounts.");
      if (role === "ADMINISTRATOR") await page.setViewportSize({ width: 1440, height: 640 });
      if (role === "STUDENT") await page.setViewportSize({ width: 390, height: 700 });
      await signIn(page, role);

      if (role === "STUDENT") {
        await page.getByRole("button", { name: "Open dashboard navigation" }).click();
        const sidebar = page.locator('[data-sidebar="sidebar"][data-mobile="true"]');
        await expect(sidebar).toBeVisible();
        await expect(sidebar.getByRole("link", { name: /^Messages/ })).toHaveCount(0);
        await sidebar.getByRole("button", { name: "Close dashboard navigation" }).click();
        await expect(sidebar).toBeHidden();
      }
      if (role === "ADMINISTRATOR" || role === "STUDENT") await expectFixedMessages(page);

      await expect(page.locator('[data-sidebar] a[href="/dashboard/messages"]')).toHaveCount(0);
      await openMessages(page, role === "ADMINISTRATOR");
      await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible();
      await expect(page.getByRole("searchbox", { name: "Find a recipient" })).toBeVisible();
    });
  }

  test("creates a committee, delivers an announcement and revokes a removed member's open thread", async ({ browser, baseURL }, testInfo) => {
    test.skip(!accounts || !emulatorOrigin, "Run this group journey with the isolated local emulator accounts.");
    test.setTimeout(120_000);
    const admin = await newSession(browser, baseURL, "ADMINISTRATOR");
    const examiner = await newSession(browser, baseURL, "EXAMINER");
    const groupName = `Review committee ${randomUUID().slice(0, 8)}`;
    const message = `Synthetic group announcement ${randomUUID().slice(0, 8)}`;
    try {
      const examinerName = await officialName(examiner.page);
      await openMessages(admin.page);
      await admin.page.getByRole("button", { name: "New group" }).click();
      const create = admin.page.getByRole("dialog", { name: "New group" });
      await create.getByRole("textbox", { name: "Group name" }).fill(groupName);
      await create.getByRole("searchbox", { name: "Find eligible members" }).fill(examinerName);
      await create.getByRole("button", { name: "Search", exact: true }).click();
      await create.getByRole("button", { name: `Add ${examinerName}` }).click();
      await create.getByRole("button", { name: "Create group" }).click();
      await expect(admin.page.getByRole("heading", { name: groupName })).toBeVisible();
      await openMessages(examiner.page);
      await examiner.page.getByRole("list", { name: "Conversations" }).getByRole("button").filter({ hasText: groupName }).click();
      await expect(examiner.page.getByRole("heading", { name: groupName })).toBeVisible();
      await admin.page.bringToFront();
      await admin.page.getByRole("textbox", { name: "Message", exact: true }).fill(message);
      await admin.page.getByRole("checkbox", { name: "Send as announcement" }).check();
      await admin.page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(admin.page.getByRole("region", { name: "Message history" }).getByText(message)).toBeVisible();
      await examiner.page.bringToFront();
      await expect(examiner.page.getByRole("region", { name: "Message history" }).getByText(message)).toBeVisible({ timeout: 15_000 });
      await examiner.page.screenshot({ path: testInfo.outputPath("committee-desktop.png"), animations: "disabled" });
      const theme = examiner.page.getByRole("button", { name: "Dark mode" });
      if (await theme.getAttribute("aria-pressed") !== "true") await theme.press("Space");
      await expect(examiner.page.locator("html")).toHaveClass(/\bdark\b/);
      await examiner.page.screenshot({ path: testInfo.outputPath("committee-dark.png"), animations: "disabled" });
      await theme.press("Space");
      for (const width of [1600, 1280, 1024, 853, 731, 640]) {
        await examiner.page.setViewportSize({ width, height: 800 });
        await expect(examiner.page.getByRole("heading", { name: groupName })).toBeVisible();
        expect(await examiner.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await examiner.page.setViewportSize({ width: 320, height: 740 });
      await expect(examiner.page.getByRole("button", { name: "Back to inbox" })).toBeVisible();
      expect(await examiner.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await examiner.page.screenshot({ path: testInfo.outputPath("committee-compact.png"), animations: "disabled", fullPage: true });
      await admin.page.bringToFront();
      await admin.page.getByRole("button", { name: "Group info" }).click();
      const details = admin.page.getByRole("dialog", { name: groupName });
      await details.getByRole("button", { name: "Remove member", exact: true }).click();
      await details.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect(details.getByText(examinerName, { exact: true })).toHaveCount(0);
      await examiner.page.bringToFront();
      await expect(examiner.page.getByText("This conversation is unavailable.", { exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(examiner.page.getByText(message, { exact: true })).toHaveCount(0);
    } finally {
      await Promise.all([admin.context.close(), examiner.context.close()]);
    }
  });

  test("supports two-way delivery and retry, unread recovery, narrow keyboard access, and participant privacy", async ({ browser, baseURL }) => {
    test.skip(!accounts, "Configure the repository's isolated synthetic browser accounts.");
    test.setTimeout(120_000);
    const student = await newSession(browser, baseURL, "STUDENT");
    const supervisor = await newSession(browser, baseURL, "SUPERVISOR");
    const hod = await newSession(browser, baseURL, "HOD");

    try {
      const [studentName, supervisorName] = await Promise.all([officialName(student.page), officialName(supervisor.page)]);
      const studentText = `<b>Messaging ${randomUUID()}</b>`;
      const supervisorText = `Reply ${randomUUID()}`;
      await student.page.setViewportSize({ width: 390, height: 844 });
      await student.page.emulateMedia({ colorScheme: "light" });
      await openMessages(student.page);
      await student.page.getByRole("searchbox", { name: "Find a recipient" }).fill(supervisorName);
      await student.page.getByRole("searchbox", { name: "Find a recipient" }).press("Enter");
      const result = student.page.getByRole("list", { name: "Recipient results" }).getByRole("button", { name: `${supervisorName} Supervisor` });
      const started = student.page.waitForResponse((response) => response.url().endsWith("/api/messages") && response.request().method() === "POST");
      await result.press("Enter");
      const { id } = await (await started).json() as { id: string };
      const path = `/api/messages/${id}`;
      const prior = await supervisor.page.request.get(path);
      expect(prior.status()).toBe(200);
      const { messages } = await prior.json() as { messages: { sequence: number }[] };
      const last = messages.at(-1);
      if (last) {
        const headers = await csrfHeaders(supervisor.context, new URL(supervisor.page.url()).origin);
        expect((await supervisor.page.request.patch(path, { headers, data: { sequence: last.sequence } })).status()).toBe(204);
      }
      await expect(student.page.getByRole("heading", { name: supervisorName, exact: true })).toBeFocused();
      await student.page.getByRole("button", { name: "Back to inbox" }).press("Enter");
      await expect(result).toBeFocused();
      await result.press("Enter");

      let dropped = false;
      await student.page.route(`**${path}`, async (route) => {
        if (route.request().method() === "POST" && !dropped) {
          dropped = true;
          const response = await route.fetch();
          expect(response.status()).toBe(200);
          await route.abort();
        } else await route.continue();
      });
      const composer = student.page.getByRole("textbox", { name: "Message", exact: true });
      await composer.fill(studentText);
      await student.page.getByRole("button", { name: "Send", exact: true }).press("Enter");
      await expect(composer).toHaveValue(studentText);
      await student.page.getByRole("button", { name: "Retry send" }).press("Enter");
      await expect(student.page.getByRole("status").filter({ hasText: /^Sent$/ })).toBeVisible();
      const studentHistory = student.page.getByRole("region", { name: "Message history" });
      await expect(studentHistory.getByText(studentText, { exact: true })).toHaveCount(1);
      await expect(studentHistory.locator("b")).toHaveCount(0);

      await supervisor.page.bringToFront();
      await expect(supervisor.page.getByRole("link", { name: /Messages.*Unread messages/ })).toBeAttached({ timeout: 40_000 });
      await openMessages(supervisor.page);
      const supervisorInbox = supervisor.page.getByRole("list", { name: "Conversations" });
      const unreadRow = supervisorInbox.getByRole("button", { name: new RegExp("1 unread") });
      await expect(unreadRow).toContainText(studentName);
      await unreadRow.click();
      const supervisorHistory = supervisor.page.getByRole("region", { name: "Message history" });
      await expect(supervisorHistory.getByText(studentText, { exact: true })).toBeVisible();
      await expect(unreadRow).toHaveCount(0, { timeout: 15_000 });

      await student.context.setOffline(true);
      await supervisor.page.getByRole("textbox", { name: "Message", exact: true }).fill(supervisorText);
      await supervisor.page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(supervisorHistory.getByText(supervisorText, { exact: true })).toBeVisible();
      await student.context.setOffline(false);
      await student.page.bringToFront();
      await expect(studentHistory.getByText(supervisorText, { exact: true })).toBeVisible({ timeout: 20_000 });
      await student.page.reload();
      await student.page.getByRole("list", { name: "Conversations" }).getByRole("button").filter({ hasText: supervisorName }).click();
      await expect(studentHistory.getByText(supervisorText, { exact: true })).toBeVisible();

      const theme = student.page.getByRole("navigation", { name: "Dashboard header" }).getByRole("button", { name: "Dark mode" });
      const html = student.page.locator("html");
      if (await theme.getAttribute("aria-pressed") === "true") await theme.press("Space");
      await expect(html).not.toHaveClass(/\bdark\b/);
      await expect(theme).toHaveAttribute("aria-pressed", "false");
      const chatIcon = student.page.getByRole("link", { name: /^Messages/ }).locator("svg");
      const lightIconColor = await chatIcon.evaluate((icon) => getComputedStyle(icon).color);
      await theme.press("Space");
      await expect(html).toHaveClass(/\bdark\b/);
      await expect(chatIcon).not.toHaveCSS("color", lightIconColor);
      const accessibility = await new AxeBuilder({ page: student.page }).include("#dashboard-content").analyze();
      expect(accessibility.violations.filter(({ impact }) => impact === "critical" || impact === "serious")).toEqual([]);
      expect(await student.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      const headers = await csrfHeaders(hod.context, new URL(hod.page.url()).origin);
      expect((await hod.page.request.get(path)).status()).toBe(404);
      expect((await hod.page.request.post(path, { headers, data: { clientSendId: randomUUID(), body: "Synthetic nonparticipant request" } })).status()).toBe(404);
      expect((await hod.page.request.patch(path, { headers, data: { sequence: 1 } })).status()).toBe(404);

      await composer.fill("Unsaved synthetic draft");
      await student.context.clearCookies();
      await student.context.addCookies(await hod.context.cookies());
      const signInTab = await student.context.newPage();
      await signInTab.goto("/login");
      await signInTab.evaluate((key) => localStorage.setItem(key, crypto.randomUUID()), ACCOUNT_SESSION_STORAGE);
      await expect(student.page.getByRole("heading", { name: "Inbox" })).toBeVisible();
      await expect(student.page.getByText(supervisorText, { exact: true })).toHaveCount(0);
      await expect(composer).toHaveCount(0);
    } finally {
      await Promise.all([student.context.close(), supervisor.context.close(), hod.context.close()]);
    }
  });
});

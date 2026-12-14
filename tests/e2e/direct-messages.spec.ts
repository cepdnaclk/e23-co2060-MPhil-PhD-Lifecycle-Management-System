import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";

import { ACCOUNT_SESSION_STORAGE } from "../../src/lib/account/client";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "../../src/lib/security/request-shared";
import {
  EXTERNAL_TEST_ROLES, loadExternalTestAccounts, ROLE_DASHBOARD_PATHS, signInAs, type ExternalTestRole,
} from "./support/external-test-accounts";

const accounts = loadExternalTestAccounts();
const emulatorOrigin = process.env.PGLMS_MESSAGING_AUTH_EMULATOR_ORIGIN;
const mediaFixtures = process.env.PGLMS_E2E_MESSAGING_MEDIA === "true";
const messagesPath = "/dashboard/messages";

test.use({ screenshot: "off", trace: "off", video: "off" });
if (mediaFixtures) test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream"] } });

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
  await expect(link).toHaveCount(0);
}

async function expectFixedMessages(page: Page) {
  const messages = page.getByRole("link", { name: /^Messages/ });
  await expect(messages).toBeInViewport({ ratio: 1 });
  await expect(messages).toHaveCSS("position", "fixed");
  await expect(messages).not.toHaveCSS("box-shadow", "none");
  const initial = (await messages.boundingBox())!;

  const theme = page.getByRole("navigation", { name: "Dashboard header" }).getByRole("button", { name: "Dark mode" });
  const chatIcon = messages.locator("svg");
  const initialColor = await chatIcon.evaluate((icon) => getComputedStyle(icon).color);
  await theme.press("Space");
  await expect(chatIcon).not.toHaveCSS("color", initialColor);
  await theme.press("Space");
  await expect(chatIcon).toHaveCSS("color", initialColor);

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
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fmessages$/, { timeout: 20_000 });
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
      if (role === "ADMINISTRATOR") await expectFixedMessages(page);
      if (role === "STUDENT") {
        const header = page.getByRole("navigation", { name: "Dashboard header" });
        const messages = header.getByRole("link", { name: /^Messages/ });
        await expect(messages).toBeInViewport({ ratio: 1 });
        await expect(messages).toHaveCSS("position", "relative");
        const help = (await header.getByRole("link", { name: "Help", exact: true }).boundingBox())!;
        const box = (await messages.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(help.x + help.width);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }

      await expect(page.locator('[data-sidebar] a[href="/dashboard/messages"]')).toHaveCount(0);
      await openMessages(page, role === "ADMINISTRATOR");
      await expect(page.getByRole("heading", { name: "Chats" })).toBeVisible();
      await expect(page.getByRole("searchbox", { name: "Search conversations" })).toBeVisible();
      await page.getByRole("button", { name: "New chat" }).click();
      await expect(page.getByRole("searchbox", { name: "Find a recipient" })).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("link", { name: /^Messages/ })).toBeVisible();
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
      await admin.page.getByRole("button", { name: "New chat" }).click();
      await admin.page.getByRole("button", { name: "New group" }).click();
      const create = admin.page.getByRole("dialog", { name: "New group" });
      await expect(create.getByRole("list", { name: "Eligible members" })).toBeVisible();
      await expect(create.getByRole("button", { name: "Next (0)" })).toBeDisabled();
      await create.getByRole("searchbox", { name: "Find eligible members" }).fill(examinerName.slice(-8));
      await create.getByRole("button", { name: `${examinerName} Examiner`, exact: true }).click();
      await create.getByRole("button", { name: "Next (1)" }).click();
      await create.getByRole("textbox", { name: "Group name" }).fill(groupName);
      await create.getByRole("button", { name: "Create group" }).click();
      await expect(admin.page.getByRole("heading", { name: groupName })).toBeVisible();
      await openMessages(examiner.page);
      await examiner.page.getByRole("button", { name: "Groups", exact: true }).click();
      await examiner.page.getByRole("list", { name: "Conversations" }).getByRole("button").filter({ hasText: groupName }).click();
      await expect(examiner.page.getByRole("heading", { name: groupName })).toBeVisible();
      await admin.page.bringToFront();
      await admin.page.getByRole("textbox", { name: "Message", exact: true }).fill(message);
      await admin.page.getByRole("checkbox", { name: "Send as announcement" }).check();
      await admin.page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(admin.page.getByRole("region", { name: "Message history" }).getByText(message)).toBeVisible();
      await examiner.page.bringToFront();
      await expect(examiner.page.getByRole("region", { name: "Message history" }).getByText(message)).toBeVisible({ timeout: 15_000 });
      const composer = examiner.page.getByRole("textbox", { name: "Message", exact: true });
      await expect(composer).toBeInViewport({ ratio: 1 });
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
      await expect(composer).toBeInViewport({ ratio: 1 });
      const composerBox = (await composer.boundingBox())!;
      const helpBox = (await examiner.page.locator("[data-help-controls]").boundingBox())!;
      expect(helpBox.y + helpBox.height).toBeLessThan(composerBox.y);
      expect(composerBox.y + composerBox.height).toBeLessThanOrEqual(740);
      expect(await examiner.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await examiner.page.screenshot({ path: testInfo.outputPath("committee-compact.png"), animations: "disabled", fullPage: true });
      await admin.page.bringToFront();
      await admin.page.getByRole("button", { name: "Group info" }).click();
      const details = admin.page.getByRole("dialog", { name: groupName });
      await details.getByRole("button", { name: "Remove member", exact: true }).click();
      await details.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect(details.getByRole("list", { name: "Group members" }).getByText(examinerName, { exact: true })).toHaveCount(0);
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
      const addChat = student.page.getByRole("button", { name: "New chat" });
      await addChat.press("Enter");
      await student.page.getByRole("searchbox", { name: "Find a recipient" }).fill(supervisorName);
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
      await expect(addChat).toBeFocused();
      await addChat.press("Enter");
      await student.page.getByRole("searchbox", { name: "Find a recipient" }).fill(supervisorName);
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
      await composer.press("Enter");
      await expect(composer).toHaveValue(studentText);
      await student.page.getByRole("button", { name: "Retry send" }).press("Enter");
      await expect(student.page.getByRole("status").filter({ hasText: /^Sent$/ })).toBeVisible();
      const studentHistory = student.page.getByRole("region", { name: "Message history" });
      await expect(studentHistory.getByText(studentText, { exact: true })).toHaveCount(1);
      await expect(studentHistory.locator("b")).toHaveCount(0);

      await supervisor.page.bringToFront();
      await expect(supervisor.page.getByRole("link", { name: /Messages.*Unread messages/ })).toBeAttached({ timeout: 40_000 });
      await openMessages(supervisor.page);
      await supervisor.page.getByRole("button", { name: "Unread", exact: true }).click();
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
      const reply = studentHistory.locator("[data-message-sequence]").filter({ hasText: supervisorText });
      await reply.getByRole("button", { name: "Message actions" }).click();
      await student.page.getByRole("button", { name: "React 👍" }).click();
      await expect(reply.getByRole("list", { name: "Reactions" })).toContainText("👍 1");

      const tallMessage = [randomUUID(), ...Array.from({ length: 42 }, (_, index) => `Synthetic history line ${index + 1}`)].join("\n");
      await composer.fill(tallMessage);
      await composer.press("Enter");
      await expect(studentHistory.getByText(tallMessage, { exact: true })).toBeVisible();
      await expect(composer).toHaveValue("");
      await expect.poll(() => studentHistory.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(30);
      const distanceFromLatest = await reply.evaluate((row) => {
        const history = row.closest<HTMLElement>('[aria-label="Message history"]')!;
        history.scrollTop += row.getBoundingClientRect().top - history.getBoundingClientRect().top;
        return history.scrollHeight - history.clientHeight - history.scrollTop;
      });
      expect(distanceFromLatest).toBeGreaterThan(30);
      await expect(student.page.getByRole("button", { name: "Jump to latest" })).toBeVisible();
      await student.page.getByRole("button", { name: "Back to inbox" }).click();
      const conversationRow = student.page.getByRole("list", { name: "Conversations" }).getByRole("button").filter({ hasText: supervisorName });
      await conversationRow.click();
      await expect(reply).toBeInViewport();
      await student.page.reload();
      await conversationRow.click();
      await expect(studentHistory.getByText(supervisorText, { exact: true })).toBeVisible();

      const theme = student.page.getByRole("navigation", { name: "Dashboard header" }).getByRole("button", { name: "Dark mode" });
      const html = student.page.locator("html");
      if (await theme.getAttribute("aria-pressed") === "true") await theme.press("Space");
      await expect(html).not.toHaveClass(/\bdark\b/);
      await expect(theme).toHaveAttribute("aria-pressed", "false");
      await theme.press("Space");
      await expect(html).toHaveClass(/\bdark\b/);
      await expect(student.page.getByRole("link", { name: /^Messages/ })).toHaveCount(0);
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
      await expect(student.page.getByRole("heading", { name: "Chats" })).toBeVisible();
      await expect(student.page.getByText(supervisorText, { exact: true })).toHaveCount(0);
      await expect(composer).toHaveCount(0);
    } finally {
      await Promise.all([student.context.close(), supervisor.context.close(), hod.context.close()]);
    }
  });

  test.describe("private media with isolated storage and scanner", () => {
    test.skip(!accounts || !emulatorOrigin || !mediaFixtures, "Configure the local messaging media fixtures.");

    test("previews verified photos and recovers interrupted and failed voice notes", async ({ browser, baseURL }) => {
      test.setTimeout(120_000);
      const sender = await newSession(browser, baseURL, "EXAMINER");
      const recipient = await newSession(browser, baseURL, "STUDENT");
      const outsider = await newSession(browser, baseURL, "HOD");
      const token = randomUUID();
      const photoName = `fixture-${token}.png`;
      const voiceText = `Voice fixture ${token}`;
      try {
        const [senderName, recipientName] = await Promise.all([officialName(sender.page), officialName(recipient.page)]);
        const origin = new URL(sender.page.url()).origin;
        await sender.context.grantPermissions(["microphone"], { origin });
        await expect(sender.page.evaluate(async () => {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((track) => track.stop());
            return "allowed";
          } catch (caught) { return (caught as DOMException).name; }
        })).resolves.toBe("NotAllowedError");

        await openMessages(sender.page);
        await sender.page.getByRole("button", { name: "New chat" }).click();
        await sender.page.getByRole("searchbox", { name: "Find a recipient" }).fill(recipientName);
        const started = sender.page.waitForResponse((response) => response.url().endsWith("/api/messages") && response.request().method() === "POST");
        await sender.page.getByRole("list", { name: "Recipient results" }).getByRole("button", { name: `${recipientName} Student` }).click();
        const { id } = await (await started).json() as { id: string };
        const attachmentPath = `/api/messages/${id}/attachments`;
        const attachmentInput = sender.page.locator('input[aria-label="Upload files"]');
        const imageBytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#7a2436" } }).png().toBuffer();
        await attachmentInput.setInputFiles({ name: `scanner-rejected-${token}.png`, mimeType: "image/png", buffer: imageBytes });
        await expect(sender.page.getByRole("alert").filter({ hasText: "The file failed the malware safety check." })).toBeVisible();
        await expect(sender.page.getByRole("list", { name: "Files ready to send" })).toHaveCount(0);
        await attachmentInput.setInputFiles({ name: photoName, mimeType: "image/png", buffer: imageBytes });
        await expect(sender.page.getByRole("list", { name: "Files ready to send" })).toContainText(photoName);
        await sender.page.getByRole("button", { name: "Send", exact: true }).click();
        await expect(sender.page.getByRole("button", { name: `Open ${photoName}` })).toBeVisible();

        await openMessages(recipient.page);
        await recipient.page.getByRole("list", { name: "Conversations" }).getByRole("button").filter({ hasText: senderName }).click();
        const openPhoto = recipient.page.getByRole("button", { name: `Open ${photoName}` });
        await openPhoto.press("Enter");
        const preview = recipient.page.getByRole("dialog", { name: photoName });
        const image = preview.getByRole("img", { name: photoName });
        await expect(image).toBeVisible();
        await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(8);
        const photoPath = (await image.getAttribute("src"))!;
        expect((await outsider.page.request.get(photoPath)).status()).toBe(404);
        const downloading = recipient.page.waitForEvent("download");
        await preview.getByRole("link", { name: `Download ${photoName}` }).click();
        const download = await downloading;
        expect(download.suggestedFilename()).toBe(photoName);
        expect(await readFile(await download.path())).toEqual(imageBytes);
        await recipient.page.keyboard.press("Escape");
        await expect(openPhoto).toBeFocused();

        await sender.page.bringToFront();
        await sender.page.evaluate(() => {
          const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          let denyOnce = true;
          navigator.mediaDevices.getUserMedia = async (constraints) => {
            if (denyOnce) {
              denyOnce = false;
              throw new DOMException("Synthetic permission denial", "NotAllowedError");
            }
            const stream = await capture(constraints);
            window.addEventListener("fixture-device-removed", () => stream.getTracks().forEach((track) => track.stop()), { once: true });
            return stream;
          };
        });
        await sender.page.getByRole("button", { name: "Voice note", exact: true }).click();
        const recording = sender.page.getByRole("dialog", { name: "Voice note" });
        const record = recording.getByRole("button", { name: "Record voice note" });
        const voicePreview = recording.getByLabel("Voice note preview", { exact: true });
        await record.click();
        await expect(recording.getByRole("alert")).toContainText("Microphone access is unavailable");
        await record.click();
        await expect(recording.getByLabel("Elapsed time")).toHaveText("0:01");
        await sender.page.evaluate(() => window.dispatchEvent(new Event("fixture-device-removed")));
        await expect(recording.getByRole("alert")).toContainText("Microphone recording was interrupted");
        await expect(voicePreview).toHaveCount(0);
        await record.click();
        await recording.getByRole("button", { name: "Cancel recording" }).click();
        await expect(record).toBeEnabled();
        await expect(voicePreview).toHaveCount(0);
        await record.click();
        await expect(recording.getByLabel("Elapsed time")).toHaveText("0:01");
        await recording.getByRole("button", { name: "Stop recording" }).click();
        await expect(voicePreview).toBeVisible();
        await expect.poll(() => voicePreview.evaluate((element) => (element as HTMLAudioElement).readyState)).toBeGreaterThan(1);

        await sender.page.route(`**${attachmentPath}`, (route) => route.abort("failed"), { times: 1 });
        await recording.getByRole("button", { name: "Attach voice note" }).click();
        await expect(recording).toBeHidden();
        const composer = sender.page.getByRole("textbox", { name: "Message", exact: true });
        await expect(composer).toBeFocused();
        await expect(sender.page.getByRole("alert").filter({ hasText: "Could not upload the file." })).toBeVisible();
        await sender.page.getByRole("button", { name: "Retry upload" }).click();
        const voiceQueue = sender.page.getByRole("list", { name: "Files ready to send" });
        await expect(voiceQueue.getByRole("listitem")).toHaveCount(1);
        await expect(voiceQueue).toContainText("Voice note");
        await composer.fill(voiceText);
        await composer.press("Enter");

        await recipient.page.bringToFront();
        const audio = recipient.page.getByRole("region", { name: "Message history" }).locator("[data-message-sequence]")
          .filter({ hasText: voiceText }).locator("audio");
        await expect(audio).toBeVisible({ timeout: 20_000 });
        const audioPath = (await audio.getAttribute("src"))!;
        const range = await recipient.page.request.get(audioPath, { headers: { Range: "bytes=0-31" } });
        expect(range.status()).toBe(206);
        expect(range.headers()["content-range"]).toMatch(/^bytes 0-31\/[0-9]+$/);
        expect(range.headers()["cache-control"]).toBe("private, no-store");
        expect((await range.body()).byteLength).toBe(32);
        expect((await outsider.page.request.get(audioPath)).status()).toBe(404);
        await audio.evaluate(async (element) => {
          const player = element as HTMLAudioElement;
          player.muted = true;
          await player.play();
        });
        await expect.poll(() => audio.evaluate((element) => (element as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
        await audio.evaluate((element) => {
          const player = element as HTMLAudioElement;
          player.pause();
          player.currentTime = 0.25;
        });
        await expect(audio).toHaveJSProperty("paused", true);
        await expect.poll(() => audio.evaluate((element) => (element as HTMLAudioElement).currentTime)).toBeCloseTo(0.25, 1);
      } finally {
        await Promise.all([sender.context.close(), recipient.context.close(), outsider.context.close()]);
      }
    });
  });
});

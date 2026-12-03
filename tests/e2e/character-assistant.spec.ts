import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNT_SESSION_STORAGE } from "../../src/lib/account/client";
import { helpQuestions } from "../support/help-questions";
import { loadExternalTestAccounts, signInAs } from "./support/external-test-accounts";

const accounts = loadExternalTestAccounts();
test.use({ screenshot: "off", trace: "off", video: "off" });
const scene = (page: Page) => page.getByRole("dialog", { name: "Workspace guide" });
const launcher = (page: Page) => page.getByRole("button", { name: "AI Assistant", exact: true });
const section = {
  citation: { title: "Submit a progress milestone", href: "/dashboard/help/student-progress" },
  steps: [
    "Open the Progress Reports workspace from your dashboard. Choose the available milestone to see the required report details.",
    "Review the information in the form before submitting your report. Check the supporting documents and the milestone you selected.",
    "Submit the completed report to the assigned supervisor. You can return to the progress workspace to follow the review workflow.",
    "If revisions are requested, review the comments and update the submission. Use the same milestone to continue the process.",
  ],
};
const reply = { kind: "answer", sections: [section] };

async function openGuide(page: Page) {
  await expect(page.getByRole("button", { name: /^Open profile panel for / })).toBeVisible();
  await expect(launcher(page)).toBeEnabled();
  await launcher(page).click();
  await expect(scene(page)).toBeVisible();
  await expect(scene(page).getByRole("textbox", { name: "Your question" })).toBeFocused();
}

async function send(page: Page, question = "How do I submit a progress milestone report?") {
  await scene(page).getByRole("textbox", { name: "Your question" }).fill(question);
  await scene(page).getByRole("button", { name: "Send question" }).click();
}

test.describe("character workspace guide", { tag: "@external" }, () => {
  test.skip(!accounts, "Configure isolated synthetic browser accounts.");
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    page.on("pageerror", (error) => { console.error("Assistant browser error:", error.message); });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => localStorage.removeItem("pgsms-guide-reading-speed"));
  });

  test.afterEach(async ({ page }, info) => {
    if (info.status !== info.expectedStatus) {
      await mkdir("output/assistant-review", { recursive: true });
      await page.screenshot({ path: `output/assistant-review/failure-${info.line}.png` });
      console.log("Assistant failure state", await page.evaluate(() => ({
        path: location.pathname,
        visible: document.visibilityState,
        expanded: document.querySelector('[aria-label="AI Assistant"]')?.getAttribute("aria-expanded"),
        dialogue: document.querySelector('[data-assistant-scene]')?.textContent?.slice(-1500),
      })));
    }
  });

  for (const item of helpQuestions.filter((entry) => entry.role)) {
    test(`${item.role} opens the shared scene and receives its authorized guide`, async ({ page }) => {
      await signInAs(page, accounts!, item.role!);
      const before = page.url();
      await openGuide(page);
      await expect(page.locator("[data-help-controls]")).toHaveCount(1);
      await expect(scene(page)).toHaveAttribute("data-motion", "off");
      const responsePromise = page.waitForResponse((response) => response.url().endsWith("/api/help/assistant"));
      await send(page, item.question);
      const response = await responsePromise;
      expect(response.headers()["content-type"]).toContain("application/x-ndjson");
      expect(response.headers()["cache-control"]).toBe("private, no-store");
      await scene(page).getByRole("button", { name: "Read complete response" }).click();
      await expect(scene(page).getByRole("article").locator(`a[href="/dashboard/help/${item.article}"]`)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(scene(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(scene(page)).toBeHidden();
      await expect(launcher(page)).toBeFocused();
      expect(page.url()).toBe(before);
    });
  }

  test("preserves the page, scroll, draft and completed response while pagination uses one request", async ({ page }) => {
    let requests = 0;
    await page.route("**/api/help/assistant", async (route) => {
      requests++;
      await route.fulfill({ contentType: "application/x-ndjson", body: JSON.stringify({ type: "section", section }) + "\n" + JSON.stringify({ type: "done" }) + "\n" });
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await signInAs(page, accounts!, "STUDENT");
    await page.evaluate(() => window.scrollTo({ top: 180, behavior: "instant" }));
    const scroll = await page.evaluate(() => window.scrollY);
    await openGuide(page);
    const input = scene(page).getByRole("textbox", { name: "Your question" });
    await input.fill("A draft question");
    await page.keyboard.press("Escape");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll);
    await openGuide(page);
    await expect(input).toHaveValue("A draft question");
    await send(page);
    const bubble = scene(page).locator("[data-segment-count]");
    await expect.poll(async () => Number(await bubble.getAttribute("data-segment-count"))).toBeGreaterThan(1);
    await expect(scene(page).locator("[data-assistant-dialogue]")).toHaveAttribute("data-measured", "true");
    const original = await scene(page).locator("[data-dialogue-copy]").innerText();
    await scene(page).getByRole("button", { name: "Continue to next dialogue part" }).click();
    await expect(bubble).toHaveAttribute("data-segment-index", "1");
    await scene(page).getByRole("button", { name: "Previous dialogue part" }).click();
    await expect.poll(() => scene(page).locator("[data-dialogue-copy]").innerText()).toBe(original);
    await scene(page).getByRole("button", { name: "Read complete response" }).click();
    for (const step of section.steps) await expect(scene(page).getByRole("article")).toContainText(step);
    await page.keyboard.press("Escape");
    await scene(page).getByRole("button", { name: "Edit last question" }).click();
    await expect(input).toHaveValue("How do I submit a progress milestone report?");
    await input.press("Shift+Enter");
    await expect(input).toHaveValue(/\n$/);
    expect(requests).toBe(1);
    await page.keyboard.press("Escape");
    await openGuide(page);
    await expect(scene(page).getByRole("button", { name: "Read complete response" })).toBeVisible();
    await scene(page).getByRole("button", { name: "Start a new conversation" }).click();
    await expect(input).toHaveValue("");
    await expect(scene(page).getByRole("button", { name: "Read complete response" })).toHaveCount(0);
  });

  test("cancels generation, rejects late content, retries failures and clears on account changes", async ({ page }) => {
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => { release = resolve; });
    let requests = 0;
    await page.route("**/api/help/assistant", async (route) => {
      requests++;
      if (requests === 1) { await delayed; await route.fulfill({ json: reply }).catch(() => undefined); }
      else if (requests === 2) await route.fulfill({ status: 500, json: { error: "Unavailable" } });
      else if (requests === 4) await route.fulfill({ status: 401, json: { error: "Session expired" } });
      else await route.fulfill({ json: reply });
    });
    await signInAs(page, accounts!, "STUDENT");
    await openGuide(page);
    await send(page);
    await scene(page).getByRole("button", { name: "Stop response" }).click();
    release();
    await expect(scene(page)).toContainText("Stopped.");
    await expect(scene(page).getByRole("button", { name: "Read complete response" })).toHaveCount(0);
    await scene(page).getByRole("button", { name: "Retry last question" }).click();
    await expect(scene(page)).toContainText("I couldn’t complete that request.");
    await scene(page).getByRole("button", { name: "Retry last question" }).click();
    await expect(scene(page).getByRole("button", { name: "Read complete response" })).toBeVisible();
    await send(page, "What comes next?");
    await expect(scene(page).getByRole("textbox", { name: "Your question" })).toBeDisabled();
    await expect(scene(page).getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
    await Promise.all([
      page.waitForEvent("load"),
      page.evaluate((key) => window.dispatchEvent(new StorageEvent("storage", { key })), ACCOUNT_SESSION_STORAGE),
    ]);
    await expect(scene(page)).toBeHidden();
    await openGuide(page);
    await expect(scene(page).getByRole("textbox", { name: "Your question" })).toHaveValue("");
    await expect(scene(page).getByRole("button", { name: "Read complete response" })).toHaveCount(0);
  });

  test("reveals dialogue at the chosen pace and supports instant reading", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await signInAs(page, accounts!, "STUDENT");
    await page.evaluate(() => { document.documentElement.dataset.motion = "on"; });
    await openGuide(page);
    await expect(scene(page).locator("[data-revealing]")).toBeVisible();
    await scene(page).getByRole("button", { name: "Reveal this part immediately" }).click();
    await expect(scene(page).locator("[data-revealing]")).toHaveCount(0);
    await scene(page).getByRole("button", { name: "Dialogue preferences" }).click();
    await scene(page).getByLabel("Reading speed").selectOption("instant");
    await scene(page).getByRole("button", { name: "Back to dialogue" }).click();
    await expect(scene(page).locator("[data-revealing]")).toHaveCount(0);
    await expect(scene(page).locator("[data-dialogue-copy]")).toContainText("Hello!");
  });

  test("fits themes, narrow screens and every requested zoom-equivalent viewport", async ({ page }) => {
    await mkdir("output/assistant-review", { recursive: true });
    await signInAs(page, accounts!, "STUDENT");
    await openGuide(page);
    for (const dark of [false, true]) {
      await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
      for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 640 }, { width: 844, height: 390 }]) {
        await page.setViewportSize(size);
        const input = scene(page).getByRole("textbox", { name: "Your question" });
        await input.scrollIntoViewIfNeeded();
        await expect(input).toBeInViewport({ ratio: 1 });
        await expect(scene(page).getByRole("button", { name: "Send question" })).toBeInViewport({ ratio: 1 });
        expect(await scene(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
        const bubble = await scene(page).locator("[data-segment-count]").boundingBox();
        expect(bubble!.x).toBeGreaterThanOrEqual(0);
        expect(bubble!.x + bubble!.width).toBeLessThanOrEqual(size.width + 1);
        if (size.width === 1440 || size.width === 390) {
          await scene(page).evaluate((element) => { element.scrollTop = 0; });
          await expect(scene(page).locator("[data-dialogue-copy]")).toContainText("Hello!");
          await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          await page.screenshot({ path: `output/assistant-review/${dark ? "dark" : "light"}-${size.width}.png` });
        }
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      const result = await new AxeBuilder({ page }).include("[data-assistant-scene]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(result.violations.filter(({ impact }) => impact === "critical" || impact === "serious")).toEqual([]);
    }
    // CSS viewport equivalents exercise responsive layout at each zoom factor.
    // This is not a claim that the browser's toolbar zoom control was exercised.
    for (const zoom of [.67, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2]) {
      await page.setViewportSize({ width: Math.round(1280 / zoom), height: Math.round(800 / zoom) });
      const input = scene(page).getByRole("textbox", { name: "Your question" });
      await input.scrollIntoViewIfNeeded();
      await expect(input).toBeInViewport({ ratio: 1 });
      expect(await scene(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    }
  });

  test("voice input requires consent, handles denial and never submits a transcript automatically", async ({ page }) => {
    test.skip(process.env.NEXT_PUBLIC_PGSMS_HELP_VOICE_ENABLED !== "true", "Browser voice feature is disabled in this deployment.");
    await page.addInitScript(() => {
      let starts = 0;
      class TestSpeechRecognition {
        onstart?: () => void; onerror?: (event: { error: string }) => void;
        onresult?: (event: unknown) => void; onend?: () => void;
        start() {
          starts++;
          if (starts === 1) setTimeout(() => this.onerror?.({ error: "not-allowed" }), 20);
          else { this.onstart?.(); setTimeout(() => { this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "How do I submit a progress report?" } }] }); this.onend?.(); }, 40); }
        }
        stop() { this.onend?.(); }
        abort() { this.onend?.(); }
      }
      Object.assign(window, { SpeechRecognition: TestSpeechRecognition, webkitSpeechRecognition: TestSpeechRecognition });
    });
    await signInAs(page, accounts!, "STUDENT");
    await openGuide(page);
    const microphone = scene(page).getByRole("button", { name: "Use voice input" });
    await expect(microphone).toBeVisible();
    await microphone.click();
    await expect(scene(page)).toContainText("Your browser may send audio");
    await scene(page).getByRole("button", { name: "Start voice input", exact: true }).click();
    await expect(scene(page)).toContainText("Microphone permission was declined");
    await microphone.click();
    await expect(scene(page).getByRole("textbox", { name: "Your question" })).toHaveValue("How do I submit a progress report?");
    await expect(scene(page).getByRole("button", { name: "Read complete response" })).toHaveCount(0);
  });
});

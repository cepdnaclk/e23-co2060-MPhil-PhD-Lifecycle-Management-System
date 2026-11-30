import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

import type { AccountSnapshot, AccountTheme } from "../../src/lib/account/model";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "../../src/lib/security/request-shared";
import { loadExternalTestAccounts, signInAs, type ExternalTestRole } from "./support/external-test-accounts";

const accounts = loadExternalTestAccounts();
const orderedRoles: ExternalTestRole[] = ["ADMINISTRATOR", "STUDENT", "SUPERVISOR", "EXAMINER", "HOD"];

async function readAccount(page: Page): Promise<AccountSnapshot> {
  const response = await page.request.get("/api/account");
  expect(response.ok()).toBe(true);
  return response.json();
}

async function accountMutationHeaders(page: Page) {
  const origin = new URL(page.url()).origin;
  const csrf = (await page.context().cookies(origin)).find(({ name }) => name === CSRF_COOKIE_NAME);
  if (!csrf?.value) throw new Error("The signed-in test account is missing its CSRF cookie.");
  return { origin, [CSRF_HEADER_NAME]: csrf.value };
}

function themeButton(page: Page, theme: "Light" | "Dark") {
  return page.getByRole("group", { name: "Theme", exact: true }).getByRole("button", { name: theme, exact: true });
}

async function expectDarkMode(page: Page, dark: boolean) {
  const root = page.locator("html");
  if (dark) await expect(root).toHaveClass(/\bdark\b/);
  else await expect(root).not.toHaveClass(/\bdark\b/);
}

async function saveTheme(page: Page, theme: "Light" | "Dark") {
  await themeButton(page, theme).click();
  await expect(page.getByText("Preference saved.", { exact: true })).toBeVisible();
  await expect(themeButton(page, theme)).toHaveAttribute("aria-pressed", "true");
  await expectDarkMode(page, theme === "Dark");
}

async function restoreTheme(page: Page, theme: AccountTheme | null) {
  const response = await page.request.patch("/api/account/preferences", {
    headers: await accountMutationHeaders(page),
    data: { theme },
  });
  expect(response.ok()).toBe(true);
}

async function signOut(page: Page) {
  await page.getByRole("link", { name: "Sign out", exact: true }).first().click();
  await expect(page).toHaveURL(new URL("/", page.url()).href);
}

test.use({ screenshot: "off", trace: "off", video: "off" });

test.describe("authenticated account settings", { tag: "@external" }, () => {
  test.describe.configure({ mode: "serial", timeout: 90_000 });
  test.skip(!accounts, "Set PGLMS_E2E_CREDENTIALS_FILE to authorized synthetic accounts.");

  for (const role of orderedRoles) {
    test(role + " can reach and navigate the private account area", async ({ page }) => {
      await signInAs(page, accounts!, role);
      const profile = page.getByRole("button", { name: /Open profile panel for/ });
      await profile.press("Enter");
      await page.getByRole("link", { name: "My Account", exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard\/account$/);
      await expect(page.getByRole("heading", { level: 1, name: "My Account" })).toBeVisible();
      const nav = page.getByRole("navigation", { name: "Account settings" });
      for (const [label, route] of [
        ["Personal profile", "profile"], ["Institutional information", "institution"], ["Appearance", "appearance"],
        ["Application preferences", "preferences"], ["Notifications", "notifications"], ["Security and privacy", "security"],
      ]) {
        await nav.getByRole("link", { name: label, exact: true }).click();
        await expect(page).toHaveURL(new RegExp("/dashboard/account/" + route + "$"));
        await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
      }
      await page.goBack();
      await expect(nav.getByRole("link", { name: "Notifications" })).toHaveAttribute("aria-current", "page");
      const response = await page.request.get("/api/account");
      expect(response.ok()).toBe(true);
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(await response.json()).toMatchObject({ identity: { role } });
    });

    test(role + " can save a preferred name and keep Light after reload", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await signInAs(page, accounts!, role);
      const before = await readAccount(page);
      expect(before.settingsAvailable).toBe(true);
      const preferredName = "Account verification " + randomUUID().slice(0, 8);

      try {
        await page.goto("/dashboard/account/profile");
        await page.getByLabel("Preferred name", { exact: true }).fill(preferredName);
        await page.getByRole("button", { name: "Save changes", exact: true }).click();
        await expect(page.getByText("Preferred name saved.", { exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Open profile panel for " + preferredName, exact: true })).toBeVisible();
        await page.reload();
        await expect(page.getByLabel("Preferred name", { exact: true })).toHaveValue(preferredName);
        expect((await readAccount(page)).identity).toMatchObject({
          officialName: before.identity.officialName,
          preferredName,
        });

        await page.goto("/dashboard/account/appearance");
        await saveTheme(page, "Light");
        await page.reload();
        await expect(themeButton(page, "Light")).toHaveAttribute("aria-pressed", "true");
        await expectDarkMode(page, false);
        expect((await readAccount(page)).preferences.theme).toBe("LIGHT");
      } finally {
        const response = await page.request.patch("/api/account/profile", {
          headers: await accountMutationHeaders(page),
          data: { preferredName: before.identity.preferredName },
        });
        await restoreTheme(page, before.preferences.theme);
        expect(response.ok()).toBe(true);
      }
    });
  }

  test("theme synchronizes across tabs and fresh sign-ins, and stays separate when switching accounts", async ({ page, browser, baseURL }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await signInAs(page, accounts!, "ADMINISTRATOR");
    const original = await readAccount(page);
    const device = await browser.newContext({ baseURL, colorScheme: "dark" });
    try {
      const freshPage = await device.newPage();
      await signInAs(freshPage, accounts!, "STUDENT");
      const otherAccount = await readAccount(freshPage);
      const otherIsDark = otherAccount.preferences.theme !== "LIGHT";
      const theme = otherIsDark ? "Light" : "Dark";
      await signOut(freshPage);

      await page.goto("/dashboard/account/appearance");
      const secondTab = await page.context().newPage();
      await secondTab.emulateMedia({ colorScheme: "dark" });
      await secondTab.goto("/dashboard/account/appearance");
      await expect(themeButton(secondTab, theme)).toBeVisible();
      await saveTheme(page, theme);
      await expect(themeButton(secondTab, theme)).toHaveAttribute("aria-pressed", "true");
      await expectDarkMode(secondTab, theme === "Dark");

      await signInAs(freshPage, accounts!, "ADMINISTRATOR");
      await expectDarkMode(freshPage, theme === "Dark");
      expect((await readAccount(freshPage)).preferences.theme).toBe(theme.toUpperCase());
      await signOut(freshPage);
      await signInAs(freshPage, accounts!, "STUDENT");
      await expectDarkMode(freshPage, otherIsDark);
      expect((await readAccount(freshPage)).preferences.theme).toBe(otherAccount.preferences.theme);
    } finally {
      await device.close();
      await restoreTheme(page, original.preferences.theme);
    }
  });

  test("profile pictures can be cropped, replaced, removed, and remain private", async ({ page, browser, baseURL }) => {
    await signInAs(page, accounts!, "ADMINISTRATOR");
    const original = await readAccount(page);
    test.skip(!original.avatarEnabled, "A dedicated private avatar bucket is required.");
    test.skip(Boolean(original.identity.avatarUrl), "Use a synthetic account without an existing photo.");

    async function savePicture(background: string) {
      const buffer = await sharp({ create: { width: 420, height: 300, channels: 3, background } }).png().toBuffer();
      await page.getByLabel("Profile picture file").setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer });
      const dialog = page.getByRole("dialog", { name: "Crop profile picture" });
      await expect(dialog.getByRole("slider", { name: "Zoom" })).toBeEnabled();
      await dialog.getByRole("slider", { name: "Zoom" }).press("ArrowRight");
      await dialog.getByRole("button", { name: "Save picture", exact: true }).click();
      await expect(dialog).toBeHidden({ timeout: 25_000 });
      const { identity } = await readAccount(page);
      if (!identity.avatarUrl) throw new Error("The account has no saved picture.");
      const response = await page.request.get(identity.avatarUrl);
      expect(response.ok()).toBe(true);
      expect(response.headers()["content-type"]).toContain("image/webp");
      expect(response.headers()["cache-control"]).toContain("no-store");
      return { url: identity.avatarUrl, bytes: await response.body() };
    }

    try {
      await page.goto("/dashboard/account/profile");
      const first = await savePicture("#457b9d");
      await page.reload();
      await expect(page.getByRole("button", { name: "Replace picture" })).toBeVisible();
      const replacement = await savePicture("#c1666b");
      expect(replacement.url).not.toBe(first.url);
      expect(replacement.bytes.equals(first.bytes)).toBe(false);

      const anonymous = await browser.newContext({ baseURL });
      try {
        expect((await anonymous.request.get(replacement.url)).status()).toBe(401);
      } finally {
        await anonymous.close();
      }

      await page.getByRole("button", { name: "Remove picture", exact: true }).click();
      await page.getByRole("dialog", { name: "Remove your profile picture?" })
        .getByRole("button", { name: "Remove picture", exact: true }).click();
      await expect(page.getByRole("button", { name: "Choose picture" })).toBeVisible();
      expect((await readAccount(page)).identity.avatarUrl).toBeNull();
      expect((await page.request.get(replacement.url)).status()).toBe(404);
    } finally {
      if ((await readAccount(page)).identity.avatarUrl) {
        const response = await page.request.delete("/api/account/avatar", {
          headers: await accountMutationHeaders(page),
        });
        expect(response.ok()).toBe(true);
      }
    }
  });

  test("a temporary account can change its password through Firebase and sign in again", async ({ page }) => {
    test.skip(process.env.PGLMS_E2E_LIFECYCLE !== "true", "Only run against temporary Firebase accounts with automatic teardown.");
    const role = "ADMINISTRATOR";
    const account = accounts![role];
    await signInAs(page, accounts!, role);
    expect((await readAccount(page)).passwordChangeEnabled).toBe(true);
    await page.goto("/dashboard/account/security");

    const replacement = "Aa1!" + randomUUID();
    await page.getByLabel("Current password", { exact: true }).fill("Wrong test password Aa1!");
    await page.getByLabel("New password", { exact: true }).fill(replacement);
    await page.getByLabel("Confirm password", { exact: true }).fill(replacement);
    await page.getByRole("button", { name: "Change password", exact: true }).click();
    await expect(page.getByText("The current password could not be verified.", { exact: true })).toBeVisible();

    await page.getByLabel("Current password", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "Change password", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?reason=password-changed$/);
    await signInAs(page, { ...accounts!, [role]: { ...account, password: replacement } }, role);
    expect((await readAccount(page)).identity.role).toBe(role);
  });
});

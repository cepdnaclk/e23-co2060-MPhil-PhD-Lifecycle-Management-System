import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Exercise the actual Firebase browser SDK without changing a real account.
async function mockPasswordActions(page: Page, expired = false) {
  await page.route("https://identitytoolkit.googleapis.com/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/v2/passwordPolicy") {
      await route.fulfill({ json: { customStrengthOptions: { minPasswordLength: 8, maxPasswordLength: 128 }, enforcementState: "ENFORCE", schemaVersion: 1 } });
    } else if (url.pathname === "/v1/accounts:resetPassword") {
      const body = route.request().postDataJSON();
      expect(body.oobCode).toBe("browser-test-code");
      await route.fulfill(expired
        ? { status: 400, json: { error: { code: 400, message: "EXPIRED_OOB_CODE" } } }
        : { json: { email: "student@example.com", requestType: "PASSWORD_RESET" } });
    } else {
      await route.abort();
    }
  });
}

for (const purpose of ["setup", "reset"] as const) {
  test(`${purpose} email link verifies and saves a password before returning to sign in`, async ({ page }) => {
    await mockPasswordActions(page);
    const path = purpose === "setup" ? "/set-password" : "/reset-password";
    await page.goto(`${path}?mode=resetPassword&oobCode=browser-test-code&continueUrl=https://untrusted.example`);
    await expect(page.getByText("student@example.com", { exact: true })).toBeVisible();
    await page.getByLabel(purpose === "setup" ? "Password" : "New password", { exact: true }).fill("BrowserPassword123!");
    await page.getByLabel("Confirm password", { exact: true }).fill("BrowserPassword123!");
    await page.getByRole("button", { name: purpose === "setup" ? "Create password" : "Reset password", exact: true }).click();
    await expect(page).toHaveURL(purpose === "setup" ? /\/account-ready$/ : /\/password-reset-success$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(purpose === "setup" ? "Your account is ready" : "Password changed");
    const signIn = page.getByRole("link", { name: "Continue to sign in" });
    await expect(signIn).toBeVisible();
    await signIn.click();
    await expect(page).toHaveURL(purpose === "setup" ? /\/login\?reason=password-created$/ : /\/login\?reason=password-changed$/);
    await expect(page.getByRole("status")).toContainText(purpose === "setup" ? "Your password is ready" : "Password changed");
  });
}

test("expired email links offer recovery and missing links never expose password inputs", async ({ page }) => {
  await mockPasswordActions(page, true);
  await page.goto("/set-password?mode=resetPassword&oobCode=browser-test-code");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("expired");
  await page.getByRole("link", { name: "Request a new password link" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Forgot your password?");
  await page.goto("/reset-password");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("missing");
  await expect(page.getByLabel("New password", { exact: true })).toHaveCount(0);
});

test("the shared email handler routes password actions locally and rejects unsupported actions", async ({ page }) => {
  await mockPasswordActions(page);
  await page.goto(`/auth/action?${new URLSearchParams({ mode: "resetPassword", oobCode: "browser-test-code", continueUrl: "https://untrusted.example/account-ready" })}`);
  await expect(page).toHaveURL(/\/reset-password\?mode=resetPassword&oobCode=browser-test-code$/);
  await expect(page.getByLabel("Confirm password", { exact: true })).toBeVisible();
  await page.goto("/auth/action?mode=unsupported&oobCode=browser-test-code");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check your account link");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("unsupported action");
});

for (const action of ["verifyEmail", "recoverEmail"] as const) {
  test(`${action} has a dedicated confirmation and completion page`, async ({ page }) => {
    let applied = 0;
    await page.route("https://identitytoolkit.googleapis.com/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/v1/accounts:resetPassword") {
        await route.fulfill({ json: { email: "student@example.com", requestType: action === "verifyEmail" ? "VERIFY_EMAIL" : "RECOVER_EMAIL" } });
      } else if (path === "/v1/accounts:update") {
        applied += 1;
        await route.fulfill({ json: { email: "student@example.com" } });
      } else await route.abort();
    });
    await page.goto(`/auth/action?mode=${action}&oobCode=browser-test-code&continueUrl=https://untrusted.example`);
    const confirmation = page.getByRole("button", { name: action === "verifyEmail" ? "Verify email address" : "Restore email address", exact: true });
    await expect(confirmation).toBeVisible();
    expect(applied).toBe(0);
    await confirmation.click();
    await expect(page).toHaveURL(action === "verifyEmail" ? /\/email-verified$/ : /\/email-restored$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(action === "verifyEmail" ? "Email verified" : "Email address restored");
    expect(applied).toBe(1);
    await expect(page.getByRole("link", { name: "Continue to sign in" })).toHaveAttribute("href", "/login");
  });
}

test("forgot-password navigation offers a reset request or office contact details", async ({ page }) => {
  await page.route("**/api/auth/recovery", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ email: "student@example.com" });
    await route.fulfill({ status: 202, json: { message: "If an eligible account uses this address, a reset link will be sent. Check your inbox and spam folder." } });
  });
  await page.goto("/login");
  const recoveryLink = page.getByRole("link", { name: "Forgot password?" });
  await expect(recoveryLink).toBeVisible();
  const submit = (await page.getByTestId("login-submit").boundingBox())!;
  const recovery = (await recoveryLink.boundingBox())!;
  expect(recovery.y).toBeGreaterThanOrEqual(submit.y + submit.height);
  expect(Math.abs(recovery.x - submit.x)).toBeLessThan(2);
  await recoveryLink.click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  const email = page.getByLabel("Email address");
  const contact = page.getByRole("link", { name: "Department contact details" });
  await expect(email.or(contact)).toBeVisible();
  if (await contact.isVisible()) {
    await expect(page.getByRole("status")).toContainText("Contact your postgraduate office");
    await expect(contact).toHaveAttribute("href", "/#contact");
    await expect(page.getByRole("button", { name: "Send reset link" })).toHaveCount(0);
    await page.getByRole("link", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/login$/);
    return;
  }
  await email.fill("student@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("If an eligible account");
});

for (const theme of ["light", "dark"] as const) {
  test(`password pages reflow at high zoom and remain accessible in ${theme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 256, height: 192 });
    await page.addInitScript((value) => localStorage.setItem("pgsms-theme", value), theme);
    await mockPasswordActions(page);
    for (const path of ["/forgot-password", "/reset-password", "/set-password", "/account-ready", "/password-reset-success", "/email-verified", "/email-restored", "/verify-email", "/recover-email", "/auth/action"]) {
      const passwordForm = path === "/reset-password" || path === "/set-password";
      await page.goto(passwordForm ? `${path}?mode=resetPassword&oobCode=browser-test-code` : path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (passwordForm) {
        await expect(page.getByLabel("Confirm password", { exact: true })).toBeVisible();
        const reveal = page.getByRole("button", { name: path === "/set-password" ? "Show password" : "Show new password", exact: true });
        await reveal.scrollIntoViewIfNeeded();
        await expect(reveal).toBeInViewport({ ratio: 1 });
        await reveal.click();
        await expect(page.getByLabel(path === "/set-password" ? "Password" : "New password", { exact: true })).toHaveAttribute("type", "text");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(256);
      expect(await page.locator("html").evaluate((element) => element.classList.contains("dark"))).toBe(theme === "dark");
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(results.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
    }
  });
}

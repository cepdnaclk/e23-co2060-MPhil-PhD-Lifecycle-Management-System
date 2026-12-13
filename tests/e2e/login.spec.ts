import { expect, test } from "@playwright/test";

import {
  EXTERNAL_TEST_ROLES,
  ROLE_DASHBOARD_PATHS,
  ROLE_WORKSPACE_LABELS,
  loadExternalTestAccounts,
  signInAs,
} from "./support/external-test-accounts";

const externalAccounts = loadExternalTestAccounts();

test.use({
  screenshot: "off",
  trace: "off",
  video: "off",
});

test.describe("authenticated Department V1 role shells", { tag: "@external" }, () => {
  test.skip(
    !externalAccounts,
    "Set PGLMS_E2E_CREDENTIALS_FILE before running external browser tests.",
  );

  for (const role of EXTERNAL_TEST_ROLES) {
    test(`${role} reaches only its role dashboard`, async ({ page }) => {
      await signInAs(page, externalAccounts!, role);

      await expect(page).toHaveURL(ROLE_DASHBOARD_PATHS[role]);
      await expect(page.getByText(ROLE_WORKSPACE_LABELS[role], { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/(Good|Happy \w+) (Morning|Afternoon|Evening)/i);
      const overview = page.getByRole("link", { name: "Overview", exact: true });
      await expect(overview).toBeVisible();
      await expect(overview).toHaveAttribute("aria-current", "page");
      await expect(overview).toHaveAttribute("href", ROLE_DASHBOARD_PATHS[role]);

      const sessionCookieName =
        process.env.SESSION_COOKIE_NAME?.trim() || "pglms_session";
      const cookies = await page.context().cookies();
      const sessionCookie = cookies.find(
        (cookie) => cookie.name === sessionCookieName,
      );

      expect(sessionCookie).toBeDefined();
      expect(sessionCookie?.secure).toBe(true);
      expect(sessionCookie?.httpOnly).toBe(true);
      expect(sessionCookie?.sameSite).toBe("Lax");
    });
  }
});

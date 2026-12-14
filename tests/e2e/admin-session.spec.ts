import { expect, test } from "@playwright/test";
import { loadExternalTestAccounts, signInAs } from "./support/external-test-accounts";

const accounts = loadExternalTestAccounts();
test.use({ screenshot: "off", trace: "off", video: "off" });

test.describe("administrator session continuity", { tag: "@external" }, () => {
  test.skip(!accounts, "Use isolated role accounts.");

  for (const [path, api] of [
    ["/dashboard/admin/users", "/api/admin/users"],
    ["/dashboard/admin/assignments/supervisors", "/api/assignments/supervisors"],
  ]) {
    test("loads with the dashboard session at " + path, async ({ page }) => {
      await signInAs(page, accounts!, "ADMINISTRATOR");
      const response = page.waitForResponse((r) =>
        new URL(r.url()).pathname === api && r.request().method() === "GET",
      );
      await page.goto(path);
      const list = await response;
      expect(list.status()).toBe(200);
      expect(list.request().headers()).not.toHaveProperty("authorization");
      await expect(page.getByText(/You must be signed in/)).toHaveCount(0);
    });

    test("rejects student entry at " + path, async ({ page }) => {
      await signInAs(page, accounts!, "STUDENT");
      await page.goto(path);
      await expect(page).toHaveURL("/dashboard/student");
      expect((await page.request.get(api)).status()).toBe(403);
    });
  }
});

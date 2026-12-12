import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  EXTERNAL_TEST_ROLES,
  loadExternalTestAccounts,
  signInAs,
  type ExternalTestRole,
} from "./support/external-test-accounts";

const externalAccounts = loadExternalTestAccounts();

const REPRESENTATIVE_ROLE_ROUTES: Record<ExternalTestRole, string> = {
  HOD: "/dashboard/hod/applications",
  ADMINISTRATOR: "/dashboard/admin/progress",
  SUPERVISOR: "/dashboard/supervisor/applications",
  EXAMINER: "/dashboard/examiner/proposals",
  STUDENT: "/dashboard/student/progress-reports",
};

test.use({
  screenshot: "off",
  trace: "off",
  video: "off",
});

async function expectAccessibleDashboard(page: Page) {
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "Skip to dashboard content" }),
  ).toHaveCount(1);

  const movingElements = await page
    .locator("[data-dashboard-shell] *")
    .evaluateAll((elements) => {
      function hasPositiveDuration(value: string) {
        return value.split(",").some((duration) => {
          const normalized = duration.trim();
          const amount = Number.parseFloat(normalized);
          return Number.isFinite(amount) && amount > 0;
        });
      }

      return elements
        .filter((element) => {
          const styles = window.getComputedStyle(element);
          return (
            hasPositiveDuration(styles.animationDuration) ||
            hasPositiveDuration(styles.transitionDuration)
          );
        })
        .map((element) => element.tagName.toLowerCase());
    });

  expect(movingElements).toEqual([]);

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const blockingViolations = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(blockingViolations).toEqual([]);
}

test.describe(
  "authenticated dashboard accessibility",
  { tag: "@external" },
  () => {
    test.skip(
      !externalAccounts,
      "Set PGLMS_E2E_CREDENTIALS_FILE before running external browser tests.",
    );

    for (const role of EXTERNAL_TEST_ROLES) {
      test(`${role} overview and representative route meet the accessibility gate`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
        await signInAs(page, externalAccounts!, role);

        expect(
          await page.evaluate(() =>
            window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          ),
        ).toBe(true);
        async function setDarkMode(enabled: boolean) {
          const toggle = page.getByRole("navigation", { name: "Dashboard header" })
            .getByRole("button", { name: "Dark mode" });
          const current = await page.locator("html").evaluate((root) => root.classList.contains("dark"));
          await expect(toggle).toHaveAttribute("aria-pressed", String(current));
          if (current !== enabled) {
            const [response] = await Promise.all([
              page.waitForResponse((entry) =>
                entry.url().endsWith("/api/account/preferences") && entry.request().method() === "PATCH"),
              toggle.press("Space"),
            ]);
            expect(response.ok()).toBe(true);
          }
          await expect(toggle).toHaveAttribute("aria-pressed", String(enabled));
        }
        await setDarkMode(false);
        await expectAccessibleDashboard(page);

        await page.goto(REPRESENTATIVE_ROLE_ROUTES[role]);
        await expect(page).toHaveURL(REPRESENTATIVE_ROLE_ROUTES[role]);
        await expectAccessibleDashboard(page);

        await setDarkMode(true);
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
        await page.reload();
        await expect(page.locator("html")).toHaveClass(/\bdark\b/);
        await expectAccessibleDashboard(page);
      });
    }

    test("administrator examination forms reflow in a short 320px viewport", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 180 });
      await signInAs(page, externalAccounts!, "ADMINISTRATOR");

      for (const route of ["/dashboard/admin/assignments/examiners", "/dashboard/admin/vivas/schedule"]) {
        await page.goto(route);
        const thesis = page.getByRole("combobox", { name: "Target Thesis" });
        await expect(thesis).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        await thesis.click();
        const list = page.getByRole("listbox");
        await expect(list).toBeInViewport({ ratio: 1 });
        await page.keyboard.press("Escape");
        await expect(thesis).toBeFocused();
        await expect(thesis).toBeInViewport({ ratio: 1 });
      }
    });

    test("student can skip directly to dashboard content with the keyboard", async ({
      page,
    }) => {
      await signInAs(page, externalAccounts!, "STUDENT");
      await page.goto("/dashboard/student/documents");

      const skipLink = page.getByRole("link", {
        name: "Skip to dashboard content",
      });
      const main = page.getByRole("main");
      const search = main.getByRole("textbox", { name: "Search", exact: true });
      await expect(search).toBeVisible();

      await page.keyboard.press("Tab");
      await expect(skipLink).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(main).toBeFocused();

      await page.keyboard.press("Tab");
      await expect(search).toBeFocused();
    });

    test("administrator can leave the create-user dialog by keyboard", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 720 });
      await signInAs(page, externalAccounts!, "ADMINISTRATOR");
      await page.goto("/dashboard/admin/users");
      const button = page.getByRole("button", { name: "Create User", exact: true });
      await button.click();
      const dialog = page.getByRole("dialog", { name: "Create User" });
      await expect(dialog.getByRole("textbox", { name: "Email Address" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(button).toBeFocused();
    });
  },
);

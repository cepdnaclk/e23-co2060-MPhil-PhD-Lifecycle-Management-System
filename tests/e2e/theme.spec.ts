import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("uses the system theme in the server-rendered page before hydration", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.route("**/_next/static/**/*.js*", (route) => route.abort());
  await page.goto("/login");

  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
});

test("follows system changes until a selection and keeps that selection across routes and tabs", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ colorScheme: "light" });
  await page.route("**/api/public/supervisors", (request) =>
    request.fulfill({ json: { supervisors: [] } }),
  );
  await page.goto("/login");
  await expect(page.getByTestId("login-form")).toHaveAttribute("data-hydrated", "true", { timeout: 20_000 });

  const toggle = page.getByRole("button", { name: "Dark mode" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("navigation", { name: "Login page navigation" })
    .getByRole("link", { name: "Apply now", exact: true }).click();
  await expect(page).toHaveURL(/\/apply$/);
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

  const otherTab = await context.newPage();
  await otherTab.goto("/login");
  await expect(otherTab.getByTestId("login-form")).toHaveAttribute("data-hydrated", "true", { timeout: 20_000 });
  await otherTab.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});

for (const route of ["/", "/login", "/apply"]) {
  test(`${route} in dark mode reflows at 320 CSS pixels and passes serious axe checks`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 600 });
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.route("**/api/public/supervisors", (request) =>
      request.fulfill({ json: { supervisors: [] } }),
    );
    await page.goto(route);
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.filter(({ impact }) => impact === "serious" || impact === "critical")).toEqual([]);
  });
}

test("keeps both appearance controls usable in the narrow sign-in header", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/login");
  await expect(page.getByTestId("login-form")).toHaveAttribute("data-hydrated", "true", { timeout: 20_000 });
  const navigation = page.getByRole("navigation", { name: "Login page navigation" });
  const themeToggle = navigation.getByRole("button", { name: "Dark mode" });
  const motionToggle = navigation.getByRole("button", { name: "Animations" });

  await expect(themeToggle).toBeInViewport({ ratio: 1 });
  await expect(motionToggle).toBeInViewport({ ratio: 1 });
  await themeToggle.focus();
  await page.keyboard.press("Space");
  await expect(themeToggle).toHaveAttribute("aria-pressed", "true");

  await page.keyboard.press("Tab");
  await expect(motionToggle).toBeFocused();
  await expect(motionToggle).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Space");
  await expect(motionToggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "on");
});

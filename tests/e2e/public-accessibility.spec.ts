import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("landing headline and application button load Montserrat", async ({ page }) => {
  await page.goto("/");

  const headline = page.getByRole("heading", { level: 1 });
  const applyNow = page.getByRole("main").getByRole("link", { name: "Apply Now", exact: true });
  for (const locator of [headline, applyNow]) {
    const families = await locator.evaluate(async (element) => {
      const { fontFamily, fontSize, fontWeight } = getComputedStyle(element);
      const [primaryFamily] = fontFamily.split(",");
      const faces = await document.fonts.load(
        `${fontWeight} ${fontSize} ${primaryFamily}`,
        element.textContent ?? "",
      );
      return faces.map((face) => face.family);
    });

    expect(families[0]).toMatch(/montserrat/i);
    expect(families[0]).not.toMatch(/fallback/i);
  }
});

test("landing content and navigation reflow in a 320 by 180 CSS pixel viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 180 });
  await page.goto("/");

  const menu = page.getByRole("button", { name: "Open navigation menu" });
  await menu.focus();
  await page.keyboard.press("Enter");

  const navigation = page.getByRole("navigation", { name: "Primary navigation" });
  for (const name of ["Programmes", "Research", "Student journey", "Apply now", "Sign in"]) {
    await page.keyboard.press("Tab");
    const link = navigation.getByRole("link", { name, exact: true });
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport({ ratio: 1 });
  }

  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute("aria-expanded", "false");

  const applyNow = page.getByRole("main").getByRole("link", { name: "Apply Now", exact: true });
  await applyNow.scrollIntoViewIfNeeded();
  await expect(applyNow).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("public application page has no serious or critical accessibility violations", async ({
  page,
}) => {
  await page.route("**/api/public/supervisors", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ supervisors: [] }),
    });
  });
  const response = await page.goto("/apply");

  expect(response).not.toBeNull();
  const headers = response?.headers() ?? {};
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["content-security-policy-report-only"]).toContain(
    "frame-ancestors 'none'",
  );

  const results = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const blockingViolations = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(blockingViolations).toEqual([]);
});

test("login page exposes its public shell and remains accessible", async ({ page }) => {
  await page.setViewportSize({ width: 256, height: 192 });
  await page.goto("/login");

  const navigation = page.getByRole("navigation", { name: "Login page navigation" });

  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
  await expect(navigation.getByRole("link", { name: "Apply now" })).toHaveAttribute("href", "/apply");
  await expect(page.getByTestId("login-form")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("© 2026 University of Peradeniya");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(256);

  const password = page.getByLabel("Password", { exact: true });
  const reveal = page.getByRole("button", { name: "Show password" });
  await reveal.scrollIntoViewIfNeeded();
  await expect(reveal).toBeInViewport({ ratio: 1 });
  await reveal.click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const blockingViolations = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(blockingViolations).toEqual([]);
});

import { expect, test, type Locator } from "@playwright/test";

async function waitForMovement(control: Locator) {
  await expect.poll(() => control.evaluate((element) =>
    element.getAnimations().some((animation) => animation.playState === "running"),
  )).toBe(false);
}

test("header and footer controls float while scrolling and return to their docks", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 760 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.goto("/");

  const theme = page.getByRole("button", { name: "Dark mode" });
  const header = page.locator("[data-scroll-aware-header]");
  const themeControl = page.locator('[data-scroll-control="top"]');
  const backToTop = page.getByRole("link", { name: "Back to top" });
  const backToTopControl = page.locator('[data-scroll-control="bottom"]');
  await expect(themeControl).toHaveAttribute("data-placement", "docked");
  const dock = await theme.boundingBox();
  expect(dock).not.toBeNull();
  await expect(backToTop).toBeHidden();

  await page.evaluate(() => window.scrollTo({ top: 260, behavior: "instant" }));
  await expect(themeControl).toHaveAttribute("data-placement", "floating");
  await expect(backToTopControl).toHaveAttribute("data-placement", "floating");
  await waitForMovement(themeControl);
  await waitForMovement(backToTopControl);

  const floating = await theme.boundingBox();
  const toTop = await backToTop.boundingBox();
  expect(floating!.x).toBeGreaterThan(1300);
  expect(floating!.y).toBeLessThan(120);
  expect(toTop!.x).toBeCloseTo(floating!.x);
  expect(toTop!.y).toBeGreaterThan(540);
  expect(toTop!.y).toBeLessThan(620);

  const lightShadow = await theme.evaluate((button) => getComputedStyle(button).boxShadow);
  expect(lightShadow).not.toBe("none");
  await theme.click();
  await expect(theme).toHaveAttribute("aria-pressed", "true");
  expect(await theme.evaluate((button) => getComputedStyle(button).boxShadow)).not.toBe(lightShadow);

  await page.evaluate(() => window.scrollBy({ top: -70, behavior: "instant" }));
  await expect(header).toHaveAttribute("data-visible", "true");
  await expect.poll(async () => Math.round((await header.boundingBox())!.y)).toBe(0);
  const visibleHeader = (await header.boundingBox())!;
  expect(floating!.y).toBeGreaterThan(visibleHeader.y + visibleHeader.height);
  expect(await theme.boundingBox()).toEqual(floating);

  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await expect(backToTopControl).toHaveAttribute("data-placement", "docked");
  await waitForMovement(backToTopControl);
  await expect(backToTop).toBeInViewport({ ratio: 1 });
  const footerDock = await backToTop.boundingBox();
  expect(footerDock!.y).toBeGreaterThan(toTop!.y + 80);
  expect(footerDock!.x).toBeLessThan(toTop!.x);
  expect(await theme.boundingBox()).toEqual(floating);

  await page.evaluate(() => window.scrollBy({ top: -120, behavior: "instant" }));
  await expect(backToTopControl).toHaveAttribute("data-placement", "floating");
  await waitForMovement(backToTopControl);
  await backToTop.click();

  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(themeControl).toHaveAttribute("data-placement", "docked");
  await waitForMovement(themeControl);
  expect(await theme.boundingBox()).toEqual(dock);
  await expect(backToTop).toBeHidden();
});

test("floating controls fit a narrow public page and honor reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/public/supervisors", (route) => route.fulfill({ json: { supervisors: [] } }));
  await page.goto("/apply");

  await page.evaluate(() => window.scrollTo({ top: 180, behavior: "instant" }));
  const floating = page.locator('[data-scroll-control][data-placement="floating"]');
  await expect(floating).toHaveCount(2);
  for (const control of await floating.all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    expect(await control.evaluate((element) => element.getAnimations().length)).toBe(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByRole("link", { name: "Back to top" }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator("#page-top")).toBeFocused();
  await expect(floating).toHaveCount(0);
});

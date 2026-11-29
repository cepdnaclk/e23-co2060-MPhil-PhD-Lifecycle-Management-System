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
  const themeControl = page.locator('[data-scroll-control="top"]').filter({ has: theme });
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

test("the animation toggle controls icon motion and both themes of the programme illustration", async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");

  const root = page.locator("html");
  const motion = page.getByRole("button", { name: "Animations" });
  const theme = page.getByRole("button", { name: "Dark mode" });
  const icon = theme.locator("svg:visible");
  const illustration = page.getByRole("img", { name: "Two researchers working together at a desk" });
  const hero = page.locator("canvas");
  const heroFrame = () => hero.evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());

  await expect(root).toHaveAttribute("data-motion", "off");
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await expect(illustration).toHaveCSS("background-image", /image-08-static\.svg/);
  await theme.hover();
  await expect(icon).toHaveCSS("animation-name", "none");
  await expect.poll(() => hero.evaluate((canvas) => (canvas as HTMLCanvasElement).width)).toBeGreaterThan(300);
  const staticFrame = await heroFrame();
  await page.mouse.move(300, 300);
  expect((await heroFrame()) === staticFrame).toBe(true);

  await motion.press("Space");
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  await expect(illustration).toHaveCSS("background-image", /image-08-animated\.svg/);
  await page.mouse.move(400, 300);
  await expect.poll(async () => (await heroFrame()) !== staticFrame).toBe(true);
  await theme.hover();
  await expect(icon).toHaveCSS("animation-name", "icon-nudge");
  await theme.click();
  await expect(illustration).toHaveCSS("background-image", /image-08-dark-animated\.svg/);

  const otherTab = await context.newPage();
  await otherTab.goto("/");
  const otherToggle = otherTab.getByRole("button", { name: "Animations" });
  await expect(otherToggle).toHaveAttribute("aria-pressed", "true");
  await otherToggle.click();
  await expect(illustration).toHaveCSS("background-image", /image-08-dark-static\.svg/);

  await page.reload();
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await expect(illustration).toHaveCSS("background-image", /image-08-dark-static\.svg/);
  await page.evaluate(() => window.scrollTo({ top: 260, behavior: "instant" }));
  const motionControl = page.locator('[data-scroll-control="top"]').filter({ has: motion });
  await expect(motionControl).toHaveAttribute("data-placement", "floating");
  expect(await motionControl.evaluate((element) => element.getAnimations())).toHaveLength(0);
});

test("application controls fit a narrow viewport and share the motion preference with sign-in", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/public/supervisors", (route) => route.fulfill({ json: { supervisors: [] } }));
  await page.route("**/api/applications/drafts", (route) => route.fulfill({
    json: { draftId: "test-draft", draftToken: "test-only-public-draft-capability" },
  }));
  await page.goto("/apply");

  await page.evaluate(() => window.scrollTo({ top: 180, behavior: "instant" }));
  const floating = page.locator('[data-scroll-control][data-placement="floating"]');
  await expect(floating).toHaveCount(3);
  for (const control of await floating.all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
    expect(await control.evaluate((element) => element.getAnimations().length)).toBe(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByRole("link", { name: "Back to top" }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator("#page-top")).toBeFocused();
  await expect(floating).toHaveCount(0);

  const navigation = page.getByRole("navigation", { name: "Public page navigation" });
  const theme = navigation.getByRole("button", { name: "Dark mode" });
  const motion = navigation.getByRole("button", { name: "Animations" });
  await expect(motion).toBeInViewport({ ratio: 1 });
  await theme.focus();
  await page.keyboard.press("Tab");
  await expect(motion).toBeFocused();
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Space");
  await expect(motion).toHaveAttribute("aria-pressed", "true");

  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Animations" })).toHaveAttribute("aria-pressed", "true");
});

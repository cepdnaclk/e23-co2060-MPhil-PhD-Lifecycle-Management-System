import { expect, test } from "@playwright/test";
import sharp from "sharp";

for (const theme of ["light", "dark"] as const) {
  test("branding and keyboard recovery at zoom-equivalent widths in " + theme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/login");
    await expect(page.getByTestId("login-form")).toHaveAttribute("data-hydrated", "true");
    const logo = page.getByRole("img", { name: "University of Peradeniya" });
    await page.evaluate(() => document.fonts.ready);
    await logo.evaluate((img: HTMLImageElement) => img.decode());
    const submit = page.getByTestId("login-submit");
    const recovery = page.getByRole("link", { name: "Forgot password?", exact: true });
    await expect(submit).toHaveCSS("background-color", theme === "dark" ? "rgb(193, 171, 239)" : "oklch(0.36 0.115 26)");
    // Compare a text-free, fixed-scale crop. Reading a missing reference must fail even outside CI.
    const image = await logo.screenshot({ animations: "disabled", scale: "css" });
    const pixels = (input: string | Buffer) => sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const actual = await pixels(image);
    const reference = await pixels("tests/e2e/branding/" + theme + ".png");
    expect([actual.info.width, actual.info.height]).toEqual([reference.info.width, reference.info.height]);
    const error = actual.data.reduce((sum, value, index) => sum + Math.abs(value - reference.data[index]), 0);
    expect(error / actual.data.length).toBeLessThan(5);

    // Browser layout viewport equivalents. Native zoom is a separate release check.
    for (const zoom of [67, 80, 90, 100, 110, 125, 150, 175, 200, 400]) {
      await page.setViewportSize({ width: Math.floor(128000 / zoom), height: Math.floor(90000 / zoom) });
      await expect(submit).toBeEnabled();
      await submit.focus();
      await page.keyboard.press("Tab");
      await expect(recovery).toBeFocused();
      await recovery.scrollIntoViewIfNeeded();
      await expect(recovery).toBeInViewport({ ratio: 1 });
      const button = (await submit.boundingBox())!;
      const link = (await recovery.boundingBox())!;
      expect(link.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(Math.abs(link.x - button.x)).toBeLessThan(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/forgot-password$/);
  });
}

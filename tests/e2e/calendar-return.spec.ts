import { expect, test } from "@playwright/test";

for (const [query, expected] of [
  ["", ""],
  ["?date=2032-02-29", "?date=2032-02-29"],
  ["?date=2031-02-29", ""],
  ["?date=2031-06-11&date=2031-06-12", ""],
]) {
  test("signed-out calendar preserves only a valid date " + query, async ({ page }) => {
    await page.goto("/dashboard/calendar" + query);
    await expect(page).toHaveURL("/login?next=" + encodeURIComponent("/dashboard/calendar" + expected));
  });
}

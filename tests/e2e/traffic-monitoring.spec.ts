import { expect, test } from "@playwright/test";

import type { TrafficSnapshot } from "../../src/lib/monitoring/traffic-contract";
import { loadExternalTestAccounts, signInAs } from "./support/external-test-accounts";

const pagePath = "/dashboard/admin/monitoring";
const apiPath = "/api/admin/monitoring/traffic";

test.use({ screenshot: "off", trace: "off", video: "off" });

test("traffic monitoring redirects guests and returns a non-cacheable 401", async ({ page }) => {
  await page.goto(pagePath);
  await expect(page).toHaveURL(/\/login$/);

  const response = await page.request.get(apiPath);
  expect(response.status()).toBe(401);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
});

test.describe("administrator traffic dashboard", { tag: "@external" }, () => {
  const accounts = loadExternalTestAccounts();
  test.skip(!accounts, "Set PGLMS_E2E_CREDENTIALS_FILE for isolated browser authentication.");

  test("opens from navigation and refreshes synthetic traffic states at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await signInAs(page, accounts!, "ADMINISTRATOR");

    const counts = {
      requests: 20,
      requestsPerMinute: 20 / 60,
      serverErrors: 2,
      errorRate: 0.1,
      rateLimited: 1,
      p95: { limitMs: 500, overflow: false },
    };
    const fixture: TrafficSnapshot = {
      state: "available",
      readAt: "2026-12-02T12:00:00Z",
      lastObservationAt: "2026-12-02T11:50:00Z",
      intervalMinutes: 5,
      totals: counts,
      series: [
        { start: "2026-12-02T11:50:00Z", counts },
        { start: "2026-12-02T11:55:00Z", counts: null },
      ],
    };
    let enabled = false;
    let fail = false;
    await page.route(`**${apiPath}?*`, async (route) => {
      const query = new URL(route.request().url()).searchParams;
      if (!enabled) {
        await route.fulfill({ json: { state: "disabled" } });
        return;
      }
      if (fail) {
        await route.fulfill({ status: 503, json: { error: "Synthetic outage." } });
        return;
      }
      await route.fulfill({
        json: query.get("range") === "6h"
          ? { ...fixture, totals: null, series: fixture.series.map(({ start }) => ({ start, counts: null })) }
          : fixture,
      });
    });

    await page.getByRole("button", { name: "Open dashboard navigation" }).click();
    await page.getByRole("link", { name: "Traffic Monitoring" }).click();
    await expect(page).toHaveURL(new RegExp(`${pagePath}$`));
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Traffic Monitoring" })).toBeVisible();

    await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Chart p95 duration" }).click();
    const bars = page.getByRole("group", { name: "p95 duration by interval" }).getByRole("button");
    await bars.first().click();
    await page.keyboard.press("ArrowRight");
    await expect(bars.nth(1)).toHaveAttribute("aria-pressed", "true");

    enabled = true;
    await page.getByRole("button", { name: "Check collector" }).click();
    await expect(page.getByText("Stale observations")).toBeVisible();
    await expect(page.getByText("Sample data", { exact: true })).toHaveCount(0);
    await page.getByText("View interval data").click();
    await expect(page.getByRole("table", { name: "Traffic by interval" })).toBeVisible();
    await expect(page.getByText("No observations", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    await page.getByLabel("Time range").selectOption("6h");
    await expect(page.getByText("No traffic observations in this time range")).toBeVisible();

    fail = true;
    await page.getByRole("button", { name: "Refresh" }).click();
    const refreshError = page.getByText("Traffic data could not be refreshed. Showing the last successful read.");
    await expect(refreshError).toBeVisible();

    fail = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(refreshError).toHaveCount(0);
    await expect(page.getByText("Last successful read")).toBeVisible();
  });
});

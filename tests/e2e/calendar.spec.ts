import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { EXTERNAL_TEST_ROLES, loadExternalTestAccounts, signInAs } from "./support/external-test-accounts";

test.use({ screenshot: "off", trace: "off", video: "off" });
const accounts = loadExternalTestAccounts();
test.describe("Calendar @external", () => {
  test.skip(!accounts || !process.env.PGLMS_E2E_AUTH_EMULATOR_ORIGIN, "Use the isolated local Auth Emulator and test database.");

  for (const role of EXTERNAL_TEST_ROLES) {
    test(`${role} can open the planner and manage a private task`, async ({ page }) => {
      await signInAs(page, accounts!, role);
      await page.getByRole("link", { name: "Calendar", exact: true }).first().click();
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      await expect(button("Month")).toBeVisible();
      await expect(button("Published")).toHaveCount(role === "ADMINISTRATOR" ? 1 : 0);
      await button("New task").click();
      const title = "Planner check " + randomUUID().slice(0, 8);
      await page.getByLabel("Title", { exact: true }).fill(title);
      await page.getByLabel("Unscheduled", { exact: true }).check();
      await button("Add subtask").click();
      await page.getByLabel("Subtask 1", { exact: true }).fill("Review notes");
      await button("Create task").click();
      const task = page.getByRole("button", { name: new RegExp(title) }).first();
      await task.click();
      await page.getByLabel("Review notes").check();
      await button("Save subtasks").click();
      await task.click();
      await expect(page.getByLabel("Review notes")).toBeChecked();
      await button("Schedule or edit").click();
      await page.getByLabel("Unscheduled", { exact: true }).uncheck();
      await button("Save changes").click();
      await task.click();
      await button("Complete").click();
      await task.click();
      await button("Reopen").click();
      await task.click();
      await button("Delete").click();
      await button("Confirm deletion").click();
      await expect(task).toHaveCount(0);
    });
  }

  test("student can move a private event, search, cancel and delete it", async ({ page }) => {
    await signInAs(page, accounts!, "STUDENT");
    await page.goto("/dashboard/calendar?date=2031-04-16");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("New event").click();
    const title = "Reading " + randomUUID().slice(0, 6);
    await page.getByLabel("Title", { exact: true }).fill(title);
    await button("Create event").click();
    const item = page.getByRole("button", { name: new RegExp(title) });
    await expect(item.first()).toBeVisible();
    const nextDay = page.getByRole("button", { name: /Thursday, 17 April 2031/ });
    await item.first().dragTo(nextDay);
    await expect(page.getByLabel("Go to date")).toHaveValue("2031-04-17");
    await button("Day").click();
    const search = page.getByLabel("Search this period");
    await search.fill("nothing " + title);
    await expect(page.getByText("No items match these filters.")).toBeVisible();
    await search.fill(title);
    await item.first().click();
    await button("Edit").click();
    await page.getByLabel("Mark as cancelled").check();
    await button("Save changes").click();
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
    await item.first().click();
    await button("Delete").click();
    await button("Confirm deletion").click();
    await expect(item).toHaveCount(0);
  });

  test("shows a recoverable failure and supports each compact view", async ({ page }) => {
    await signInAs(page, accounts!, "STUDENT");
    await page.setViewportSize({ width: 360, height: 740 });
    await page.route("**/api/calendar?*", (route) => route.fulfill({ status: 503, json: { error: "Temporary outage" } }));
    await page.goto("/dashboard/calendar?date=2031-03-12");
    await expect(page.getByRole("alert").filter({ hasText: "Temporary outage" })).toBeVisible();
    await page.unroute("**/api/calendar?*");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByText("Unscheduled tasks")).toBeVisible();
    for (const name of ["Week", "Day", "Agenda", "Upcoming", "Tasks", "Month"]) {
      await page.getByRole("button", { name, exact: true }).click();
      await expect(page.getByRole("status", { name: "Loading calendar" })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
});

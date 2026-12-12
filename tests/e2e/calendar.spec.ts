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
});

import { expect, test } from "@playwright/test";

const protectedPaths = [
  "/dashboard/admin/applications",
  "/dashboard/admin/applications/example",
  "/dashboard/admin/assignments/supervisors",
  "/dashboard/admin/users",
  "/dashboard/student/ethics",
  "/dashboard/student/progress-reports",
  "/dashboard/student/proposals",
  "/dashboard/supervisor/students",
  "/dashboard/supervisor/students/example",
];

for (const path of protectedPaths) {
  test("requires a session before rendering " + path, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL("/login");
    await expect(page.getByTestId("login-form")).toBeVisible();
  });
}

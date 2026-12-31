import { test, expect } from "@playwright/test";

test("a failed restore keeps the draft and a reload recovers the submission receipt", async ({ page }) => {
  const key = "pglms.application-draft.v1";
  await page.addInitScript((name) => {
    if (!sessionStorage.getItem("fixture-set")) {
      sessionStorage.setItem(name, JSON.stringify({ draftId: "fixture", draftToken: "test-only" }));
      sessionStorage.setItem("fixture-set", "yes");
    }
  }, key);
  let requests = 0;
  await page.route("**/api/public/supervisors", route => route.fulfill({ json: { supervisors: [] } }));
  await page.route("**/api/applications/drafts", async route => {
    expect(route.request().method()).toBe("PUT");
    requests++;
    if (requests === 1) await route.fulfill({ status: 503, json: { error: "Offline" } });
    else await route.fulfill({ json: { submitted: { id: "synthetic-receipt" } } });
  });
  await page.goto("/apply");
  await expect(page.getByText(/Could not reopen your draft/)).toBeVisible();
  expect(await page.evaluate(name => sessionStorage.getItem(name), key)).toContain("fixture");
  await page.reload();
  await expect(page).toHaveURL(/apply\/success\?reference=synthetic-receipt/);
  expect(await page.evaluate(name => sessionStorage.getItem(name), key)).toBeNull();
  expect(requests).toBe(2);
});

test("liveness does not require a database or a session", async ({ request }) => {
  const response = await request.get("/api/health/live");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(await response.json()).toEqual({ status: "live" });
});

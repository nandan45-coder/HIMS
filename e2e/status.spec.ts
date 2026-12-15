import { test, expect } from "@playwright/test";
for (const width of [390, 768, 1280]) {
  test(`live status, refresh and docs at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/status");
    await expect(page.getByText("All systems operational")).toBeVisible();
    await expect(page.getByText("Willowbrook Demo Hospital")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    const request = page.waitForResponse("**/api/v1/health");
    await page.getByRole("button", { name: "Refresh" }).click();
    expect((await request).ok()).toBeTruthy();
    await page.getByRole("link", { name: "API docs" }).click();
    await expect(page.getByRole("heading", { name: /HIMS API/ })).toBeVisible();
  });
}
test("shows unknown database status if the API is unreachable", async ({
  page,
}) => {
  await page.route("**/api/v1/health", (route) => route.abort());
  await page.goto("/status");
  await expect(page.getByText("API unavailable")).toBeVisible();
  await expect(page.getByText("Unknown")).toBeVisible();
});
test("reports a failed database check and recovers on refresh", async ({
  page,
}) => {
  await page.route("**/api/v1/health", (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: "DATABASE_UNAVAILABLE" } },
    }),
  );
  await page.goto("/status");
  await expect(page.getByText("Database check failed")).toBeVisible();
  await page.unroute("**/api/v1/health");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("All systems operational")).toBeVisible();
});

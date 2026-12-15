import { test, expect, type Page } from "@playwright/test";

import { signIn } from "./login.js";
test.beforeEach(async ({ page }) => {
  await signIn(page);
});

async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll("table")].every(
        (table) => table.clientWidth <= table.parentElement!.clientWidth + 1,
      ),
    ),
  ).toBe(true);
}

for (const width of [320, 390, 768, 1024, 1280, 1440]) {
  test("responsive dashboard and navigation " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Good .*Anika/ }),
    ).toBeVisible();
    await expect(page.getByText("Willowbrook Demo Hospital")).toBeAttached();
    await expect(page.getByText("Fictional demo data")).toBeVisible();
    await fits(page);
    const heights = await page
      .locator("main section")
      .filter({ has: page.locator("h3") })
      .evaluateAll((cards) =>
        cards.map((card) => Math.round(card.getBoundingClientRect().height)),
      );
    expect(new Set(heights).size).toBe(1);
    if (width < 1024) {
      const nav = page.getByRole("button", { name: "Open navigation" });
      await nav.click();
      await expect(
        page.getByRole("dialog", { name: "Navigation" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(nav).toBeFocused();
      await nav.click();
    } else {
      await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await page.reload();
      await expect(
        page.getByRole("button", { name: "Expand sidebar" }),
      ).toBeVisible();
    }
    await page.getByRole("link", { name: "Appointments", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Appointments", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await fits(page);
    await page.getByRole("button", { name: /User menu/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/login/);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    await expect(page.getByLabel("Work email")).toBeEnabled();
    await fits(page);
  });
}
test("preview navigation, notifications and keyboard page search", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  const bell = page.getByRole("button", { name: "Notifications" });
  await bell.click();
  await expect(page.getByText("No notifications")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bell).toBeFocused();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("combobox", { name: "Search pages" });
  await expect(search).toBeFocused();
  await search.fill("zzzzz");
  await expect(page.getByText("No matching pages")).toBeVisible();
  await search.fill("doc");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/doctors/);
  await expect(
    page.getByText("This module is still in development."),
  ).toBeVisible();
  await page.getByRole("button", { name: "User menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/login/);
});

test("all sidebar destinations render and expose the current page", async ({
  page,
}) => {
  await page.goto("/dashboard");
  for (const path of [
    "patients",
    "doctors",
    "consultations",
    "admissions",
    "billing",
    "discharges",
    "reports",
    "users",
    "settings",
    "appointments",
    "dashboard",
  ]) {
    const link = page.locator(`nav a[href="/${path}"]`);
    await link.click();
    await expect(page).toHaveURL(new RegExp("/" + path + "$"));
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main h1")).toBeVisible();
  }
  await page.getByRole("link", { name: "System status" }).click();
  await expect(page.getByText("All systems operational")).toBeVisible();
});

test("preview detail drawer, pagination, status and ward selection", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await page.getByLabel("Select ward").selectOption("Intensive care");
  await expect(page.getByRole("img", { name: "50% occupied" })).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("6–10 of 12")).toBeVisible();
  await page.getByRole("button", { name: "Previous page" }).click();
  await page.getByLabel("Filter by status").selectOption("Checked in");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  const button = page.getByRole("button", { name: "View Arjun Mehta" });
  await button.click();
  await expect(page.getByRole("dialog")).toContainText("General Medicine");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
});

test("filters, tabs, reset confirmation and feedback", async ({ page }) => {
  await page.goto("/appointments");
  await page.getByRole("tab", { name: "Active visits" }).click();
  await expect(page.getByText("1–5 of 10")).toBeVisible();
  await page.getByLabel("From time").fill("15:00");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByLabel("Search schedule").fill("Anjali");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("Date", { exact: true }).fill("2001-01-01");
  await expect(page.getByText("No appointments found")).toBeVisible();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Search schedule")).toHaveValue("Anjali");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.getByText("Schedule filters cleared")).toBeVisible();
  await expect(page.getByText("1–5 of 12")).toBeVisible();
});

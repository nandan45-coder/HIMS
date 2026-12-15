import { test, expect } from "@playwright/test";
import { credentials, signIn } from "./login.js";

test("login validation, session restore, role restrictions and sign out", async ({
  page,
}) => {
  await page.goto("/users");
  await expect(page).toHaveURL(/login$/);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("valid work email");
  const { email, password } = credentials("reception");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("incorrect");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/dashboard$/);
  await page.reload();
  await expect(page.getByRole("link", { name: "Patients" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Users", exact: true }),
  ).toHaveCount(0);
  await page.goto("/users");
  await expect(page).toHaveURL(/dashboard$/);
  await page.getByRole("button", { name: /User menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/login$/);
  await page.goto("/appointments");
  await expect(page).toHaveURL(/login$/);
});
test("doctor sees assigned lists without the general schedule", async ({
  page,
}) => {
  await signIn(page, "doctor");
  await page.goto("/appointments");
  await expect(
    page.getByRole("heading", { name: "My appointments" }),
  ).toBeVisible();
  await expect(page.getByText("Priya Sharma")).toHaveCount(0);
  await page.goto("/consultations");
  await expect(
    page.getByRole("heading", { name: "My consultations" }),
  ).toBeVisible();
});
test("admin manages staff from a mobile screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/users");
  await page.getByLabel("Filter roles").selectOption("RECEPTION");
  await page.getByRole("button", { name: "Manage Leela Nair" }).click();
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByLabel("Your administrator password")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add user" }).click();
  await page.getByLabel("Full name").fill("Demo User");
  await page.getByLabel("Work email").fill("reception@demo.invalid");
  await page.getByRole("dialog").getByLabel("Role").selectOption("NURSE");
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByRole("alert")).toContainText("already");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

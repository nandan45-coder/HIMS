import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { Client } from "pg";
import { test, expect } from "@playwright/test";
import { signIn } from "./login.js";

async function removeFixture(name: string) {
  const client = new Client({
    host: "127.0.0.1",
    port: 5433,
    database: "hims",
    user: "hims",
    password: parseEnv(readFileSync(".env", "utf8")).POSTGRES_PASSWORD,
  });
  await client.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      `SELECT id FROM "Doctor" WHERE name=$1 AND phone='2025550192' AND "hospitalId"=(SELECT id FROM "Hospital" WHERE slug='demo')`,
      [name],
    );
    for (const { id } of found.rows) {
      await client.query(
        `DELETE FROM "AuditLog" WHERE ("entityType"='Doctor' AND "entityId"=$1) OR ("entityType"='Appointment' AND "entityId" IN (SELECT id FROM "Appointment" WHERE "doctorId"=$1 AND reason=$2))`,
        [id, name],
      );
      await client.query(
        'DELETE FROM "Appointment" WHERE "doctorId"=$1 AND reason=$2',
        [id, name],
      );
      await client.query('DELETE FROM "Doctor" WHERE id=$1', [id]);
    }
    await client.query("COMMIT");
  } finally {
    await client.end();
  }
}
test("doctor profile, patient booking, cancellation, rebooking, completion and deactivation", async ({
  page,
}) => {
  test.setTimeout(90000);
  const name = "Dr. Browser " + randomUUID();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const date = new Date(Date.now() + 7 * 86400000);
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  const day = date.toISOString().slice(0, 10);
  await signIn(page);
  await page.goto("/doctors");
  await button("Add doctor").click();
  await dialog.getByLabel("Doctor name").fill(name);
  await dialog.getByLabel("Department").fill("Test department");
  await dialog.getByLabel("Specialty").fill("Sample specialty");
  await dialog.getByLabel("Phone").fill("2025550192");
  async function find() {
    await page.getByLabel("Search doctors").fill(name);
    await expect(
      page.locator("main h2").filter({ hasText: name }),
    ).toBeVisible();
  }
  async function transition(action: string, label: string) {
    await button(action).click();
    await page
      .getByRole("dialog", { name: action + "?" })
      .getByRole("button", { name: action, exact: true })
      .click();
    await expect(
      page
        .getByRole("dialog", { name: "Appointment details" })
        .getByText(label, { exact: true }),
    ).toBeVisible();
  }
  try {
    await dialog.getByRole("button", { name: "Add doctor" }).click();
    await expect(dialog).toHaveCount(0);
    await find();
    await button("View profile").click();
    await button("Edit doctor").click();
    await dialog.getByLabel("Specialty").fill("Updated specialty");
    await button("Save changes").click();
    await expect(dialog).toHaveCount(0);
    await find();
    await expect(page.locator("main")).toContainText("Updated specialty");
    await page.getByRole("link", { name: "Schedule", exact: true }).click();
    await expect(
      page.getByLabel("Filter by doctor").locator("option:checked"),
    ).toHaveText(name);
    for (let i = 0; i < 2; i++) {
      await button("Book appointment").click();
      await dialog.getByLabel("Existing patient").fill("DEMO-001");
      await dialog.getByRole("button", { name: /DEMO-001/ }).click();
      if (i === 1) {
        await dialog.getByLabel("Department").selectOption("Test department");
        await dialog.getByLabel("Doctor").selectOption({ label: name });
      }
      await dialog.getByLabel("Appointment date").fill(day);
      await button("09:00").click();
      await dialog.getByLabel("Reason for visit").fill(name);
      await button("Book at 09:00").click();
      await expect(
        page.getByRole("dialog", { name: "Appointment details" }),
      ).toContainText("Booked");
      if (i === 0) {
        await transition("Cancel appointment", "Cancelled");
        await button("Close").click();
        await page.reload();
        await expect(page.getByLabel("Date", { exact: true })).toHaveValue(day);
        await expect(page.locator("tbody")).toContainText("Cancelled");
      }
    }
    await transition("Confirm visit", "Confirmed");
    await transition("Check in", "Checked in");
    await transition("Complete visit", "Completed");
    await dialog.getByRole("link", { name: "DEMO-001" }).click();
    await page.getByRole("tab", { name: "Appointments" }).click();
    await expect(page.getByRole("tabpanel")).toContainText(name);
    await page.goto("/doctors");
    await find();
    await button("View profile").click();
    await button("Deactivate").click();
    await button("Deactivate doctor").click();
    await expect(dialog).toHaveCount(0);
    await page.getByLabel("Doctor status").selectOption("inactive");
    await find();
  } finally {
    await removeFixture(name);
  }
});
test("Reception starts a booking from the existing patient on mobile but cannot edit doctors", async ({
  page,
}) => {
  await signIn(page, "reception");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/doctors");
  await expect(
    page.getByRole("button", { name: "View profile" }).first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add doctor" })).toHaveCount(0);
  await page.goto("/patients");
  await page.getByLabel("Search patients").fill("DEMO-001");
  await page.locator("tbody a").filter({ hasText: "DEMO-001" }).click();
  await page.getByRole("link", { name: "Book appointment" }).click();
  await expect(page.getByRole("dialog")).toContainText("DEMO-001");
  await expect(
    page.getByRole("dialog").getByLabel("Existing patient"),
  ).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
});

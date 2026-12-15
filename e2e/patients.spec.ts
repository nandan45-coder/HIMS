import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { Client } from "pg";
import { expect, test } from "@playwright/test";
import { signIn } from "./login.js";

// Delete only the randomized fictional record created by this run on the local demo server.
async function cleanup(name: string) {
  const env = parseEnv(readFileSync(".env", "utf8"));
  const client = new Client({
    host: "127.0.0.1",
    port: 5433,
    database: "hims",
    user: "hims",
    password: env.POSTGRES_PASSWORD,
  });
  await client.connect();
  try {
    await client.query(
      `WITH removed AS (
 DELETE FROM "Patient" WHERE "fullName"=$1 AND "phone"=$2 AND "hospitalId"=(SELECT id FROM "Hospital" WHERE slug='demo') RETURNING id
 ) DELETE FROM "AuditLog" WHERE "entityType"='Patient' AND "entityId" IN (SELECT id FROM removed)`,
      [name, "+12025550175"],
    );
  } finally {
    await client.end();
  }
}
test("register, edit, find, archive and restore a patient", async ({
  page,
}) => {
  const name = "Browser Demo " + randomUUID();
  await signIn(page);
  await page.goto("/patients");
  const dialog = page.getByRole("dialog");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Register patient").click();
  const submit = dialog.getByRole("button", { name: "Register patient" });
  await submit.click();
  await expect(
    dialog.getByText("Enter at least two characters."),
  ).toBeVisible();
  await dialog.getByLabel("Full name").fill(name);
  await dialog.getByLabel("Date of birth").fill("2001-02-03");
  await dialog.getByLabel("Gender").selectOption("Female");
  await dialog.getByLabel(/^Phone/).fill("12");
  await submit.click();
  await expect(dialog.getByText(/7–15 digits/)).toBeVisible();
  await dialog.getByLabel(/^Phone/).fill("+1 202 555 0175");
  try {
    await submit.click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    const uhid = await page.getByText(/^PAT-\d+$/).innerText();
    await page.getByRole("tab", { name: "Discharge history" }).click();
    await expect(page.getByText("No discharges yet")).toBeVisible();
    await button("Edit patient").click();
    await dialog.getByLabel("Address").fill("101 Example Street");
    await button("Save changes").click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("101 Example Street")).toBeVisible();
    await page.getByRole("link", { name: "Back to patients" }).click();
    await page.getByLabel("Search patients").fill(uhid);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await page.getByRole("link", { name: new RegExp("^" + name) }).click();
    await button("Archive").click();
    await button("Cancel").click();
    await button("Archive").click();
    await button("Archive patient").click();
    await expect(button("Restore")).toBeVisible();
    await expect(button("Edit patient")).toHaveCount(0);
    await page.getByRole("link", { name: "Back to patients" }).click();
    await expect(page.getByText("No patients found")).toBeVisible();
    await page.getByLabel("Patient status").selectOption("archived");
    await page.getByRole("link", { name: new RegExp("^" + name) }).click();
    await button("Restore").click();
    await button("Restore patient").click();
    await expect(button("Edit patient")).toBeVisible();
  } finally {
    await cleanup(name);
  }
});
test("Reception can search on mobile and cannot access restricted history", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, "reception");
  await page.goto("/patients");
  await page.getByLabel("Patient status").selectOption("all");
  await page.getByLabel("Search patients").fill("DEMO-001");
  await page.locator("tbody a").filter({ hasText: "DEMO-001" }).click();
  await page.getByRole("tab", { name: "Consultations" }).click();
  await expect(page.getByText("Restricted history")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Archive|Restore/ }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
});

import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { signIn } from "./login.js";

test("admit an existing patient, allocate as nurse and retain the assignment in history", async ({
  page,
}) => {
  test.setTimeout(80000);
  const db = new Client({
    host: "127.0.0.1",
    port: 5433,
    database: "hims",
    user: "hims",
    password: parseEnv(readFileSync(".env", "utf8")).POSTGRES_PASSWORD,
  });
  const id = randomUUID(),
    token = id.slice(0, 8).toUpperCase(),
    uhid = "IPD-" + token;
  const initial = "Demo " + id,
    ward = "Test " + id,
    bed = "B-" + token;
  const dialog = page.getByRole("dialog");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const submit = async (name: string) => {
    await dialog.getByRole("button", { name, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  const card = (name: string) =>
    page
      .locator("main section")
      .filter({ has: page.getByRole("heading", { name, exact: true }) })
      .last();
  await db.connect();
  try {
    const created = await db.query(
      `INSERT INTO "Patient"(id,"hospitalId",uhid,"updatedAt","fullName","dateOfBirth",gender,phone)
      SELECT $1,id,$2,now(),'Fictional Inpatient','2000-01-01','Other','2025550150' FROM "Hospital" WHERE slug='demo'`,
      [id, uhid],
    );
    expect(created.rowCount).toBe(1);
    await signIn(page);
    await page.goto("/admissions");
    await page.getByRole("tab", { name: "Wards" }).click();
    await button("Add ward").click();
    await dialog.getByLabel("Ward name").fill(initial);
    await submit("Add ward");
    await card(initial).getByText("Edit ward").click();
    await dialog.getByLabel("Ward name").fill(ward);
    await submit("Save changes");
    await card(ward).getByText("Deactivate").click();
    await submit("Deactivate ward");
    await card(ward).getByText("Reactivate").click();
    await submit("Reactivate ward");
    await card(ward).getByText("Add bed").click();
    await dialog.getByLabel("Bed number").fill(bed);
    await dialog.getByLabel("Bed type").fill("Standard");
    await dialog.getByLabel("Initial status").selectOption("CLEANING");
    await submit("Add bed");
    await page.getByRole("tab", { name: "Bed board" }).click();
    await expect(card(bed)).toContainText("Cleaning");
    await card(bed).getByText("Change status").click();
    await dialog.getByLabel("New status").selectOption("AVAILABLE");
    await submit("Confirm status");
    await expect(card(bed)).toContainText("Available");
    await button("Admit patient").click();
    await dialog.getByLabel("Existing patient").fill(uhid);
    await dialog.getByRole("button", { name: new RegExp(uhid) }).click();
    await dialog.getByLabel("Department").selectOption({ label: "Outpatient" });
    await dialog
      .getByLabel("Attending doctor")
      .selectOption({ label: "Dr. Arun Example (Demo)" });
    await dialog
      .getByLabel("Admission reason")
      .fill("Fictional admission test");
    await button("Confirm admission").click();
    await expect(dialog).toContainText("Awaiting bed");
    await dialog
      .getByLabel("Available bed")
      .selectOption({ label: ward + " · " + bed + " · Standard" });
    await expect(button("Confirm allocation")).toBeEnabled();
    await page.keyboard.press("Escape");
    await page.getByLabel("Bed assignment").selectOption("waiting");
    await expect(page.getByRole("row").filter({ hasText: uhid })).toContainText(
      "Awaiting bed",
    );
    await signIn(page, "nurse");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/admissions");
    await page.getByLabel("Search beds").fill(bed);
    await expect(card(bed)).toContainText("Available");
    await expect(button("Admit patient")).toHaveCount(0);
    await expect(button("Add bed")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
    await card(bed).getByText("Allocate bed").click();
    await dialog.getByLabel("Patients awaiting a bed").fill(uhid);
    await dialog.getByRole("radio", { name: new RegExp(uhid) }).check();
    await submit("Confirm allocation");
    await page.reload();
    await expect(card(bed)).toContainText("Occupied");
    await expect(card(bed)).toContainText(uhid);
    await expect(card(bed).getByText("Change status")).toHaveCount(0);
    await card(bed).getByText("Admission details").click();
    await expect(dialog).toContainText("Fictional admission test");
    await expect(dialog).toContainText(ward);
    await signIn(page);
    await page.goto("/patients?patient=" + id);
    await page.getByRole("tab", { name: "Admissions", exact: true }).click();
    const history = page.getByRole("tabpanel", { name: "Admissions" });
    await expect(history).toContainText(ward + " · " + bed);
    await expect(history).toContainText("Allocated");
  } finally {
    try {
      await db.query("BEGIN");
      const ids = await db.query<{ id: string }>(
        `SELECT w.id FROM "Ward" w JOIN "Hospital" h ON h.id=w."hospitalId"
        WHERE h.slug='demo' AND w.name IN ($1,$2)`,
        [initial, ward],
      );
      const wardIds = ids.rows.map((w) => w.id);
      await db.query(
        `DELETE FROM "AuditLog" WHERE "entityId" IN (
        SELECT id FROM "Admission" WHERE "patientId"=$1 UNION SELECT id FROM "Bed" WHERE "wardId"=ANY($2::uuid[])
        UNION SELECT unnest($2::uuid[]))`,
        [id, wardIds],
      );
      await db.query('DELETE FROM "Admission" WHERE "patientId"=$1', [id]);
      await db.query('DELETE FROM "Patient" WHERE id=$1', [id]);
      await db.query('DELETE FROM "Bed" WHERE "wardId"=ANY($1::uuid[])', [
        wardIds,
      ]);
      await db.query('DELETE FROM "Ward" WHERE id=ANY($1::uuid[])', [wardIds]);
      await db.query("COMMIT");
    } finally {
      await db.end();
    }
  }
});

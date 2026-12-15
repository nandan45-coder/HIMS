import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { signIn } from "./login.js";

test("assigned doctor saves and reopens a draft, completes it and prints just the summary", async ({
  page,
}) => {
  test.setTimeout(75000);
  const client = new Client({
    host: "127.0.0.1",
    port: 5433,
    database: "hims",
    user: "hims",
    password: parseEnv(readFileSync(".env", "utf8")).POSTGRES_PASSWORD,
  });
  const id = randomUUID(),
    reason = "Fictional visit " + id;
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await client.connect();
  try {
    const created = await client.query(
      `INSERT INTO "Appointment" (id,"hospitalId","doctorId","patientId","updatedAt","startsAt","endsAt",reason,status,department)
 SELECT $1,h.id,d.id,p.id,now(),now()-interval '25 years',now()-interval '25 years'+interval '15 minutes',$2,'CHECKED_IN',d.department
 FROM "Hospital" h JOIN "Doctor" d ON d."hospitalId"=h.id JOIN "User" u ON d."userId"=u.id JOIN "Patient" p ON p."hospitalId"=h.id WHERE h.slug='demo' AND u.email='doctor@demo.invalid' AND p.uhid='DEMO-001'`,
      [id, reason],
    );
    expect(created.rowCount).toBe(1);
    await signIn(page, "doctor");
    await page.goto("/consultations");
    const row = page
      .locator("tr")
      .filter({ has: page.locator('a[href*="' + id + '"]') });
    await row.getByRole("link", { name: "Start consultation" }).click();
    await expect(page.getByText(reason)).toBeVisible();
    await page.getByLabel("Symptoms").fill("Fictional test description");
    await page.getByRole("link", { name: "Back to consultations" }).click();
    await expect(
      page.getByRole("dialog", { name: "Discard unsaved changes?" }),
    ).toBeVisible();
    await button("Cancel").click();
    await button("Add item").click();
    await page.getByLabel("Item name").fill("Demo item");
    await button("Save draft").click();
    await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Symptoms")).toHaveValue(
      "Fictional test description",
    );
    await page.getByRole("link", { name: "Back to consultations" }).click();
    await page.getByRole("tab", { name: "Drafts" }).click();
    await row.getByRole("link", { name: "Resume draft" }).click();
    await expect(page.getByLabel("Item name")).toHaveValue("Demo item");
    await page.getByLabel("Diagnosis").fill("Fictional test entry");
    await page.getByLabel("Clinical notes").fill("Fictional example notes");
    await page.getByLabel("Advice").fill("Test text only");
    await button("Complete visit").click();
    await expect(
      page.getByText("Enter the instructions for this item."),
    ).toBeVisible();
    await page
      .getByLabel("Instructions")
      .fill("Fictional example instructions");
    await page.setViewportSize({ width: 375, height: 812 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
    await button("Complete visit").click();
    await button("Save and complete").click();
    await expect(button("Print summary")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("main")).toContainText(
      "Fictional example instructions",
    );
    await expect(button("Save draft")).toHaveCount(0);
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("#root")).toBeHidden();
    const summary = page.locator(".consult-print");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("DEMO-001");
    await expect(summary).toContainText("Fictional demo data");
    await expect(summary).toContainText("Created by Dr. Arun Example");
    await expect(summary).toContainText("Fictional example notes");
    await page.emulateMedia({ media: "screen" });
    await page.getByRole("link", { name: "Back to consultations" }).click();
    await page.getByRole("tab", { name: "Completed" }).click();
    await expect(row).toContainText("DEMO-001");
  } finally {
    await client.query(
      `DELETE FROM "AuditLog" WHERE "entityId" IN (SELECT id FROM "Consultation" WHERE "appointmentId"=$1) OR "entityId"=$1`,
      [id],
    );
    await client.query('DELETE FROM "Consultation" WHERE "appointmentId"=$1', [
      id,
    ]);
    await client.query('DELETE FROM "Appointment" WHERE id=$1 AND reason=$2', [
      id,
      reason,
    ]);
    await client.end();
  }
});

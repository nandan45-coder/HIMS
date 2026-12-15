import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { Client } from "pg";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QRCodeSVG } from "qrcode.react";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { signIn } from "./login.js";

async function staticCode(page: Page, upi: string) {
  const svg = renderToStaticMarkup(
    createElement(QRCodeSVG, {
      xmlns: "http://www.w3.org/2000/svg",
      value: "upi://pay?pa=" + encodeURIComponent(upi) + "&pn=Test&cu=INR",
      marginSize: 4,
      size: 320,
    }),
  );
  const image = await page.evaluate(async (svg) => {
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 320;
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return canvas.toDataURL().split(",")[1];
  }, svg);
  return {
    name: "demo.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  };
}

test("configure a fictional QR, issue an invoice, submit via Reception and verify a partial receipt", async ({
  page,
}) => {
  test.setTimeout(120000);
  const db = new Client({
    host: "127.0.0.1",
    port: 5433,
    user: "hims",
    database: "hims",
    password: parseEnv(readFileSync(".env", "utf8")).POSTGRES_PASSWORD,
  });
  const id = randomUUID(),
    token = id.slice(0, 8).toUpperCase(),
    uhid = "TEST-" + token,
    utr = "TESTPAY" + token;
  const upi = "test" + token + "@invalid";
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await db.connect();
  try {
    const setup = await db.query(
      `INSERT INTO "Patient"(id,"hospitalId",uhid,"updatedAt","fullName","dateOfBirth",gender,phone)
 SELECT $1,id,$2,now(),'Fictional Billing Patient','2000-01-01','Other','2025550150' FROM "Hospital" WHERE slug='demo'`,
      [id, uhid],
    );
    expect(setup.rowCount).toBe(1);
    const blank =
      (
        await db.query(
          `SELECT id FROM "Hospital" WHERE slug='demo' AND "upiId" IS NULL AND "payeeName" IS NULL AND "qrImage" IS NULL AND "chargeRates" IS NULL`,
        )
      ).rowCount === 1;
    await signIn(page);
    await page.goto("/settings");
    const qr = await staticCode(page, upi);
    if (blank) {
      await page.getByLabel("Hospital UPI ID").fill("different@invalid");
      await page.getByLabel("Payee display name").fill("Fictional Test Payee");
      await page.getByLabel("Static UPI QR").setInputFiles(qr);
      await button("Save settings").click();
      await expect(
        page.getByText(/Upload a readable static UPI QR/),
      ).toBeVisible();
      await page.getByLabel("Hospital UPI ID").fill(upi);
      await button("Save settings").click();
      await expect(page.getByAltText("Saved hospital UPI QR")).toBeVisible();
    }
    await signIn(page, "billing");
    await page.goto("/billing");
    await page.getByRole("link", { name: "New invoice" }).click();
    await page.getByLabel("Existing patient").fill(uhid);
    await page.getByRole("button", { name: new RegExp(uhid) }).click();
    await page.getByLabel("Rate (₹)").fill("100");
    await button("Add charge").click();
    await page.getByLabel("Category").last().selectOption("LAB");
    await page.getByLabel("Rate (₹)").last().fill("50");
    await page.getByLabel("Discount (₹)").fill("10");
    await page.getByLabel("Tax after discount").fill("5");
    await button("Issue invoice").click();
    await expect(button("Submit transfer")).toBeVisible();
    const url = page.url();
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("#root")).toBeHidden();
    await expect(page.locator(".billing-print")).toContainText("₹147.00");
    await page.emulateMedia({ media: "screen" });
    await signIn(page, "reception");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(url);
    await expect(button("Submit transfer")).toBeVisible();
    if (blank) {
      const code = page.getByRole("img", {
        name: "UPI QR for outstanding balance",
      });
      await expect(code).toBeVisible();
      const { data, width, height } = PNG.sync.read(
        await code.screenshot({ animations: "disabled" }),
      );
      const decoded = jsQR.default(new Uint8ClampedArray(data), width, height);
      expect(decoded).toBeTruthy();
      const fields = new URL(decoded!.data).searchParams;
      expect(fields.get("pa")).toBe(upi);
      expect(fields.get("am")).toBe("147.00");
      expect(fields.get("pn")).toBe("Fictional Test Payee");
      expect(fields.get("tn")).toMatch(/^Invoice INV-/);
      await button("Show hospital QR").click();
      await expect(page.getByAltText("Hospital UPI QR")).toBeVisible();
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
    await button("Submit transfer").click();
    await page.getByLabel("UTR / transaction reference").fill(utr);
    await page.getByLabel("Claimed amount").fill("47");
    await page.getByLabel("Transfer screenshot").setInputFiles(qr);
    await button("Send for verification").click();
    await expect(
      page.getByText("Verification required", { exact: true }),
    ).toBeVisible();
    await expect(button("Approve transfer")).toHaveCount(0);
    await signIn(page, "billing");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/billing");
    await page.getByRole("tab", { name: "Verification queue" }).click();
    await page.getByLabel("Search transfers").fill(utr);
    await page
      .getByRole("row")
      .filter({ hasText: utr })
      .getByRole("link", { name: "Review" })
      .click();
    await button("View screenshot").click();
    await expect(
      page.getByAltText("Submitted transfer screenshot"),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: /I compared/ }).check();
    await page
      .getByLabel("Decision reason")
      .fill("Matched fictional statement");
    await button("Approve transfer").click();
    await page.getByRole("link", { name: "View receipt" }).click();
    await expect(
      page.getByRole("heading", { name: "Payment receipt" }),
    ).toBeVisible();
    await page.reload();
    await page.emulateMedia({ media: "print" });
    const receipt = page.locator(".billing-print");
    await expect(receipt).toContainText(utr);
    await expect(receipt).toContainText("₹47.00");
    await expect(receipt).toContainText("₹100.00");
    await expect(receipt).toContainText("RCT-");
  } finally {
    try {
      await db.query("BEGIN");
      await db.query(
        `DELETE FROM "AuditLog" WHERE "entityId" IN (SELECT id FROM "Bill" WHERE "patientId"=$1 UNION SELECT p.id FROM "Payment" p JOIN "Bill" b ON p."billId"=b.id WHERE b."patientId"=$1)`,
        [id],
      );
      for (const table of ["Payment", "BillItem"])
        await db.query(
          'DELETE FROM "' +
            table +
            '" WHERE "billId" IN (SELECT id FROM "Bill" WHERE "patientId"=$1)',
          [id],
        );
      await db.query('DELETE FROM "Bill" WHERE "patientId"=$1', [id]);
      await db.query('DELETE FROM "Patient" WHERE id=$1', [id]);
      await db.query(
        `UPDATE "Hospital" SET "upiId"=NULL,"payeeName"=NULL,"qrImage"=NULL,"chargeRates"=NULL WHERE slug='demo' AND "upiId"=$1 AND "payeeName"='Fictional Test Payee'`,
        [upi],
      );
      await db.query("COMMIT");
    } finally {
      await db.end();
    }
  }
});

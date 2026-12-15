import { randomUUID } from "node:crypto";
import { it, expect, vi } from "vitest";
import { PNG } from "pngjs";
import { db } from "../src/db.js";
import { api, headers, hospitalId, other } from "./tenant.js";
import {
  invoice,
  billPage,
  historyPage,
  sampleRates,
  upiIntent,
} from "../../shared/billing.js";
vi.hoisted(() => vi.stubEnv("HOSPITAL_SLUG", crypto.randomUUID()));
const root = "/api/v1/billing",
  bills = root + "/bills",
  payments = root + "/payments";
const line = {
  type: "LAB",
  quantity: 2,
  description: "Fictional test charge",
  unitPrice: "50.00",
};
async function person(tenant = hospitalId) {
  return db.patient.create({
    data: {
      hospitalId: tenant,
      uhid: randomUUID(),
      dateOfBirth: new Date("1990-01-01"),
      fullName: "Fictional patient",
      phone: "2025550111",
      gender: "Other",
    },
  });
}
const issue = (patientId: string, changes: object = {}) =>
  api
    .post(bills)
    .set(headers("BILLING"))
    .send({
      patientId,
      admissionId: null,
      items: [line],
      discount: "0",
      taxRate: "0",
      ...changes,
    });
async function createBill() {
  return (await issue((await person()).id).expect(201)).body.data.id as string;
}
async function read(id: string) {
  return invoice.parse(
    (
      await api
        .get(bills + "/" + id)
        .set(headers())
        .expect(200)
    ).body.data,
  );
}
const reference = () => randomUUID().replaceAll("-", "");
const submit = (
  id: string,
  amount: string,
  utr = reference(),
  changes: object = {},
) =>
  api
    .post(bills + "/" + id + "/payments")
    .set(headers("RECEPTION"))
    .send({ amount, reference: utr, paymentDate: "2026-01-01", ...changes });
const review = (id: string, action = "approve", changes: object = {}) =>
  api
    .patch(payments + "/" + id + "/review")
    .set(headers("BILLING"))
    .send({
      action,
      reason: "Checked fictional bank statement",
      checked: true,
      ...changes,
    });
it("calculates item prices and rounds tax once after the discount, with a matching active admission", async () => {
  const p = await person(),
    doctor = await db.doctor.create({
      data: {
        hospitalId,
        name: "Dr. Test",
        department: "Demo",
        specialty: "Demo",
      },
    });
  const a = await db.admission.create({
    data: {
      hospitalId,
      patientId: p.id,
      doctorId: doctor.id,
      department: "Demo",
      reason: "Test",
    },
  });
  await issue((await person()).id, { admissionId: a.id }).expect(409);
  const result = await issue(p.id, {
    admissionId: a.id,
    items: [line, { ...line, type: "BED", quantity: 3, unitPrice: "0.10" }],
    discount: "0.20",
    taxRate: "5.00",
  }).expect(201);
  const bill = await read(result.body.data.id);
  expect(bill).toMatchObject({
    subtotal: "100.30",
    discount: "0.20",
    tax: "5.01",
    total: "105.11",
    paid: "0.00",
    outstanding: "105.11",
    status: "UNPAID",
    admission: { id: a.id },
  });
  expect(bill.items.map((i) => i.amount)).toEqual(["100.00", "0.30"]);
  for (const changes of [
    { total: "1" },
    { taxRate: "101" },
    { discount: "100" },
    { items: [] },
    { items: [{ ...line, unitPrice: "0.001" }] },
    { items: [{ ...line, unitPrice: "abc" }] },
    { items: [{ ...line, unitPrice: "9999999999.99" }] },
    { items: [{ ...line, quantity: 0 }] },
  ])
    await issue(p.id, changes).expect(400);
});
it("keeps claims out of accounting, records partial receipts and rejects overpayment", async () => {
  const id = await createBill(),
    utr = reference();
  await submit(id, "101.00").expect(409);
  await submit(id, "0").expect(400);
  await submit(id, "1", reference(), { paymentDate: "2999-01-01" }).expect(400);
  await submit(id, "2", reference(), { status: "VERIFIED" }).expect(400);
  const claim = (await submit(id, "35.75", utr).expect(201)).body.data;
  expect(claim.status).toBe("VERIFICATION_REQUIRED");
  expect(await read(id)).toMatchObject({
    pending: 1,
    paid: "0.00",
    outstanding: "100.00",
    status: "UNPAID",
  });
  const queue = historyPage.parse(
    (
      await api
        .get(payments)
        .query({ status: "VERIFICATION_REQUIRED", q: utr })
        .set(headers())
        .expect(200)
    ).body.data,
  );
  expect(queue.rows[0]?.bill.id).toBe(id);
  await review(claim.id, "approve", { checked: false }).expect(400);
  const receipt = (await review(claim.id).expect(200)).body.data.receiptNumber;
  expect(receipt).toMatch(/^RCT-/);
  expect(await read(id)).toMatchObject({
    pending: 0,
    status: "PARTIALLY_PAID",
    paid: "35.75",
    outstanding: "64.25",
  });
  await review(claim.id, "reject").expect(409);
  await submit(id, "64.26").expect(409);
  const final = (await submit(id, "64.25").expect(201)).body.data;
  await review(final.id).expect(200);
  const record = await read(id);
  expect(record).toMatchObject({
    paid: "100.00",
    status: "PAID",
    outstanding: "0.00",
  });
  expect(record.payments.find((p) => p.id === claim.id)).toMatchObject({
    receiptNumber: receipt,
    balanceAfter: "64.25",
    reviewer: { name: "BILLING" },
  });
  expect(record.payments[0]?.receiptNumber).not.toBe(receipt);
  const log = await db.auditLog.findFirstOrThrow({
    where: { hospitalId, entityId: claim.id, action: "PAYMENT_VERIFIED" },
  });
  expect(log.metadata).toMatchObject({
    amount: "35.75",
    reference: utr.toUpperCase(),
    status: "VERIFIED",
    reviewerId: log.actorId,
    reviewedAt: expect.any(String),
  });
  const list = billPage.parse(
    (
      await api
        .get(bills)
        .query({ status: "PAID", q: record.number })
        .set(headers())
    ).body.data,
  );
  expect(list.rows[0]?.id).toBe(id);
  await submit(id, "0.01").expect(409);
});
it("allows one concurrent UTR per hospital even across bills and rejects without credit", async () => {
  const id = await createBill(),
    otherId = await createBill(),
    utr = reference();
  const attempts = await Promise.all([
    submit(id, "25", utr),
    submit(otherId, "25", " " + utr.toUpperCase() + " "),
  ]);
  expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
  const claim = attempts.find((r) => r.status === 201)!.body.data;
  await review(claim.id, "reject", { reason: " " }).expect(400);
  await review(claim.id, "reject").expect(200);
  await review(claim.id).expect(409);
  await submit(id, "10", utr).expect(409);
  const bill = await read(attempts[0]!.status === 201 ? id : otherId);
  expect(bill).toMatchObject({
    paid: "0.00",
    status: "UNPAID",
    outstanding: "100.00",
    payments: [
      {
        status: "REJECTED",
        receiptNumber: null,
        reviewReason: "Checked fictional bank statement",
      },
    ],
  });
});
it("serializes competing approvals and repeated decisions", async () => {
  const id = await createBill();
  const first = (await submit(id, "70").expect(201)).body.data.id,
    second = (await submit(id, "70").expect(201)).body.data.id;
  const results = await Promise.all([
    review(first),
    review(first),
    review(second),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  const record = await read(id);
  expect(record.paid).toBe("70.00");
  expect(record.payments.filter((p) => p.receiptNumber)).toHaveLength(1);
  expect(
    await db.auditLog.count({
      where: {
        hospitalId,
        entityId: { in: [first, second] },
        action: "PAYMENT_VERIFIED",
      },
    }),
  ).toBe(1);
});
it("limits submission and private proof access and isolates hospital data", async () => {
  const p = await person(other);
  await issue(p.id).expect(404);
  const foreign = await db.bill.create({
    data: { hospitalId: other, patientId: p.id, number: "FOREIGN", total: 100 },
  });
  await api
    .get(bills + "/" + foreign.id)
    .set(headers())
    .expect(404);
  await submit(foreign.id, "5").expect(404);
  const ref = reference();
  const transfer = await db.payment.create({
    data: {
      hospitalId: other,
      billId: foreign.id,
      amount: 5,
      mode: "UPI",
      reference: ref.toUpperCase(),
    },
  });
  await review(transfer.id).expect(404);
  await api.get(bills).set(headers("NURSE")).expect(403);
  await api.post(bills).set(headers("RECEPTION")).send({}).expect(403);
  await api.get(payments).set(headers("RECEPTION")).expect(403);
  const id = await createBill();
  await submit(id, "5", ref, {
    attachment: "data:image/png;base64,ZmFrZQ==",
  }).expect(400);
  const proof =
    "data:image/png;base64," +
    PNG.sync
      .write(new PNG({ width: 6, height: 6, fill: true }))
      .toString("base64");
  const claim = (await submit(id, "5", ref, { attachment: proof }).expect(201))
    .body.data;
  const path = payments + "/" + claim.id;
  await api
    .patch(path + "/review")
    .set(headers("RECEPTION"))
    .send({})
    .expect(403);
  await api
    .get(path + "/attachment")
    .set(headers("RECEPTION"))
    .expect(403);
  expect(
    (
      await api
        .get(path + "/attachment")
        .set(headers("BILLING"))
        .expect(200)
    ).body.data,
  ).toMatch(/^data:image/);
  expect(
    (await api.get(bills + "/" + id).set(headers("RECEPTION"))).text,
  ).not.toContain("base64");
});
it("limits settings to the current hospital and encodes an amount-specific intent", async () => {
  const path = root + "/settings",
    data = {
      upiId: "fictional@invalid",
      payeeName: "Test & Demo",
      qrImage: null,
      chargeRates: { ...sampleRates, BED: "123.45" },
    };
  await api.patch(path).set(headers("BILLING")).send(data).expect(403);
  await api
    .patch(path)
    .set(headers())
    .send({ ...data, hospitalId: other })
    .expect(400);
  await api
    .patch(path)
    .set(headers())
    .send({ ...data, qrImage: "data:image/png;base64,YQ==" })
    .expect(400);
  await api.patch(path).set(headers()).send(data).expect(200);
  expect((await api.get(path).set(headers("BILLING"))).body.data).toMatchObject(
    data,
  );
  expect(
    (await db.hospital.findUniqueOrThrow({ where: { id: other } })).upiId,
  ).toBeNull();
  const uri = new URL(upiIntent(data.upiId, data.payeeName, "35.75", "INV-1"));
  expect(Object.fromEntries(uri.searchParams)).toEqual({
    pa: data.upiId,
    pn: data.payeeName,
    tr: "INV-1",
    tn: "Invoice INV-1",
    am: "35.75",
    cu: "INR",
  });
});

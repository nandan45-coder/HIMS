import { Router, json } from "express";
import { z } from "zod";
import { db } from "../../db.js";
import {
  protectRequests,
  authenticate,
  authorize,
  fail,
} from "../auth/access.js";
import { audit, issue, respond, paging, search } from "../opd/common.js";
import {
  settingsInput,
  sampleRates,
  invoiceInput,
  calculate,
  accounts,
  reviews,
} from "../../../../shared/billing.js";
import { cleanImage } from "./images.js";
import {
  summary,
  patient,
  admission,
  hospital,
  transfer,
  billView,
  paymentView,
} from "./records.js";
import { paymentRoutes } from "./payments.js";

export const billingRouter = Router();
const manage = authorize("billing.manage");
billingRouter.use(
  protectRequests,
  authenticate,
  authorize("billing.manage", "billing.submit"),
  json({ limit: "750kb" }),
);
billingRouter.param("id", (_req, res, next, id) => {
  if (!z.uuid().safeParse(id).success)
    return fail(res, 400, "INVALID_ID", "Invalid record ID.");
  next();
});
billingRouter.get("/settings", manage, async (req, res) => {
  const data = await db.hospital.findUniqueOrThrow({
    where: { id: req.identity!.user.hospitalId },
    select: { ...hospital, chargeRates: true },
  });
  res.json({ data: { ...data, chargeRates: data.chargeRates ?? sampleRates } });
});
billingRouter.patch(
  "/settings",
  authorize("settings.manage"),
  async (req, res) => {
    const input = settingsInput.safeParse(req.body);
    if (!input.success)
      return fail(res, 400, "INVALID_SETTINGS", input.error.issues[0]!.message);
    const user = req.identity!.user;
    const { qrImage, upiId, ...data } = input.data;
    const clean = qrImage ? cleanImage(qrImage, upiId!) : null;
    if (qrImage && !clean)
      return fail(
        res,
        400,
        "INVALID_QR",
        "Upload a readable static UPI QR matching this UPI ID, without a fixed amount.",
      );
    await db.$transaction(async (tx) => {
      await tx.hospital.update({
        where: { id: user.hospitalId },
        data: { ...data, upiId, qrImage: clean },
        select: { id: true },
      });
      await audit(
        tx,
        user,
        "Hospital",
        user.hospitalId,
        "BILLING_SETTINGS_UPDATED",
        { upiEnabled: !!upiId, customQr: !!clean },
      );
    });
    res.json({ data: { saved: true } });
  },
);
const lookup = z.strictObject({ q: search, id: z.uuid().optional() });
billingRouter.get("/patients", manage, async (req, res) => {
  const input = lookup.safeParse(req.query);
  if (!input.success)
    return fail(res, 400, "INVALID_FILTER", "Check the patient search.");
  const { id, q } = input.data;
  const hospitalId = req.identity!.user.hospitalId;
  const data = await db.patient.findMany({
    where: {
      hospitalId,
      archivedAt: null,
      id,
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { uhid: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      ...patient.select,
      admissions: {
        where: { hospitalId, status: "ADMITTED" },
        select: admission,
      },
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
    take: 6,
  });
  res.json({ data });
});
billingRouter.post("/bills", manage, async (req, res) => {
  const input = invoiceInput.safeParse(req.body);
  if (!input.success)
    return fail(res, 400, "INVALID_INVOICE", input.error.issues[0]!.message);
  const { patientId, admissionId, items, discount, taxRate } = input.data;
  const totals = calculate(items, discount, taxRate);
  if (!totals)
    return fail(
      res,
      400,
      "INVALID_TOTAL",
      "Check the discount and invoice amount. The total must be positive and within the supported range.",
    );
  const user = req.identity!.user,
    { hospitalId } = user;
  const result = await db.$transaction(async (tx) => {
    const patients =
      (await tx.$queryRaw`SELECT id FROM "Patient" WHERE id=${patientId}::uuid AND "hospitalId"=${hospitalId}::uuid AND "archivedAt" IS NULL FOR SHARE`) as unknown[];
    if (!patients.length)
      return issue(404, "NO_PATIENT", "Active patient not found.");
    if (admissionId) {
      const active =
        (await tx.$queryRaw`SELECT id FROM "Admission" WHERE id=${admissionId}::uuid AND "patientId"=${patientId}::uuid AND "hospitalId"=${hospitalId}::uuid AND status='ADMITTED' FOR UPDATE`) as unknown[];
      if (!active.length)
        return issue(
          409,
          "INVALID_ADMISSION",
          "Choose this patient's active admission.",
        );
    }
    const counter = await tx.hospital.update({
      where: { id: hospitalId },
      data: { lastInvoiceNumber: { increment: 1 } },
      select: { lastInvoiceNumber: true },
    });
    const number = "INV-" + String(counter.lastInvoiceNumber).padStart(7, "0");
    const record = await tx.bill.create({
      data: {
        hospitalId,
        patientId,
        admissionId,
        number,
        ...totals,
        discount,
        taxRate,
      },
      select: { id: true, number: true },
    });
    await tx.billItem.createMany({
      data: items.map((item, position) => ({
        ...item,
        position,
        hospitalId,
        billId: record.id,
      })),
    });
    await audit(tx, user, "Bill", record.id, "INVOICE_CREATED", {
      number,
      patientId,
      admissionId,
      total: totals.total,
    });
    return { data: record };
  });
  respond(res, result, 201);
});
const filters = z.strictObject({
  ...paging,
  q: search,
  status: z.enum([...accounts, "VERIFICATION_REQUIRED", "REJECTED"]).optional(),
});
billingRouter.get("/bills", async (req, res) => {
  const input = filters.safeParse(req.query);
  if (!input.success)
    return fail(res, 400, "INVALID_FILTER", "Check invoice filters.");
  const { page, size, q, status } = input.data;
  const { hospitalId } = req.identity!.user;
  const where = {
    hospitalId,
    ...(status === "VERIFICATION_REQUIRED" || status === "REJECTED"
      ? { payments: { some: { hospitalId, status } } }
      : { status }),
    ...(q
      ? {
          OR: [
            { number: { contains: q, mode: "insensitive" as const } },
            {
              patient: {
                fullName: { contains: q, mode: "insensitive" as const },
              },
            },
            {
              patient: { uhid: { contains: q, mode: "insensitive" as const } },
            },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.bill.count({ where }),
    db.bill.findMany({
      where,
      select: summary,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * size,
      take: size,
    }),
  ]);
  res.json({ data: { total, page, size, rows: rows.map(billView) } });
});
billingRouter.get("/bills/:id", async (req, res) => {
  const { hospitalId, role } = req.identity!.user;
  const r = await db.bill.findFirst({
    where: { hospitalId, id: req.params.id },
    select: {
      ...summary,
      hospital: { select: hospital },
      admission: { select: admission },
      subtotal: true,
      discount: true,
      taxRate: true,
      tax: true,
      items: {
        where: { hospitalId },
        select: {
          type: true,
          description: true,
          unitPrice: true,
          quantity: true,
        },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      },
      payments: {
        where: { hospitalId },
        select: transfer,
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!r) return fail(res, 404, "NO_BILL", "Invoice not found.");
  const { items, payments, subtotal, discount, tax, taxRate, ...rest } = r;
  res.json({
    data: {
      ...billView(rest),
      subtotal: subtotal.toFixed(2),
      discount: discount.toFixed(2),
      tax: tax.toFixed(2),
      taxRate: taxRate.toFixed(2),
      items: items.map((i) => ({
        ...i,
        unitPrice: i.unitPrice.toFixed(2),
        amount: i.unitPrice.times(i.quantity).toFixed(2),
      })),
      payments: payments.map((p) => ({
        ...paymentView(p),
        ...(role === "RECEPTION"
          ? { hasAttachment: false, reviewReason: null }
          : {}),
      })),
    },
  });
});
const historyFilters = z.strictObject({
  ...paging,
  q: search,
  status: z.enum(reviews).optional(),
});
billingRouter.get(
  "/payments",
  authorize("payments.verify"),
  async (req, res) => {
    const input = historyFilters.safeParse(req.query);
    if (!input.success)
      return fail(res, 400, "INVALID_FILTER", "Check payment filters.");
    const { hospitalId } = req.identity!.user;
    const { page, size, q, status } = input.data;
    const where = {
      hospitalId,
      status,
      ...(q
        ? {
            OR: [
              { reference: { contains: q, mode: "insensitive" as const } },
              {
                bill: { number: { contains: q, mode: "insensitive" as const } },
              },
              {
                bill: {
                  patient: {
                    uhid: { contains: q, mode: "insensitive" as const },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      db.payment.count({ where }),
      db.payment.findMany({
        where,
        select: {
          ...transfer,
          bill: { select: { id: true, number: true, patient } },
        },
        orderBy: [
          { createdAt: status === "VERIFICATION_REQUIRED" ? "asc" : "desc" },
          { id: "asc" },
        ],
        skip: (page - 1) * size,
        take: size,
      }),
    ]);
    res.json({ data: { page, size, total, rows: rows.map(paymentView) } });
  },
);
paymentRoutes(billingRouter);

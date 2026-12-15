import { z } from "zod";
import { todayInHospital } from "./patients.js";
import { day } from "./opd.js";
export const categories = [
  "CONSULTATION",
  "BED",
  "PROCEDURE",
  "LAB",
  "PHARMACY",
  "OTHER",
] as const;
export const chargeNames = {
  CONSULTATION: "Consultation",
  BED: "Room / bed",
  PROCEDURE: "Procedure",
  LAB: "Lab",
  PHARMACY: "Pharmacy",
  OTHER: "Other",
};
export const sampleRates = {
  CONSULTATION: "500.00",
  BED: "1500.00",
  PROCEDURE: "1000.00",
  LAB: "350.00",
  PHARMACY: "100.00",
  OTHER: "50.00",
};
export const accounts = ["UNPAID", "PARTIALLY_PAID", "PAID"] as const;
export const reviews = [
  "VERIFICATION_REQUIRED",
  "VERIFIED",
  "REJECTED",
] as const;
export const labels = {
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Partially paid",
  PAID: "Paid",
  VERIFICATION_REQUIRED: "Verification required",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
};
export const money = z
  .string()
  .trim()
  .regex(
    /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/,
    "Use up to ten digits and two decimal places.",
  );
const positive = money.pipe(
  z.string().refine((v) => paise(v) > 0n, "Enter an amount above zero."),
);
export function paise(value: string) {
  const [whole, part = ""] = value.split(".");
  return BigInt(whole! + part.padEnd(2, "0"));
}
export function rupees(value: bigint) {
  return String(value / 100n) + "." + String(value % 100n).padStart(2, "0");
}
const line = z.strictObject({
  type: z.enum(categories),
  description: z.string().trim().min(1, "Enter a charge description.").max(150),
  unitPrice: positive,
  quantity: z.number().int().min(1).max(9999),
});
export type Line = z.infer<typeof line>;
export function calculate(items: Line[], discount: string, taxRate: string) {
  const subtotal = items.reduce(
    (sum, item) => sum + paise(item.unitPrice) * BigInt(item.quantity),
    0n,
  );
  const net = subtotal - paise(discount);
  if (net <= 0n || subtotal > 999999999999n) return null;
  // Rate in hundredths of a percent. Round tax once to the nearest paise, half up.
  const tax = (net * paise(taxRate) + 5000n) / 10000n;
  if (net + tax > 999999999999n) return null;
  return {
    subtotal: rupees(subtotal),
    tax: rupees(tax),
    total: rupees(net + tax),
  };
}
export const charges = z.strictObject({
  items: z.array(line).min(1).max(50),
  discount: money,
  taxRate: money.pipe(
    z
      .string()
      .refine((v) => paise(v) <= 10000n, "Tax must be between 0 and 100%."),
  ),
});
export const invoiceInput = charges.extend({
  patientId: z.uuid(),
  admissionId: z.uuid().nullable(),
});
const image = z
  .string()
  .max(700000)
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/, "Choose a PNG image.")
  .nullable();
const rates = z.record(z.enum(categories), positive);
export const settingsInput = z
  .strictObject({
    upiId: z
      .string()
      .trim()
      .regex(
        /^[\w.-]{2,100}@[a-zA-Z0-9.-]{2,64}$/,
        "Enter a UPI ID such as name@bank.",
      )
      .nullable(),
    payeeName: z.string().trim().min(1).max(80).nullable(),
    qrImage: image,
    chargeRates: rates,
  })
  .refine(
    (v) =>
      Boolean(v.upiId) === Boolean(v.payeeName) && (!v.qrImage || !!v.upiId),
    "Provide both UPI ID and payee name or clear all payment details.",
  );
export const claimInput = z.strictObject({
  reference: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9]{6,40}$/, "Use 6 to 40 letters or digits for the UTR.")
    .toUpperCase(),
  amount: positive,
  paymentDate: day.refine(
    (d) => d <= todayInHospital(),
    "Payment date cannot be in the future.",
  ),
  attachment: image.optional(),
});
export const decision = z.strictObject({
  action: z.enum(["approve", "reject"]),
  reason: z.string().trim().min(1, "Explain your decision.").max(300),
  checked: z.literal(true),
});
const patient = z.object({
  id: z.uuid(),
  fullName: z.string(),
  uhid: z.string(),
});
const admission = z.object({
  id: z.uuid(),
  department: z.string(),
  admittedAt: z.string(),
});
export const matches = z.array(
  patient.extend({ admissions: z.array(admission) }),
);
export type Match = z.infer<typeof matches>[number];
const hospital = z.object({
  name: z.string(),
  upiId: z.string().nullable(),
  payeeName: z.string().nullable(),
  qrImage: z.string().nullable(),
});
export const settingsSchema = hospital.extend({ chargeRates: rates });
export type Settings = z.infer<typeof settingsSchema>;
const bill = z.object({
  id: z.uuid(),
  number: z.string(),
  patient,
  createdAt: z.string(),
  total: money,
  paid: money,
  outstanding: money,
  status: z.enum(accounts),
  pending: z.number(),
});
export const payment = z.object({
  id: z.uuid(),
  amount: money,
  reference: z.string().nullable(),
  paymentDate: z.string(),
  createdAt: z.string(),
  status: z.enum(reviews),
  reviewer: z.object({ name: z.string() }).nullable(),
  reviewedAt: z.string().nullable(),
  reviewReason: z.string().nullable(),
  receiptNumber: z.string().nullable(),
  balanceAfter: money.nullable(),
  hasAttachment: z.boolean(),
  mode: z.string(),
});
export type Payment = z.infer<typeof payment>;
export const invoice = bill.extend({
  hospital,
  admission: admission.nullable(),
  items: z.array(line.extend({ unitPrice: money, amount: money })),
  subtotal: money,
  discount: money,
  taxRate: money,
  tax: money,
  payments: z.array(payment),
});
export type Invoice = z.infer<typeof invoice>;
const page = z.object({
  total: z.number(),
  page: z.number(),
  size: z.number(),
});
export const billPage = page.extend({ rows: z.array(bill) });
export const historyPage = page.extend({
  rows: z.array(
    payment.extend({
      bill: z.object({ id: z.uuid(), number: z.string(), patient }),
    }),
  ),
});
export function upiIntent(
  upiId: string,
  name: string,
  amount: string,
  number: string,
) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name,
    tr: number,
    tn: "Invoice " + number,
    am: amount,
    cu: "INR",
  });
  return "upi://pay?" + params.toString().replaceAll("+", "%20");
}

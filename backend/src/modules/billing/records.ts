import type { Prisma } from "../../../generated/prisma/client.js";
export const patient = { select: { id: true, fullName: true, uhid: true } };
export const hospital = {
  name: true,
  upiId: true,
  payeeName: true,
  qrImage: true,
};
export const admission = { id: true, department: true, admittedAt: true };
export const summary = {
  id: true,
  number: true,
  patient,
  createdAt: true,
  total: true,
  paid: true,
  status: true,
  _count: {
    select: { payments: { where: { status: "VERIFICATION_REQUIRED" } } },
  },
} as const;
export const transfer = {
  id: true,
  amount: true,
  reference: true,
  paymentDate: true,
  createdAt: true,
  status: true,
  mode: true,
  reviewer: { select: { name: true } },
  reviewedAt: true,
  reviewReason: true,
  receiptNumber: true,
  balanceAfter: true,
  proofKey: true,
};
export function billView({
  _count,
  total,
  paid,
  ...rest
}: Prisma.BillGetPayload<{ select: typeof summary }>) {
  return {
    ...rest,
    total: total.toFixed(2),
    paid: paid.toFixed(2),
    outstanding: total.minus(paid).toFixed(2),
    pending: _count.payments,
  };
}
export function paymentView({
  proofKey,
  amount,
  balanceAfter,
  ...rest
}: Prisma.PaymentGetPayload<{ select: typeof transfer }>) {
  return {
    ...rest,
    amount: amount.toFixed(2),
    balanceAfter: balanceAfter?.toFixed(2) ?? null,
    hasAttachment: proofKey === "inline-png",
  };
}

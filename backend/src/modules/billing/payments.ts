import type { Router } from "express";
import { Prisma } from "../../../generated/prisma/client.js";
import { db } from "../../db.js";
import { authorize, fail } from "../auth/access.js";
import { audit, issue, respond } from "../opd/common.js";
import { claimInput, decision } from "../../../../shared/billing.js";
import { cleanImage } from "./images.js";

const missing = issue(404, "NO_PAYMENT", "Transfer not found.");
const excess = issue(
  409,
  "EXCESS_AMOUNT",
  "This amount exceeds the current balance. Refresh the invoice and check the transfer.",
);
async function lockInvoice(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  id: string,
) {
  await tx.$queryRaw`SELECT id FROM "Bill" WHERE "hospitalId"=${hospitalId}::uuid AND id=${id}::uuid FOR UPDATE`;
  return tx.bill.findFirst({
    where: { hospitalId, id },
    select: { id: true, number: true, total: true, paid: true },
  });
}
export function paymentRoutes(router: Router) {
  router.post("/bills/:id/payments", async (req, res) => {
    const input = claimInput.safeParse(req.body);
    if (!input.success)
      return fail(res, 400, "INVALID_TRANSFER", input.error.issues[0]!.message);
    const { amount, reference, paymentDate, attachment } = input.data;
    const proof = attachment ? cleanImage(attachment) : null;
    if (attachment && !proof)
      return fail(
        res,
        400,
        "INVALID_ATTACHMENT",
        "Choose a valid PNG screenshot within the size limit.",
      );
    const user = req.identity!.user,
      { hospitalId } = user;
    const billId = req.params.id;
    const result = await db
      .$transaction(async (tx) => {
        const bill = await lockInvoice(tx, hospitalId, billId);
        if (!bill) return issue(404, "NO_BILL", "Invoice not found.");
        if (bill.total.minus(bill.paid).lt(amount)) return excess;
        const data = await tx.payment.create({
          data: {
            hospitalId,
            billId,
            mode: "UPI",
            amount,
            reference,
            paymentDate: new Date(paymentDate),
            attachment: proof,
            proofKey: proof ? "inline-png" : null,
          },
          select: { id: true, status: true },
        });
        await audit(tx, user, "Payment", data.id, "TRANSFER_SUBMITTED", {
          billId,
          amount,
          reference,
          paymentDate,
          status: data.status,
        });
        return { data };
      })
      .catch((e: unknown) => {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        )
          return issue(
            409,
            "DUPLICATE_REFERENCE",
            "This UTR was already submitted in this hospital.",
          );
        throw e;
      });
    respond(res, result, 201);
  });
  const verify = authorize("payments.verify");
  router.get("/payments/:id/attachment", verify, async (req, res) => {
    const row = await db.payment.findFirst({
      where: { hospitalId: req.identity!.user.hospitalId, id: req.params.id },
      select: { attachment: true },
    });
    if (!row?.attachment)
      return fail(res, 404, "NO_IMAGE", "No screenshot on file.");
    res.json({ data: row.attachment });
  });
  router.patch("/payments/:id/review", verify, async (req, res) => {
    const input = decision.safeParse(req.body);
    if (!input.success)
      return fail(
        res,
        400,
        "INVALID_REVIEW",
        "Confirm the bank check and provide a decision with a reason.",
      );
    const { action, reason } = input.data;
    const user = req.identity!.user,
      { hospitalId } = user,
      id = req.params.id;
    const result = await db.$transaction(async (tx) => {
      const key = await tx.payment.findFirst({
        where: { hospitalId, id },
        select: { billId: true },
      });
      if (!key) return missing;
      // Serialize all decisions on this invoice, including competing partial claims.
      const bill = await lockInvoice(tx, hospitalId, key.billId);
      const claim = await tx.payment.findFirst({
        where: { hospitalId, id, billId: key.billId },
        select: { amount: true, reference: true, status: true },
      });
      if (!bill || !claim) return missing;
      if (claim.status !== "VERIFICATION_REQUIRED")
        return issue(
          409,
          "ALREADY_REVIEWED",
          "This transfer has already been reviewed.",
        );
      const approve = action === "approve";
      const paid = bill.paid.plus(claim.amount);
      if (approve && paid.gt(bill.total)) return excess;
      const reviewedAt = new Date();
      const receiptNumber = approve ? "RCT-" + id.toUpperCase() : null;
      const data = await tx.payment.update({
        where: { hospitalId_id: { hospitalId, id } },
        data: {
          status: approve ? "VERIFIED" : "REJECTED",
          reviewerId: user.id,
          reviewedAt,
          reviewReason: reason,
          receiptNumber,
          balanceAfter: approve ? bill.total.minus(paid) : null,
        },
        select: { id: true, receiptNumber: true, status: true },
      });
      if (approve)
        await tx.bill.update({
          where: { hospitalId_id: { hospitalId, id: bill.id } },
          data: {
            paid,
            status: paid.eq(bill.total) ? "PAID" : "PARTIALLY_PAID",
          },
        });
      await audit(
        tx,
        user,
        "Payment",
        id,
        approve ? "PAYMENT_VERIFIED" : "PAYMENT_REJECTED",
        {
          billId: bill.id,
          reference: claim.reference,
          amount: claim.amount.toFixed(2),
          status: data.status,
          reviewerId: user.id,
          reviewedAt: reviewedAt.toISOString(),
          reason,
          receiptNumber,
        },
      );
      return { data };
    });
    respond(res, result);
  });
}

ALTER TYPE "PaymentStatus" RENAME VALUE 'PENDING' TO 'VERIFICATION_REQUIRED';
ALTER TABLE "Hospital"
  ADD COLUMN "payeeName" TEXT,
  ADD COLUMN "qrImage" TEXT,
  ADD COLUMN "chargeRates" JSONB,
  ADD COLUMN "lastInvoiceNumber" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Payment"
  ADD COLUMN "paymentDate" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "attachment" TEXT,
  ADD COLUMN "reviewReason" TEXT,
  ADD COLUMN "receiptNumber" TEXT,
  ADD COLUMN "balanceAfter" DECIMAL(12,2);
UPDATE "Payment" SET "paymentDate" = ("createdAt" AT TIME ZONE 'Asia/Kolkata')::date;
CREATE UNIQUE INDEX "Payment_hospitalId_receiptNumber_key" ON "Payment"("hospitalId","receiptNumber");

ALTER TABLE "Bill"
  ADD COLUMN subtotal DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN discount DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN tax DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN paid DECIMAL(12,2) NOT NULL DEFAULT 0;
UPDATE "Bill" b SET subtotal = total, paid = COALESCE((
  SELECT SUM(p.amount) FROM "Payment" p
  WHERE p."hospitalId"=b."hospitalId" AND p."billId"=b.id AND p.status='VERIFIED'
), 0);
UPDATE "Bill" SET status = CASE
  WHEN paid=0 THEN 'UNPAID'::"BillStatus"
  WHEN paid=total THEN 'PAID'::"BillStatus"
  ELSE 'PARTIALLY_PAID'::"BillStatus" END;
ALTER TABLE "Bill" ADD CONSTRAINT valid_balance CHECK (
  paid BETWEEN 0 AND total AND discount BETWEEN 0 AND subtotal AND "taxRate" BETWEEN 0 AND 100 AND tax >= 0
  AND ((status='UNPAID' AND paid=0) OR (status='PAID' AND paid=total)
    OR (status='PARTIALLY_PAID' AND paid>0 AND paid<total))
);
ALTER TABLE "Payment" ADD CONSTRAINT valid_receipt CHECK (
  ("receiptNumber" IS NULL AND "balanceAfter" IS NULL) OR
  (status='VERIFIED' AND "receiptNumber" IS NOT NULL AND "balanceAfter" IS NOT NULL AND "balanceAfter" >= 0)
);

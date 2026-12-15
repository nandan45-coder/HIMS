-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'RECEPTIONIST', 'DOCTOR', 'NURSE', 'BILLING');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('BOOKED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BedStatus" AS ENUM ('AVAILABLE', 'OCCUPIED', 'CLEANING', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "AdmissionStatus" AS ENUM ('ADMITTED', 'DISCHARGED');

-- CreateEnum
CREATE TYPE "BillStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID');

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('UPI', 'CASH', 'CARD', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChargeType" AS ENUM ('CONSULTATION', 'BED', 'PROCEDURE', 'LAB', 'PHARMACY', 'OTHER');

-- CreateTable
CREATE TABLE "Hospital" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "upiId" TEXT,
    "allowDischargeOverride" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Hospital_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "uhid" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "dateOfBirth" DATE NOT NULL,
    "gender" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT,
    "emergencyContact" TEXT,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Doctor" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "userId" UUID,
    "name" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "specialty" TEXT NOT NULL,
    "phone" TEXT,
    "availability" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Doctor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'BOOKED',

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consultation" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "appointmentId" UUID NOT NULL,
    "symptoms" TEXT,
    "diagnosis" TEXT,
    "notes" TEXT NOT NULL,
    "advice" TEXT,
    "prescription" JSONB,

    CONSTRAINT "Consultation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ward" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Ward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bed" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "wardId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "room" TEXT,
    "status" "BedStatus" NOT NULL DEFAULT 'AVAILABLE',

    CONSTRAINT "Bed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Admission" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "patientId" UUID NOT NULL,
    "doctorId" UUID NOT NULL,
    "bedId" UUID NOT NULL,
    "department" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "admittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "AdmissionStatus" NOT NULL DEFAULT 'ADMITTED',

    CONSTRAINT "Admission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bill" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "patientId" UUID NOT NULL,
    "admissionId" UUID,
    "number" TEXT NOT NULL,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "BillStatus" NOT NULL DEFAULT 'UNPAID',

    CONSTRAINT "Bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillItem" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "billId" UUID NOT NULL,
    "type" "ChargeType" NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "BillItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "billId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference" TEXT,
    "proofKey" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "reviewerId" UUID,
    "reviewedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Discharge" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "admissionId" UUID NOT NULL,
    "dischargedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "summary" TEXT NOT NULL,
    "diagnosis" TEXT NOT NULL,
    "advice" TEXT,
    "followUp" TEXT,
    "overrideById" UUID,
    "overrideReason" TEXT,

    CONSTRAINT "Discharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "hospitalId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Hospital_slug_key" ON "Hospital"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_hospitalId_email_key" ON "User"("hospitalId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "User_hospitalId_id_key" ON "User"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Patient_hospitalId_phone_idx" ON "Patient"("hospitalId", "phone");

-- CreateIndex
CREATE INDEX "Patient_hospitalId_fullName_idx" ON "Patient"("hospitalId", "fullName");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_hospitalId_uhid_key" ON "Patient"("hospitalId", "uhid");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_hospitalId_id_key" ON "Patient"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Doctor_hospitalId_department_idx" ON "Doctor"("hospitalId", "department");

-- CreateIndex
CREATE UNIQUE INDEX "Doctor_hospitalId_userId_key" ON "Doctor"("hospitalId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Doctor_hospitalId_id_key" ON "Doctor"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Appointment_hospitalId_doctorId_startsAt_idx" ON "Appointment"("hospitalId", "doctorId", "startsAt");

-- CreateIndex
CREATE INDEX "Appointment_hospitalId_patientId_startsAt_idx" ON "Appointment"("hospitalId", "patientId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_hospitalId_id_key" ON "Appointment"("hospitalId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Consultation_hospitalId_appointmentId_key" ON "Consultation"("hospitalId", "appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Consultation_hospitalId_id_key" ON "Consultation"("hospitalId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Ward_hospitalId_name_key" ON "Ward"("hospitalId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Ward_hospitalId_id_key" ON "Ward"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Bed_hospitalId_status_idx" ON "Bed"("hospitalId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Bed_hospitalId_wardId_number_key" ON "Bed"("hospitalId", "wardId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Bed_hospitalId_id_key" ON "Bed"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Admission_hospitalId_doctorId_idx" ON "Admission"("hospitalId", "doctorId");

-- CreateIndex
CREATE INDEX "Admission_hospitalId_bedId_idx" ON "Admission"("hospitalId", "bedId");

-- CreateIndex
CREATE INDEX "Admission_hospitalId_status_idx" ON "Admission"("hospitalId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Admission_hospitalId_patientId_id_key" ON "Admission"("hospitalId", "patientId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Admission_hospitalId_id_key" ON "Admission"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Bill_hospitalId_patientId_admissionId_idx" ON "Bill"("hospitalId", "patientId", "admissionId");

-- CreateIndex
CREATE INDEX "Bill_hospitalId_status_idx" ON "Bill"("hospitalId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_hospitalId_number_key" ON "Bill"("hospitalId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_hospitalId_id_key" ON "Bill"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "BillItem_hospitalId_billId_idx" ON "BillItem"("hospitalId", "billId");

-- CreateIndex
CREATE UNIQUE INDEX "BillItem_hospitalId_id_key" ON "BillItem"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Payment_hospitalId_billId_idx" ON "Payment"("hospitalId", "billId");

-- CreateIndex
CREATE INDEX "Payment_hospitalId_status_idx" ON "Payment"("hospitalId", "status");

-- CreateIndex
CREATE INDEX "Payment_hospitalId_reviewerId_idx" ON "Payment"("hospitalId", "reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_hospitalId_reference_key" ON "Payment"("hospitalId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_hospitalId_id_key" ON "Payment"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "Discharge_hospitalId_overrideById_idx" ON "Discharge"("hospitalId", "overrideById");

-- CreateIndex
CREATE UNIQUE INDEX "Discharge_hospitalId_admissionId_key" ON "Discharge"("hospitalId", "admissionId");

-- CreateIndex
CREATE UNIQUE INDEX "Discharge_hospitalId_id_key" ON "Discharge"("hospitalId", "id");

-- CreateIndex
CREATE INDEX "AuditLog_hospitalId_createdAt_idx" ON "AuditLog"("hospitalId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_hospitalId_actorId_idx" ON "AuditLog"("hospitalId", "actorId");

-- CreateIndex
CREATE INDEX "AuditLog_hospitalId_entityType_entityId_idx" ON "AuditLog"("hospitalId", "entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditLog_hospitalId_id_key" ON "AuditLog"("hospitalId", "id");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_hospitalId_userId_fkey" FOREIGN KEY ("hospitalId", "userId") REFERENCES "User"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_hospitalId_patientId_fkey" FOREIGN KEY ("hospitalId", "patientId") REFERENCES "Patient"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_hospitalId_doctorId_fkey" FOREIGN KEY ("hospitalId", "doctorId") REFERENCES "Doctor"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_hospitalId_appointmentId_fkey" FOREIGN KEY ("hospitalId", "appointmentId") REFERENCES "Appointment"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ward" ADD CONSTRAINT "Ward_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_hospitalId_wardId_fkey" FOREIGN KEY ("hospitalId", "wardId") REFERENCES "Ward"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_hospitalId_patientId_fkey" FOREIGN KEY ("hospitalId", "patientId") REFERENCES "Patient"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_hospitalId_doctorId_fkey" FOREIGN KEY ("hospitalId", "doctorId") REFERENCES "Doctor"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_hospitalId_bedId_fkey" FOREIGN KEY ("hospitalId", "bedId") REFERENCES "Bed"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_hospitalId_patientId_fkey" FOREIGN KEY ("hospitalId", "patientId") REFERENCES "Patient"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_hospitalId_patientId_admissionId_fkey" FOREIGN KEY ("hospitalId", "patientId", "admissionId") REFERENCES "Admission"("hospitalId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillItem" ADD CONSTRAINT "BillItem_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillItem" ADD CONSTRAINT "BillItem_hospitalId_billId_fkey" FOREIGN KEY ("hospitalId", "billId") REFERENCES "Bill"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_hospitalId_billId_fkey" FOREIGN KEY ("hospitalId", "billId") REFERENCES "Bill"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_hospitalId_reviewerId_fkey" FOREIGN KEY ("hospitalId", "reviewerId") REFERENCES "User"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Discharge" ADD CONSTRAINT "Discharge_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Discharge" ADD CONSTRAINT "Discharge_hospitalId_admissionId_fkey" FOREIGN KEY ("hospitalId", "admissionId") REFERENCES "Admission"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Discharge" ADD CONSTRAINT "Discharge_hospitalId_overrideById_fkey" FOREIGN KEY ("hospitalId", "overrideById") REFERENCES "User"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_hospitalId_actorId_fkey" FOREIGN KEY ("hospitalId", "actorId") REFERENCES "User"("hospitalId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Invariants that require native PostgreSQL constraints beyond the Prisma schema.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_interval CHECK ("endsAt" > "startsAt"),
  ADD CONSTRAINT doctor_booking_overlap EXCLUDE USING gist (
    "hospitalId" WITH =, "doctorId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&
  ) WHERE ("status" IN ('BOOKED', 'CONFIRMED', 'CHECKED_IN'));

CREATE UNIQUE INDEX one_active_admission_per_bed
  ON "Admission" ("hospitalId", "bedId") WHERE "status" = 'ADMITTED';
CREATE UNIQUE INDEX one_active_admission_per_patient
  ON "Admission" ("hospitalId", "patientId") WHERE "status" = 'ADMITTED';

-- Canonical input ensures uniqueness cannot be bypassed by case or padding.
ALTER TABLE "User" ADD CONSTRAINT normalized_email
  CHECK ("email" <> '' AND "email" = lower(btrim("email")));
ALTER TABLE "Bill" ADD CONSTRAINT nonnegative_total CHECK ("total" >= 0);
ALTER TABLE "BillItem" ADD CONSTRAINT valid_charge CHECK ("quantity" > 0 AND "unitPrice" >= 0);
ALTER TABLE "Payment"
  ADD CONSTRAINT positive_payment CHECK ("amount" > 0),
  ADD CONSTRAINT upi_reference_required CHECK ("mode" <> 'UPI' OR "reference" IS NOT NULL),
  ADD CONSTRAINT normalized_reference CHECK ("reference" IS NULL OR
    ("reference" <> '' AND "reference" = upper(btrim("reference")))),
  ADD CONSTRAINT payment_review CHECK (
    ("status" = 'PENDING' AND "reviewerId" IS NULL AND "reviewedAt" IS NULL) OR
    ("status" <> 'PENDING' AND "reviewerId" IS NOT NULL AND "reviewedAt" IS NOT NULL)
  );
ALTER TABLE "Discharge" ADD CONSTRAINT documented_override CHECK (
  ("overrideById" IS NULL AND "overrideReason" IS NULL) OR
  ("overrideById" IS NOT NULL AND "overrideReason" IS NOT NULL AND length(btrim("overrideReason")) > 0)
);

ALTER TABLE "Doctor" ADD COLUMN "email" TEXT;
-- Preserve the department of a visit even when a clinician later moves.
ALTER TABLE "Appointment" ADD COLUMN "department" TEXT;
UPDATE "Appointment" a SET "department" = d."department"
FROM "Doctor" d WHERE d.id = a."doctorId" AND d."hospitalId" = a."hospitalId";
CREATE INDEX "Appointment_hospitalId_startsAt_idx" ON "Appointment" ("hospitalId", "startsAt");

ALTER TABLE "Consultation"
  ADD COLUMN "authorId" UUID,
  ADD COLUMN "editorId" UUID,
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "completedAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "Consultation_hospitalId_authorId_fkey"
    FOREIGN KEY ("hospitalId","authorId") REFERENCES "User"("hospitalId","id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Consultation_hospitalId_editorId_fkey"
    FOREIGN KEY ("hospitalId","editorId") REFERENCES "User"("hospitalId","id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve previously completed notes without inventing a staff attribution.
UPDATE "Consultation" c SET "completedAt" = c."updatedAt"
FROM "Appointment" a WHERE c."hospitalId" = a."hospitalId"
AND c."appointmentId" = a.id AND a.status = 'COMPLETED';

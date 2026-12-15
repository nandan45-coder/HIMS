ALTER TABLE "Hospital" ADD COLUMN "lastPatientNumber" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Patient"
 ADD COLUMN "emergencyContactName" TEXT,
 ADD COLUMN "archivedAt" TIMESTAMPTZ(3);

-- Start above any IDs already issued in this namespace. Preserve all legacy UHIDs.
UPDATE "Hospital" h SET "lastPatientNumber" = COALESCE((
 SELECT MAX(substr(p.uhid, 5)::integer)
 FROM "Patient" p
 WHERE p."hospitalId" = h.id AND p.uhid ~ '^PAT-[0-9]{1,9}$'
), 0);

CREATE INDEX "Patient_hospitalId_archivedAt_createdAt_id_idx"
 ON "Patient" ("hospitalId","archivedAt","createdAt","id");

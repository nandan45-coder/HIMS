ALTER TABLE "Ward" ADD COLUMN active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Bed" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'Standard';
-- The existing partial unique indexes allow many NULL beds, but only one
-- active admission per patient and one per assigned bed.
ALTER TABLE "Admission"
  ALTER COLUMN "bedId" DROP NOT NULL,
  ADD COLUMN "allocatedAt" TIMESTAMPTZ(3),
  ADD COLUMN "wardAtAllocation" TEXT;

UPDATE "Admission" a SET "wardAtAllocation" = w.name
FROM "Bed" b JOIN "Ward" w ON w.id = b."wardId" AND w."hospitalId" = b."hospitalId"
WHERE a."bedId" = b.id AND a."hospitalId" = b."hospitalId";

UPDATE "Bed" b SET status = 'OCCUPIED'
WHERE EXISTS (SELECT FROM "Admission" a WHERE a."hospitalId" = b."hospitalId"
  AND a."bedId" = b.id AND a.status = 'ADMITTED');

CREATE FUNCTION guard_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'ADMITTED' OR NEW."bedId" IS NOT NULL THEN
      RAISE EXCEPTION 'Create an active admission before assigning a bed';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status <> OLD.status AND (OLD.status <> 'ADMITTED' OR NOT EXISTS (
    SELECT FROM "Discharge" WHERE "hospitalId" = OLD."hospitalId" AND "admissionId" = OLD.id
  )) THEN
    RAISE EXCEPTION 'Admission status changes require a finalized discharge';
  END IF;
  IF NEW."bedId" IS DISTINCT FROM OLD."bedId" THEN
    IF OLD."bedId" IS NOT NULL OR NEW.status <> 'ADMITTED' THEN
      RAISE EXCEPTION 'Cannot replace or remove an assigned bed';
    END IF;
    SELECT w.name INTO NEW."wardAtAllocation"
      FROM "Ward" w JOIN "Bed" b ON b."wardId" = w.id AND b."hospitalId" = w."hospitalId"
      WHERE b.id = NEW."bedId" AND w."hospitalId" = NEW."hospitalId" AND w.active
      FOR SHARE OF w;
    IF NOT FOUND THEN RAISE EXCEPTION 'Bed must belong to an active ward'; END IF;
    NEW."allocatedAt" := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_admission BEFORE INSERT OR UPDATE ON "Admission"
  FOR EACH ROW EXECUTE FUNCTION guard_admission();

-- Keep occupancy and the admission in the same transaction for every writer.
CREATE FUNCTION occupy_assigned_bed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "Bed" SET status = 'OCCUPIED', "updatedAt" = clock_timestamp()
  WHERE id = NEW."bedId" AND "hospitalId" = NEW."hospitalId" AND status = 'AVAILABLE';
  IF NOT FOUND THEN RAISE EXCEPTION 'Bed is unavailable'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER occupy_assigned_bed AFTER UPDATE OF "bedId" ON "Admission"
  FOR EACH ROW WHEN (OLD."bedId" IS DISTINCT FROM NEW."bedId") EXECUTE FUNCTION occupy_assigned_bed();

CREATE FUNCTION guard_bed_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.status = 'OCCUPIED') IS DISTINCT FROM EXISTS (
    SELECT FROM "Admission" WHERE "hospitalId" = NEW."hospitalId" AND "bedId" = NEW.id AND status = 'ADMITTED'
  ) THEN RAISE EXCEPTION 'Bed occupancy must match the active admission'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_bed_status BEFORE INSERT OR UPDATE OF status ON "Bed"
  FOR EACH ROW EXECUTE FUNCTION guard_bed_status();

-- A finalized Discharge is the only release event. Any failure later in
-- its transaction also rolls back the admission closure and bed release.
CREATE FUNCTION release_discharged_bed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE assigned UUID;
BEGIN
  UPDATE "Admission" SET status = 'DISCHARGED', "updatedAt" = clock_timestamp()
  WHERE id = NEW."admissionId" AND "hospitalId" = NEW."hospitalId"
    AND status = 'ADMITTED' AND "bedId" IS NOT NULL AND NEW."dischargedAt" >= "admittedAt"
  RETURNING "bedId" INTO assigned;
  IF NOT FOUND THEN RAISE EXCEPTION 'Discharge requires an active admission with a bed'; END IF;
  UPDATE "Bed" SET status = 'AVAILABLE', "updatedAt" = clock_timestamp()
  WHERE id = assigned AND "hospitalId" = NEW."hospitalId" AND status = 'OCCUPIED';
  IF NOT FOUND THEN RAISE EXCEPTION 'Assigned bed was not occupied'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER release_discharged_bed AFTER INSERT ON "Discharge"
  FOR EACH ROW EXECUTE FUNCTION release_discharged_bed();

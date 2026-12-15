import { Router } from "express";
import { z } from "zod";
import { db } from "../../db.js";
import { Prisma } from "../../../generated/prisma/client.js";
import {
  protectRequests,
  authenticate,
  authorize,
  fail,
} from "../auth/access.js";
import {
  audit,
  issue,
  respond,
  lockDoctor,
  paging,
  search,
} from "../opd/common.js";
import { instant } from "../../../../shared/opd.js";
import {
  wardInput,
  wardChange,
  bedInput,
  bedChange,
  allocation,
  admissionInput,
} from "../../../../shared/ipd.js";

const wardFields = { id: true, name: true, active: true };
const bedFields = {
  id: true,
  number: true,
  type: true,
  status: true,
  room: true,
};
const patient = { select: { id: true, fullName: true, uhid: true } };
const fields = {
  id: true,
  admittedAt: true,
  allocatedAt: true,
  wardAtAllocation: true,
  status: true,
  department: true,
  patient,
  doctor: { select: { id: true, name: true } },
  bed: { select: { ...bedFields, ward: { select: wardFields } } },
};
const filters = z.strictObject({
  ...paging,
  q: search,
  assignment: z.enum(["waiting", "assigned", "all"]).default("all"),
  wardId: z.uuid().optional(),
});
const noWard = issue(404, "NO_WARD", "Ward not found in this hospital.");
const noBed = issue(404, "NO_BED", "Bed not found in this hospital.");
const noAdmission = issue(
  404,
  "NO_ADMISSION",
  "Admission not found in this hospital.",
);
const unavailable = issue(
  409,
  "BED_UNAVAILABLE",
  "This bed is no longer available. Refresh and choose another.",
);
const inactive = issue(
  409,
  "INACTIVE_WARD",
  "Reactivate the ward before changing its beds.",
);
const duplicateWard = issue(
  409,
  "DUPLICATE_WARD",
  "A ward with this name already exists.",
);
const duplicateBed = issue(
  409,
  "DUPLICATE_BED",
  "This bed number already exists in the ward.",
);
const duplicatePatient = issue(
  409,
  "ALREADY_ADMITTED",
  "This patient is already admitted. Open their existing admission.",
);
function unique(error: unknown, conflict: ReturnType<typeof issue>) {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  )
    return conflict;
  throw error;
}
async function lockWard(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  id: string,
) {
  await tx.$queryRaw`SELECT id FROM "Ward" WHERE id=${id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
  return tx.ward.findFirst({ where: { hospitalId, id }, select: wardFields });
}
async function lockBed(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  id: string,
) {
  // Always lock the parent ward before the bed. Deactivation must wait for assignments.
  await tx.$queryRaw`SELECT w.id FROM "Ward" w JOIN "Bed" b ON b."wardId"=w.id AND b."hospitalId"=w."hospitalId" WHERE w."hospitalId"=${hospitalId}::uuid AND b.id=${id}::uuid FOR SHARE OF w`;
  await tx.$queryRaw`SELECT id FROM "Bed" WHERE id=${id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
  return tx.bed.findFirst({
    where: { hospitalId, id },
    select: { status: true, ward: { select: wardFields } },
  });
}
const admin = authorize("admissions.manage");
export const ipdRouter = Router();
ipdRouter.use(
  protectRequests,
  authenticate,
  authorize("admissions.manage", "admissions.assist"),
);
ipdRouter.param("id", (_req, res, next, id) => {
  if (!z.uuid().safeParse(id).success)
    return fail(res, 400, "INVALID_ID", "Invalid record ID.");
  next();
});
ipdRouter.get("/wards", async (req, res) => {
  const { hospitalId } = req.identity!.user;
  const data = await db.ward.findMany({
    where: { hospitalId },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: {
      ...wardFields,
      beds: {
        where: { hospitalId },
        orderBy: { number: "asc" },
        select: {
          ...bedFields,
          admissions: {
            where: { hospitalId, status: "ADMITTED" },
            select: { id: true, patient },
          },
        },
      },
    },
  });
  res.json({ data });
});
ipdRouter.post("/wards", admin, async (req, res) => {
  const parsed = wardInput.safeParse(req.body);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_WARD",
      "Enter a ward name of up to 80 characters.",
    );
  const user = req.identity!.user;
  const { hospitalId } = user;
  const result = await db
    .$transaction(async (tx) => {
      const data = await tx.ward.create({
        data: { hospitalId, ...parsed.data },
        select: wardFields,
      });
      await audit(tx, user, "Ward", data.id, "WARD_CREATED");
      return { data };
    })
    .catch((e) => unique(e, duplicateWard));
  respond(res, result, 201);
});
ipdRouter.patch("/wards/:id", admin, async (req, res) => {
  const input = wardChange.safeParse(req.body);
  if (!input.success)
    return fail(
      res,
      400,
      "INVALID_WARD",
      "Enter a valid name or change ward activity.",
    );
  const user = req.identity!.user;
  const { hospitalId } = user,
    id = req.params.id;
  const result = await db
    .$transaction(async (tx) => {
      const current = await lockWard(tx, hospitalId, id);
      if (!current) return noWard;
      const changes = input.data;
      if (
        "active" in changes &&
        !changes.active &&
        (await tx.bed.count({
          where: { hospitalId, wardId: id, status: "OCCUPIED" },
        }))
      )
        return issue(
          409,
          "WARD_OCCUPIED",
          "An occupied ward cannot be deactivated.",
        );
      const data = await tx.ward.update({
        where: { hospitalId_id: { hospitalId, id } },
        data: changes,
        select: wardFields,
      });
      await audit(
        tx,
        user,
        "Ward",
        id,
        "name" in changes
          ? "WARD_RENAMED"
          : changes.active
            ? "WARD_ACTIVATED"
            : "WARD_DEACTIVATED",
      );
      return { data };
    })
    .catch((e) => unique(e, duplicateWard));
  respond(res, result);
});
ipdRouter.post("/beds", admin, async (req, res) => {
  const parsed = bedInput.safeParse(req.body);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_BED",
      "Check the ward, bed number, type and status.",
    );
  const user = req.identity!.user;
  const { hospitalId } = user;
  const result = await db
    .$transaction(async (tx) => {
      const ward = await lockWard(tx, hospitalId, parsed.data.wardId);
      if (!ward) return noWard;
      if (!ward.active) return inactive;
      const data = await tx.bed.create({
        data: { hospitalId, ...parsed.data },
        select: bedFields,
      });
      await audit(tx, user, "Bed", data.id, "BED_CREATED", {
        wardId: ward.id,
        status: data.status,
      });
      return { data };
    })
    .catch((e) => unique(e, duplicateBed));
  respond(res, result, 201);
});
ipdRouter.patch("/beds/:id/status", async (req, res) => {
  const parsed = bedChange.safeParse(req.body);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_STATUS",
      "Choose a valid non-occupied bed status.",
    );
  const user = req.identity!.user;
  const { hospitalId } = user,
    id = req.params.id;
  const { from, status } = parsed.data;
  if (
    user.role !== "ADMIN" &&
    (from === "MAINTENANCE" || status === "MAINTENANCE")
  )
    return fail(
      res,
      403,
      "FORBIDDEN",
      "Only Admin can change maintenance status.",
    );
  const result = await db.$transaction(async (tx) => {
    const bed = await lockBed(tx, hospitalId, id);
    if (!bed) return noBed;
    if (!bed.ward.active) return inactive;
    if (bed.status === "OCCUPIED")
      return issue(
        409,
        "BED_OCCUPIED",
        "Occupied beds are released only by finalized discharge.",
      );
    if (bed.status !== from || status === from)
      return issue(
        409,
        "STALE_BED",
        "Refresh the board and choose a new status.",
      );
    const data = await tx.bed.update({
      where: { hospitalId_id: { hospitalId, id } },
      data: { status },
      select: bedFields,
    });
    await audit(tx, user, "Bed", id, "BED_STATUS_CHANGED", {
      from,
      to: status,
    });
    return { data };
  });
  respond(res, result);
});

ipdRouter.get("/", async (req, res) => {
  const parsed = filters.safeParse(req.query);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_FILTER",
      "Check inpatient filters and page size.",
    );
  const { q, wardId, page, size, assignment } = parsed.data;
  const { hospitalId } = req.identity!.user;
  const where: Prisma.AdmissionWhereInput = {
    hospitalId,
    status: "ADMITTED",
    ...(assignment === "waiting"
      ? { bedId: null }
      : assignment === "assigned"
        ? { bedId: { not: null } }
        : {}),
    ...(wardId ? { bed: { wardId, hospitalId } } : {}),
    ...(q
      ? {
          patient: {
            hospitalId,
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { uhid: { contains: q, mode: "insensitive" } },
            ],
          },
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.admission.count({ where }),
    db.admission.findMany({
      where,
      select: fields,
      orderBy: [{ admittedAt: "desc" }, { id: "asc" }],
      take: size,
      skip: (page - 1) * size,
    }),
  ]);
  res.json({ data: { rows, total, page, size } });
});
ipdRouter.get("/:id", async (req, res) => {
  const data = await db.admission.findFirst({
    where: { hospitalId: req.identity!.user.hospitalId, id: req.params.id },
    select: { ...fields, reason: true },
  });
  respond(res, data ? { data } : noAdmission);
});
ipdRouter.post("/", admin, async (req, res) => {
  const parsed = admissionInput.safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_ADMISSION", parsed.error.issues[0]!.message);
  const user = req.identity!.user;
  const { hospitalId } = user;
  const { date, time, ...input } = parsed.data;
  const admittedAt = instant(date, time);
  const result = await db
    .$transaction(async (tx) => {
      await lockDoctor(tx, hospitalId, input.doctorId);
      const doctor = await tx.doctor.findFirst({
        where: { hospitalId, id: input.doctorId, active: true },
        select: { department: true },
      });
      if (!doctor)
        return issue(
          404,
          "NO_DOCTOR",
          "Choose an active doctor in this hospital.",
        );
      if (doctor.department !== input.department)
        return issue(
          400,
          "WRONG_DEPARTMENT",
          "Select a doctor from this department.",
        );
      await tx.$queryRaw`SELECT id FROM "Patient" WHERE id=${input.patientId}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
      const person = await tx.patient.findFirst({
        where: { id: input.patientId, hospitalId, archivedAt: null },
        select: { dateOfBirth: true },
      });
      if (!person)
        return issue(
          404,
          "NO_PATIENT",
          "Choose an active patient in this hospital.",
        );
      if (date < person.dateOfBirth.toISOString().slice(0, 10))
        return issue(400, "INVALID_DATE", "Admission cannot precede birth.");
      if (
        await tx.admission.count({
          where: { hospitalId, patientId: input.patientId, status: "ADMITTED" },
        })
      )
        return duplicatePatient;
      const data = await tx.admission.create({
        data: { hospitalId, ...input, admittedAt },
        select: { id: true },
      });
      await audit(tx, user, "Admission", data.id, "PATIENT_ADMITTED", {
        patientId: input.patientId,
        doctorId: input.doctorId,
      });
      return { data };
    })
    .catch((e) => unique(e, duplicatePatient));
  respond(res, result, 201);
});
ipdRouter.patch("/:id/bed", async (req, res) => {
  const parsed = allocation.safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_BED", "Select an available bed.");
  const user = req.identity!.user;
  const { hospitalId } = user,
    id = req.params.id;
  const { bedId } = parsed.data;
  const result = await db
    .$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Admission" WHERE id=${id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
      const record = await tx.admission.findFirst({
        where: { id, hospitalId },
        select: { status: true, bedId: true },
      });
      if (!record) return noAdmission;
      if (record.status !== "ADMITTED" || record.bedId)
        return issue(
          409,
          "ADMISSION_LOCKED",
          "Choose an active admission that is awaiting a bed.",
        );
      const bed = await lockBed(tx, hospitalId, bedId);
      if (!bed) return noBed;
      if (!bed.ward.active) return inactive;
      if (bed.status !== "AVAILABLE") return unavailable;
      // The database records the allocation time and marks the bed OCCUPIED on this update.
      const data = await tx.admission.update({
        where: { hospitalId_id: { hospitalId, id } },
        data: { bedId },
        select: { id: true, bedId: true, allocatedAt: true },
      });
      await audit(tx, user, "Admission", id, "BED_ALLOCATED", {
        bedId,
        wardId: bed.ward.id,
      });
      await audit(tx, user, "Bed", bedId, "BED_STATUS_CHANGED", {
        from: "AVAILABLE",
        to: "OCCUPIED",
        admissionId: id,
      });
      return { data };
    })
    .catch((e) => unique(e, unavailable));
  respond(res, result);
});

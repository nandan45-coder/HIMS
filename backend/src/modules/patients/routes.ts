import { Router } from "express";
import { z } from "zod";
import { db } from "../../db.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  patientInput,
  genderOptions,
  sections,
} from "../../../../shared/patients.js";
import {
  authenticate,
  authorize,
  protectRequests,
  type Staff,
  fail,
} from "../auth/access.js";
import { getHistory } from "./history.js";

const paging = {
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(10),
};
const directory = z.strictObject({
  ...paging,
  q: z.string().trim().max(120).default(""),
  gender: z.enum(genderOptions).optional(),
  status: z.enum(["active", "archived", "all"]).default("active"),
  sort: z.enum(["newest", "name"]).default("newest"),
});
const editInput = patientInput
  .partial()
  .extend({ version: z.iso.datetime().optional() })
  .refine((input) => Object.keys(input).some((key) => key !== "version"));
const archiveInput = z.strictObject({ archived: z.boolean() });
const listFields = {
  id: true,
  uhid: true,
  fullName: true,
  dateOfBirth: true,
  gender: true,
  phone: true,
  createdAt: true,
  updatedAt: true,
  archivedAt: true,
} as const;
const profileFields = {
  ...listFields,
  address: true,
  emergencyContactName: true,
  emergencyContact: true,
} as const;
const notFound = "Patient not found in this hospital.";

function record(
  tx: Prisma.TransactionClient,
  user: Staff,
  entityId: string,
  action: string,
) {
  return tx.auditLog.create({
    data: {
      hospitalId: user.hospitalId,
      actorId: user.id,
      entityId,
      entityType: "Patient",
      action,
    },
  });
}
async function duplicate(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  fields: { fullName: string; dateOfBirth: Date; phone: string },
  exclude?: string,
) {
  return tx.patient.findFirst({
    where: {
      hospitalId,
      fullName: { equals: fields.fullName, mode: "insensitive" },
      dateOfBirth: fields.dateOfBirth,
      phone: fields.phone,
      ...(exclude ? { id: { not: exclude } } : {}),
    },
    select: { id: true, uhid: true },
  });
}
function conflict(existing: { id: string; uhid: string }) {
  return {
    error: {
      code: "DUPLICATE_PATIENT",
      message:
        "The same name, date of birth and phone are already registered under " +
        existing.uhid +
        ".",
      existingId: existing.id,
    },
  };
}

export const patientsRouter = Router();
patientsRouter.use(protectRequests, authenticate, authorize("patients.manage"));
patientsRouter.param("id", (_req, res, next, id) => {
  if (!z.uuid().safeParse(id).success)
    return fail(res, 400, "INVALID_ID", "Invalid patient ID.");
  next();
});
patientsRouter.get("/", async (req, res) => {
  const parsed = directory.safeParse(req.query);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_FILTER",
      "Check the search text, filters and page size.",
    );
  const { page, size, q, gender, status, sort } = parsed.data;
  const hospitalId = req.identity!.user.hospitalId;
  const term = q.replace(/[\\%_]/g, "\\$&");
  const digits = q.replace(/\D/g, "");
  const where: Prisma.PatientWhereInput = {
    hospitalId,
    gender,
    ...(status === "all"
      ? {}
      : { archivedAt: status === "active" ? null : { not: null } }),
    ...(q
      ? {
          OR: [
            { fullName: { contains: term, mode: "insensitive" } },
            { uhid: { contains: term, mode: "insensitive" } },
            ...(digits && /^[+\d().\s-]+$/.test(q)
              ? [{ phone: { contains: digits } }]
              : []),
          ],
        }
      : {}),
  };
  const [total, rows] = await db.$transaction(
    [
      db.patient.count({ where }),
      db.patient.findMany({
        where,
        select: listFields,
        orderBy: [
          sort === "name" ? { fullName: "asc" } : { createdAt: "desc" },
          { id: "asc" },
        ],
        skip: (page - 1) * size,
        take: size,
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  res.json({ data: { rows, total, page, size } });
});

patientsRouter.post("/", async (req, res) => {
  const input = patientInput.safeParse(req.body);
  if (!input.success)
    return fail(
      res,
      400,
      "INVALID_PATIENT",
      input.error.issues[0]?.message ?? "Invalid patient details.",
    );
  const user = req.identity!.user;
  const { hospitalId } = user;
  const fields = {
    ...input.data,
    dateOfBirth: new Date(input.data.dateOfBirth),
  };
  const result = await db.$transaction(async (tx) => {
    // Serialize allocations for this hospital alone. Throwing rolls the counter back with the insert.
    await tx.$queryRaw`SELECT id FROM "Hospital" WHERE id=${hospitalId}::uuid FOR UPDATE`;
    const match = await duplicate(tx, hospitalId, fields);
    if (match) return conflict(match);
    const hospital = await tx.hospital.update({
      where: { id: hospitalId },
      data: { lastPatientNumber: { increment: 1 } },
      select: { lastPatientNumber: true },
    });
    const uhid = "PAT-" + String(hospital.lastPatientNumber).padStart(6, "0");
    const data = await tx.patient.create({
      data: { ...fields, uhid, hospitalId },
      select: profileFields,
    });
    await record(tx, user, data.id, "PATIENT_REGISTERED");
    return { data };
  });
  res.status("error" in result ? 409 : 201).json(result);
});

patientsRouter.get("/:id", async (req, res) => {
  const data = await db.patient.findUnique({
    where: {
      hospitalId_id: {
        hospitalId: req.identity!.user.hospitalId,
        id: req.params.id,
      },
    },
    select: profileFields,
  });
  if (!data) return fail(res, 404, "NOT_FOUND", notFound);
  res.json({ data });
});

patientsRouter.patch("/:id", async (req, res) => {
  const input = editInput.safeParse(req.body);
  if (!input.success)
    return fail(
      res,
      400,
      "INVALID_PATIENT",
      input.error.issues[0]?.message ?? "Invalid patient details.",
    );
  const user = req.identity!.user;
  const { hospitalId } = user;
  const id = req.params.id;
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Hospital" WHERE id=${hospitalId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Patient" WHERE id=${id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
    const where = { hospitalId_id: { hospitalId, id } };
    const patient = await tx.patient.findUnique({
      where,
      select: profileFields,
    });
    if (!patient) return null;
    const { version, dateOfBirth, ...changes } = input.data;
    if (patient.archivedAt)
      return {
        error: {
          code: "ARCHIVED",
          message: "Restore the record before editing.",
        },
      };
    if (version && version !== patient.updatedAt.toISOString())
      return {
        error: {
          code: "STALE_RECORD",
          message: "This record changed. Refresh the profile before editing.",
        },
      };
    const fields = {
      ...changes,
      ...(dateOfBirth ? { dateOfBirth: new Date(dateOfBirth) } : {}),
    };
    const match = await duplicate(
      tx,
      hospitalId,
      { ...patient, ...fields },
      id,
    );
    if (match) return conflict(match);
    const data = await tx.patient.update({
      where,
      data: fields,
      select: profileFields,
    });
    await record(tx, user, id, "PATIENT_UPDATED");
    return { data };
  });
  if (!result) return fail(res, 404, "NOT_FOUND", notFound);
  res.status("error" in result ? 409 : 200).json(result);
});

patientsRouter.patch(
  "/:id/archive",
  authorize("patients.archive"),
  async (req, res) => {
    const input = archiveInput.safeParse(req.body);
    if (!input.success)
      return fail(res, 400, "INVALID_STATUS", "Choose archive or restore.");
    const user = req.identity!.user;
    const { hospitalId } = user;
    const id = String(req.params.id);
    const { archived } = input.data;
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Patient" WHERE id=${id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
      const where = { hospitalId_id: { hospitalId, id } };
      const patient = await tx.patient.findUnique({
        where,
        select: profileFields,
      });
      if (!patient) return null;
      if (Boolean(patient.archivedAt) === archived) return patient;
      const open =
        archived &&
        (await tx.patient.findFirst({
          where: {
            hospitalId,
            id,
            OR: [
              { admissions: { some: { hospitalId, status: "ADMITTED" } } },
              {
                appointments: {
                  some: {
                    hospitalId,
                    status: { in: ["BOOKED", "CONFIRMED", "CHECKED_IN"] },
                  },
                },
              },
            ],
          },
          select: { id: true },
        }));
      if (open) return "busy";
      const data = await tx.patient.update({
        where,
        data: { archivedAt: archived ? new Date() : null },
        select: profileFields,
      });
      await record(
        tx,
        user,
        id,
        archived ? "PATIENT_ARCHIVED" : "PATIENT_RESTORED",
      );
      return data;
    });
    if (!result) return fail(res, 404, "NOT_FOUND", notFound);
    if (result === "busy")
      return fail(
        res,
        409,
        "ACTIVE_CARE",
        "Close active appointments and admissions before archiving.",
      );
    res.json({ data: result });
  },
);

patientsRouter.get(
  "/:id/history/:section",
  async (req, res, next) => {
    if (["appointments", "admissions"].includes(req.params.section))
      return next();
    return authorize("patients.history")(req, res, next);
  },
  async (req, res) => {
    const query = z.strictObject(paging).safeParse(req.query);
    const section = z.enum(sections).safeParse(req.params.section);
    if (!query.success || !section.success)
      return fail(
        res,
        400,
        "INVALID_HISTORY",
        "Check the history section and pagination.",
      );
    const hospitalId = req.identity!.user.hospitalId;
    const id = req.params.id;
    const patient = await db.patient.findUnique({
      where: { hospitalId_id: { hospitalId, id } },
      select: { id: true },
    });
    if (!patient) return fail(res, 404, "NOT_FOUND", notFound);
    const { page, size } = query.data;
    const rows = await getHistory(section.data, hospitalId, id, page, size);
    res.json({
      data: { rows: rows.slice(0, size), hasMore: rows.length > size, page },
    });
  },
);

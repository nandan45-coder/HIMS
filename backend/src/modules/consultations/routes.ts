import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client.js";
import { db } from "../../db.js";
import {
  authenticate,
  authorize,
  fail,
  protectRequests,
} from "../auth/access.js";
import {
  audit,
  issue,
  paging,
  respond,
  search,
  visitScope,
} from "../opd/common.js";
import { consultationInput, views } from "../../../../shared/consultations.js";

const person = { select: { id: true, name: true } };
const noteFields = {
  id: true,
  revision: true,
  symptoms: true,
  diagnosis: true,
  notes: true,
  advice: true,
  prescription: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
  author: person,
  editor: person,
} as const;
const patient = { id: true, uhid: true, fullName: true };
const visitFields = {
  id: true,
  department: true,
  status: true,
  startsAt: true,
  endsAt: true,
  doctor: {
    select: { id: true, name: true, specialty: true, department: true },
  },
  patient: { select: patient },
} as const;
const missing = issue(
  404,
  "VISIT_NOT_FOUND",
  "This appointment is not available to you.",
);
const filters = z.strictObject({
  ...paging,
  q: search,
  view: z.enum(views).default("queue"),
});
export const consultationsRouter = Router();
consultationsRouter.use(
  protectRequests,
  authenticate,
  authorize("consultations.manage", "consultations.assigned"),
);
consultationsRouter.param("appointmentId", (_req, res, next, id) => {
  if (!z.uuid().safeParse(id).success)
    return fail(res, 400, "INVALID_ID", "Invalid appointment ID.");
  next();
});
consultationsRouter.get("/", async (req, res) => {
  const parsed = filters.safeParse(req.query);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_FILTER",
      "Check the search, view and pagination.",
    );
  const { view, page, size, q } = parsed.data;
  const user = req.identity!.user;
  const where: Prisma.AppointmentWhereInput = {
    ...visitScope(user),
    status: view === "completed" ? "COMPLETED" : "CHECKED_IN",
    consultation: view === "queue" ? null : { isNot: null },
    ...(q
      ? {
          patient: {
            hospitalId: user.hospitalId,
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { uhid: { contains: q, mode: "insensitive" } },
            ],
          },
        }
      : {}),
  };
  const [total, found] = await db.$transaction(
    [
      db.appointment.count({ where }),
      db.appointment.findMany({
        where,
        select: visitFields,
        orderBy: [
          { startsAt: view === "queue" ? "asc" : "desc" },
          { id: "asc" },
        ],
        skip: (page - 1) * size,
        take: size,
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  const rows = found.map((row) => ({
    ...row,
    department: row.department ?? row.doctor.department,
  }));
  res.json({ data: { rows, total, page, size } });
});
consultationsRouter.get("/:appointmentId", async (req, res) => {
  const row = await db.appointment.findFirst({
    where: {
      ...visitScope(req.identity!.user),
      id: req.params.appointmentId,
      status: { in: ["CHECKED_IN", "COMPLETED"] },
    },
    select: {
      ...visitFields,
      reason: true,
      hospital: { select: { name: true } },
      patient: { select: { ...patient, dateOfBirth: true, gender: true } },
      consultation: { select: noteFields },
    },
  });
  if (!row) return respond(res, missing);
  if (row.status === "COMPLETED" && !row.consultation)
    return fail(
      res,
      404,
      "NO_CONSULTATION",
      "No consultation was recorded for this earlier visit.",
    );
  res.json({
    data: { ...row, department: row.department ?? row.doctor.department },
  });
});
consultationsRouter.put("/:appointmentId", async (req, res) => {
  const parsed = consultationInput.safeParse(req.body);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_CONSULTATION",
      parsed.error.issues[0]!.message,
    );
  const { complete, revision, ...content } = parsed.data;
  const user = req.identity!.user;
  const { hospitalId } = user,
    appointmentId = req.params.appointmentId;
  const result = await db.$transaction(async (tx) => {
    // A visit may have no note yet. Lock its parent to serialize first saves, edits and completion.
    await tx.$queryRaw`SELECT id FROM "Appointment" WHERE "hospitalId"=${hospitalId}::uuid AND id=${appointmentId}::uuid FOR UPDATE`;
    const visit = await tx.appointment.findFirst({
      where: { ...visitScope(user), id: appointmentId },
      select: {
        status: true,
        consultation: {
          select: {
            revision: true,
            completedAt: true,
          },
        },
      },
    });
    if (!visit) return missing;
    const previous = visit.consultation;
    if (visit.status !== "CHECKED_IN" || previous?.completedAt)
      return issue(
        409,
        "VISIT_LOCKED",
        "Only checked-in visits can be edited. Completed consultations are read-only.",
      );
    if ((previous?.revision ?? 0) !== revision)
      return issue(
        409,
        "STALE_CONSULTATION",
        "Someone else updated this consultation. Reopen it to review the latest version.",
      );
    const data = {
      ...content,
      editorId: user.id,
      completedAt: complete ? new Date() : null,
    };
    const saved = previous
      ? await tx.consultation.update({
          where: { hospitalId_appointmentId: { hospitalId, appointmentId } },
          data: { ...data, revision: { increment: 1 } },
          select: noteFields,
        })
      : await tx.consultation.create({
          data: { ...data, hospitalId, appointmentId, authorId: user.id },
          select: noteFields,
        });
    await audit(
      tx,
      user,
      "Consultation",
      saved.id,
      complete ? "CONSULTATION_COMPLETED" : "CONSULTATION_DRAFT_SAVED",
      { appointmentId, revision: saved.revision },
    );
    if (complete) {
      await tx.appointment.update({
        where: { hospitalId_id: { hospitalId, id: appointmentId } },
        data: { status: "COMPLETED" },
      });
      await audit(
        tx,
        user,
        "Appointment",
        appointmentId,
        "APPOINTMENT_STATUS_CHANGED",
        { from: "CHECKED_IN", to: "COMPLETED", consultationId: saved.id },
      );
    }
    return { data: saved };
  });
  respond(res, result);
});

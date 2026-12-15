import { Router } from "express";
import { z } from "zod";
import { db } from "../../db.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  authenticate,
  authorize,
  fail,
  protectRequests,
} from "../auth/access.js";
import {
  bookingInput,
  day,
  schedule,
  status,
  transitions,
} from "../../../../shared/opd.js";
import {
  active,
  audit,
  issue,
  lockDoctor,
  paging,
  respond,
  search,
  slots,
  windowFor,
  visitScope,
} from "./common.js";

const fields = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  department: true,
  doctor: {
    select: { id: true, name: true, specialty: true, department: true },
  },
  patient: { select: { id: true, fullName: true, uhid: true } },
} as const;
function visit<
  T extends { department: string | null; doctor: { department: string } },
>(row: T) {
  return { ...row, department: row.department ?? row.doctor.department };
}
const filters = z.strictObject({
  ...paging,
  q: search,
  patientId: z.uuid().optional(),
  doctorId: z.uuid().optional(),
  department: z.string().trim().max(100).optional(),
  date: day.optional(),
  status: status.optional(),
});
const missing = issue(404, "APPOINTMENT_NOT_FOUND", "Appointment not found.");
const conflict = issue(
  409,
  "SLOT_TAKEN",
  "This slot has just been taken. Choose another time.",
);
const manage = authorize("appointments.manage");
export const appointmentsRouter = Router();
appointmentsRouter.use(
  protectRequests,
  authenticate,
  authorize("appointments.manage", "appointments.assigned"),
);
appointmentsRouter.param("id", (_req, res, next, id) => {
  if (!z.uuid().safeParse(id).success)
    return fail(res, 400, "INVALID_ID", "Invalid appointment ID.");
  next();
});
appointmentsRouter.get("/", async (req, res) => {
  const parsed = filters.safeParse(req.query);
  if (!parsed.success)
    return fail(
      res,
      400,
      "INVALID_FILTER",
      "Check the date, filters and pagination.",
    );
  const { q, doctorId, patientId, department, date, status, page, size } =
    parsed.data;
  const user = req.identity!.user;
  const where: Prisma.AppointmentWhereInput = {
    ...visitScope(user),
    doctorId,
    patientId,
    department,
    status,
    ...(date ? { startsAt: windowFor(date) } : {}),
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
  const [total, rows] = await db.$transaction(
    [
      db.appointment.count({ where }),
      db.appointment.findMany({
        where,
        select: fields,
        orderBy: [{ startsAt: date ? "asc" : "desc" }, { id: "asc" }],
        skip: (page - 1) * size,
        take: size,
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  res.json({ data: { rows: rows.map(visit), page, size, total } });
});
appointmentsRouter.get("/:id", async (req, res) => {
  const row = await db.appointment.findFirst({
    where: { ...visitScope(req.identity!.user), id: req.params.id },
    select: { ...fields, reason: true, consultation: { select: { id: true } } },
  });
  if (!row) return respond(res, missing);
  const { consultation, ...details } = row;
  const showSummary =
    row.status === "COMPLETED" && req.identity!.user.role !== "RECEPTION";
  respond(res, {
    data: {
      ...visit(details),
      ...(showSummary ? { hasConsultation: !!consultation } : {}),
    },
  });
});
appointmentsRouter.post("/", manage, async (req, res) => {
  const parsed = bookingInput.safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_BOOKING", parsed.error.issues[0]!.message);
  const user = req.identity!.user;
  const { hospitalId } = user;
  const { doctorId, patientId, department, date, time, reason } = parsed.data;
  const result = await db
    .$transaction(async (tx) => {
      // Serialize against changes to the doctor's hours, deactivation and patient archival.
      await lockDoctor(tx, hospitalId, doctorId);
      const doctor = await tx.doctor.findFirst({
        where: { hospitalId, id: doctorId, active: true },
        select: { department: true, availability: true },
      });
      if (!doctor)
        return issue(
          404,
          "DOCTOR_NOT_FOUND",
          "Choose an active doctor in this hospital.",
        );
      if (doctor.department !== department)
        return issue(
          400,
          "DEPARTMENT_MISMATCH",
          "Choose a doctor from the selected department.",
        );
      await tx.$queryRaw`SELECT id FROM "Patient" WHERE id=${patientId}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
      const patient = await tx.patient.findFirst({
        where: { hospitalId, id: patientId, archivedAt: null },
        select: { id: true },
      });
      if (!patient)
        return issue(
          404,
          "PATIENT_NOT_FOUND",
          "Choose an active patient in this hospital.",
        );
      const hours = schedule.safeParse(doctor.availability);
      const slot = hours.success
        ? slots(date, hours.data).find((s) => s.time === time)
        : undefined;
      if (!slot || slot.startsAt.getTime() <= Date.now())
        return issue(
          400,
          "INVALID_SLOT",
          "Select a future slot during the doctor's working hours.",
        );
      const { startsAt, endsAt } = slot;
      const used = await tx.appointment.findFirst({
        where: {
          hospitalId,
          doctorId,
          status: { in: active },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { id: true },
      });
      if (used) return conflict;
      // The PostgreSQL exclusion constraint also covers inserts from other writers.
      const created = await tx.appointment.create({
        data: {
          hospitalId,
          patientId,
          doctorId,
          department,
          startsAt,
          endsAt,
          reason,
        },
        select: { ...fields, reason: true },
      });
      await audit(tx, user, "Appointment", created.id, "APPOINTMENT_BOOKED", {
        doctorId,
        patientId,
        startsAt: startsAt.toISOString(),
        status: created.status,
      });
      return { data: visit(created) };
    })
    .catch((error: unknown) => {
      if (
        error instanceof Error &&
        error.message.includes("doctor_booking_overlap")
      )
        return conflict;
      throw error;
    });
  respond(res, result, 201);
});
appointmentsRouter.patch("/:id/status", manage, async (req, res) => {
  const parsed = z.strictObject({ status }).safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_STATUS", "Choose a valid status.");
  const user = req.identity!.user;
  const { hospitalId } = user,
    id = req.params.id;
  const next = parsed.data.status;
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id=${id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
    const current = await tx.appointment.findFirst({
      where: { id, hospitalId },
      select: { status: true },
    });
    if (!current) return missing;
    if (!transitions[current.status].includes(next))
      return issue(
        409,
        "INVALID_TRANSITION",
        "This change is unavailable for the current visit status. Refresh the appointment.",
      );
    const updated = await tx.appointment.update({
      where: { hospitalId_id: { hospitalId, id } },
      data: { status: next },
      select: { ...fields, reason: true },
    });
    await audit(tx, user, "Appointment", id, "APPOINTMENT_STATUS_CHANGED", {
      from: current.status,
      to: next,
    });
    return { data: visit(updated) };
  });
  respond(res, result);
});

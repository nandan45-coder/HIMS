import { Router } from "express";
import { z } from "zod";
import { db } from "../../db.js";
import {
  authenticate,
  authorize,
  fail,
  protectRequests,
} from "../auth/access.js";
import {
  doctorInput,
  newDoctor,
  schedule,
  day,
  localStamp,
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
} from "./common.js";

const fields = {
  id: true,
  name: true,
  department: true,
  specialty: true,
  phone: true,
  email: true,
  availability: true,
  active: true,
  updatedAt: true,
};
const directory = z.strictObject({
  ...paging,
  q: search,
  department: z.string().trim().max(100).optional(),
  status: z.enum(["active", "inactive", "all"]).default("active"),
});
const edit = doctorInput.extend({ version: z.iso.datetime() });
const missing = issue(
  404,
  "DOCTOR_NOT_FOUND",
  "Doctor not found in this hospital.",
);
const manage = authorize("doctors.manage");
export const doctorsRouter = Router();
doctorsRouter.use(
  protectRequests,
  authenticate,
  authorize("doctors.manage", "doctors.read"),
);
doctorsRouter.param("id", (_req, res, next, id) => {
  if (!z.uuid().safeParse(id).success)
    return fail(res, 400, "INVALID_ID", "Invalid doctor ID.");
  next();
});
doctorsRouter.get("/", async (req, res) => {
  const parsed = directory.safeParse(req.query);
  if (!parsed.success)
    return fail(res, 400, "INVALID_FILTER", "Check filters and pagination.");
  const { page, size, q, department, status } = parsed.data;
  const hospitalId = req.identity!.user.hospitalId;
  const where = {
    hospitalId,
    department,
    active: status === "all" ? undefined : status === "active",
    ...(q
      ? {
          OR: ["name", "specialty", "department", "phone", "email"].map(
            (key) => ({ [key]: { contains: q, mode: "insensitive" } }),
          ),
        }
      : {}),
  };
  const [total, rows] = await db.$transaction(
    [
      db.doctor.count({ where }),
      db.doctor.findMany({
        where,
        select: fields,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (page - 1) * size,
        take: size,
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  res.json({ data: { rows, total, page, size } });
});
doctorsRouter.get("/options", async (req, res) => {
  const hospitalId = req.identity!.user.hospitalId;
  const rows = await db.doctor.findMany({
    where: { hospitalId },
    select: {
      id: true,
      name: true,
      department: true,
      specialty: true,
      active: true,
    },
    orderBy: [{ department: "asc" }, { name: "asc" }],
  });
  const previous = await db.appointment.groupBy({
    where: { hospitalId, department: { not: null } },
    by: ["department"],
  });
  res.json({
    data: {
      rows,
      departments: [
        ...new Set([
          ...rows.map((r) => r.department),
          ...previous.map((r) => r.department).filter(Boolean),
        ]),
      ].sort(),
    },
  });
});
doctorsRouter.get("/accounts", manage, async (req, res) => {
  const data = await db.user.findMany({
    where: {
      hospitalId: req.identity!.user.hospitalId,
      role: "DOCTOR",
      active: true,
      doctor: null,
    },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
  res.json({ data });
});
doctorsRouter.get("/:id", async (req, res) => {
  const data = await db.doctor.findFirst({
    where: { id: req.params.id, hospitalId: req.identity!.user.hospitalId },
    select: fields,
  });
  respond(res, data ? { data } : missing);
});
doctorsRouter.post("/", manage, async (req, res) => {
  const parsed = newDoctor.safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_DOCTOR", parsed.error.issues[0]!.message);
  const user = req.identity!.user;
  const { hospitalId } = user;
  const { userId, ...profile } = parsed.data;
  const result = await db.$transaction(async (tx) => {
    if (userId) {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
      const account = await tx.user.findFirst({
        where: {
          id: userId,
          hospitalId,
          active: true,
          role: "DOCTOR",
          doctor: null,
        },
        select: { id: true },
      });
      if (!account)
        return issue(
          409,
          "UNAVAILABLE_ACCOUNT",
          "Choose an active, unlinked doctor account in this hospital.",
        );
    }
    const data = await tx.doctor.create({
      data: { hospitalId, ...profile, userId },
      select: fields,
    });
    await audit(
      tx,
      user,
      "Doctor",
      data.id,
      "DOCTOR_CREATED",
      userId ? { userId } : undefined,
    );
    return { data };
  });
  respond(res, result, 201);
});
doctorsRouter.patch("/:id", manage, async (req, res) => {
  const parsed = edit.safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_DOCTOR", parsed.error.issues[0]!.message);
  const user = req.identity!.user;
  const { hospitalId } = user,
    id = req.params.id;
  const { version, ...profile } = parsed.data;
  const result = await db.$transaction(async (tx) => {
    await lockDoctor(tx, hospitalId, id);
    const record = await tx.doctor.findFirst({
      where: { hospitalId, id },
      select: fields,
    });
    if (!record) return missing;
    if (record.updatedAt.toISOString() !== version)
      return issue(
        409,
        "STALE_RECORD",
        "This profile changed. Reopen it before editing.",
      );
    const upcoming = await tx.appointment.findMany({
      where: {
        hospitalId,
        doctorId: id,
        status: { in: active },
        startsAt: { gte: new Date() },
      },
      select: { startsAt: true, endsAt: true },
    });
    if (
      upcoming.some(
        (appt) =>
          record.department !== profile.department ||
          !slots(
            localStamp(appt.startsAt).slice(0, 10),
            profile.availability,
          ).some(
            (s) =>
              s.startsAt.getTime() === appt.startsAt.getTime() &&
              s.endsAt.getTime() === appt.endsAt.getTime(),
          ),
      )
    )
      return issue(
        409,
        "SCHEDULE_CONFLICT",
        "This change conflicts with a future appointment. Keep its department and slot available.",
      );
    const data = await tx.doctor.update({
      where: { hospitalId_id: { id, hospitalId } },
      data: profile,
      select: fields,
    });
    await audit(tx, user, "Doctor", id, "DOCTOR_UPDATED");
    return { data };
  });
  respond(res, result);
});
doctorsRouter.patch("/:id/active", manage, async (req, res) => {
  const input = z.strictObject({ active: z.boolean() }).safeParse(req.body);
  if (!input.success)
    return fail(res, 400, "INVALID_STATUS", "Choose an active status.");
  const user = req.identity!.user;
  const { hospitalId } = user,
    id = req.params.id;
  const result = await db.$transaction(async (tx) => {
    await lockDoctor(tx, hospitalId, id);
    const record = await tx.doctor.findFirst({
      where: { hospitalId, id },
      select: fields,
    });
    if (!record) return missing;
    if (input.data.active === record.active) return { data: record };
    if (
      !input.data.active &&
      (await tx.doctor.findFirst({
        where: {
          hospitalId,
          id,
          OR: [
            { appointments: { some: { hospitalId, status: { in: active } } } },
            { admissions: { some: { hospitalId, status: "ADMITTED" } } },
          ],
        },
        select: { id: true },
      }))
    )
      return issue(
        409,
        "ACTIVE_CARE",
        "Close active appointments and admissions before deactivating this doctor.",
      );
    const data = await tx.doctor.update({
      where: { hospitalId_id: { hospitalId, id } },
      data: input.data,
      select: fields,
    });
    await audit(
      tx,
      user,
      "Doctor",
      id,
      data.active ? "DOCTOR_REACTIVATED" : "DOCTOR_DEACTIVATED",
    );
    return { data };
  });
  respond(res, result);
});
doctorsRouter.get("/:id/slots", async (req, res) => {
  const parsed = z.strictObject({ date: day }).safeParse(req.query);
  if (!parsed.success)
    return fail(res, 400, "INVALID_DATE", "Select a valid date.");
  const { date } = parsed.data;
  const hospitalId = req.identity!.user.hospitalId,
    doctorId = req.params.id;
  const doctor = await db.doctor.findFirst({
    where: { hospitalId, id: doctorId, active: true },
    select: { availability: true },
  });
  if (!doctor) return respond(res, missing);
  const hours = schedule.safeParse(doctor.availability);
  if (!hours.success)
    return fail(
      res,
      409,
      "NO_HOURS",
      "This doctor has no configured availability.",
    );
  const span = windowFor(date);
  const visits = await db.appointment.findMany({
    where: {
      hospitalId,
      doctorId,
      status: { in: active },
      startsAt: { lt: span.lt },
      endsAt: { gt: span.gte },
    },
    select: { startsAt: true, endsAt: true },
  });
  const times = slots(date, hours.data)
    .filter(
      (slot) =>
        slot.startsAt.getTime() > Date.now() &&
        !visits.some(
          (v) => v.startsAt < slot.endsAt && v.endsAt > slot.startsAt,
        ),
    )
    .map((s) => s.time);
  res.json({ data: { times, hours: hours.data } });
});

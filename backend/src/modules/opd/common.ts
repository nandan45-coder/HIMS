import { z } from "zod";
import type { Response } from "express";
import type { Prisma } from "../../../generated/prisma/client.js";
import { fail, type Staff } from "../auth/access.js";
import {
  instant,
  slotsFor,
  type Schedule,
  type Status,
} from "../../../../shared/opd.js";

export function visitScope(user: Staff) {
  const { hospitalId } = user;
  return {
    hospitalId,
    ...(user.role === "DOCTOR"
      ? { doctor: { hospitalId, userId: user.id, active: true } }
      : {}),
  };
}
export const active: Status[] = ["BOOKED", "CONFIRMED", "CHECKED_IN"];
export const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  size: z.coerce.number().int().min(1).max(50).default(10),
};
export const search = z
  .string()
  .trim()
  .max(120)
  .optional()
  .transform((v) => v?.replace(/[\\%_]/g, "\\$&"));
export function audit(
  tx: Prisma.TransactionClient,
  user: Staff,
  entityType:
    | "Doctor"
    | "Appointment"
    | "Consultation"
    | "Ward"
    | "Bed"
    | "Admission"
    | "Bill"
    | "Payment"
    | "Hospital",
  entityId: string,
  action: string,
  metadata?: Prisma.InputJsonObject,
) {
  return tx.auditLog.create({
    data: {
      hospitalId: user.hospitalId,
      actorId: user.id,
      entityType,
      entityId,
      action,
      metadata,
    },
  });
}
export async function lockDoctor(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  id: string,
) {
  await tx.$queryRaw`SELECT id FROM "Doctor" WHERE id=${id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
}
export function windowFor(date: string) {
  const gte = instant(date);
  return { gte, lt: new Date(gte.getTime() + 86400000) };
}
export function slots(date: string, hours: Schedule) {
  return slotsFor(date, hours).map((time) => {
    const startsAt = instant(date, time);
    return {
      time,
      startsAt,
      endsAt: new Date(startsAt.getTime() + hours.duration * 60000),
    };
  });
}
export function issue(status: number, code: string, message: string) {
  return { status, code, message };
}
export function respond(
  res: Response,
  result: { data: unknown } | ReturnType<typeof issue>,
  success = 200,
) {
  if ("data" in result) return res.status(success).json(result);
  return fail(res, result.status, result.code, result.message);
}

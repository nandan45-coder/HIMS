import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { beforeAll, afterAll, vi } from "vitest";
import { createApp } from "../src/app.js";
import { db } from "../src/db.js";
import { cookie, digest, tenantSlug } from "../src/modules/auth/access.js";

export const hospitalId = randomUUID(),
  other = randomUUID();
export const api = request(createApp());
const tokens = {
  ADMIN: randomBytes(32).toString("base64url"),
  RECEPTION: randomBytes(32).toString("base64url"),
  DOCTOR: randomBytes(32).toString("base64url"),
  NURSE: randomBytes(32).toString("base64url"),
  BILLING: randomBytes(32).toString("base64url"),
  LAB: randomBytes(32).toString("base64url"),
};
export function headers(role: keyof typeof tokens = "ADMIN") {
  const token = tokens[role];
  return {
    Cookie: cookie + "=" + token,
    "X-HIMS-Request": "1",
    "X-CSRF-Token": digest("csrf:" + token),
  };
}
beforeAll(async () => {
  await db.hospital.createMany({
    data: [
      { id: hospitalId, slug: tenantSlug, name: "Test directory" },
      { id: other, slug: other, name: "Separate test hospital" },
    ],
  });
  for (const role of Object.keys(tokens) as (keyof typeof tokens)[]) {
    const user = await db.user.create({
      data: {
        role,
        hospitalId,
        name: role,
        email: role.toLowerCase() + "@example.invalid",
        passwordHash: "disabled",
      },
    });
    await db.session.create({
      data: {
        hospitalId,
        userId: user.id,
        tokenHash: digest(tokens[role]),
        expiresAt: new Date(Date.now() + 600000),
      },
    });
  }
});
afterAll(async () => {
  const where = { hospitalId: { in: [hospitalId, other] } };
  await db.$transaction([
    db.auditLog.deleteMany({ where }),
    db.session.deleteMany({ where }),
    db.payment.deleteMany({ where }),
    db.billItem.deleteMany({ where }),
    db.bill.deleteMany({ where }),
    db.discharge.deleteMany({ where }),
    db.admission.deleteMany({ where }),
    db.bed.deleteMany({ where }),
    db.ward.deleteMany({ where }),
    db.consultation.deleteMany({ where }),
    db.appointment.deleteMany({ where }),
    db.doctor.deleteMany({ where }),
    db.patient.deleteMany({ where }),
    db.user.deleteMany({ where }),
    db.hospital.deleteMany({ where: { id: where.hospitalId } }),
  ]);
  await db.$disconnect();
  vi.unstubAllEnvs();
});

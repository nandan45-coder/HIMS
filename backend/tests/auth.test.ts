import { createHmac, randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { it, expect, afterAll } from "vitest";
import { createApp } from "../src/app.js";
import { db } from "../src/db.js";
import { digest } from "../src/modules/auth/access.js";

const app = createApp();
const client = request(app);
const base = "/api/v1";
const headers = { "X-HIMS-Request": "1" };
const suffix = randomUUID() + "@example.invalid";
function credentials(role: string) {
  const email = role + "@demo.invalid";
  return {
    email,
    password: createHmac("sha256", process.env.DEMO_ACCOUNT_KEY!)
      .update(email)
      .digest("base64url")
      .slice(0, 18),
  };
}
async function login(input = credentials("admin")) {
  const agent = request.agent(app);
  const logged = await agent
    .post(base + "/auth/login")
    .set(headers)
    .send(input)
    .expect(200);
  const secure = { ...headers, "X-CSRF-Token": logged.body.data.csrf };
  const cookie = logged.headers["set-cookie"]?.[0] as string;
  return { agent, secure, cookie, session: logged.body.data };
}
afterAll(async () => {
  // Only this run's randomized fixture accounts are removed.
  const users = await db.user.findMany({
    where: { email: { endsWith: suffix } },
    select: { id: true },
  });
  await db.auditLog.deleteMany({
    where: { actorId: { in: users.map((u) => u.id) } },
  });
  await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await db.hospital.deleteMany({ where: { slug: suffix } });
  await db.$disconnect();
});
it("denies anonymous requests and rejects invalid credentials and origins", async () => {
  await client.get(base + "/users").expect(401);
  await client.get(base + "/auth/me").expect(401);
  await client
    .post(base + "/auth/login")
    .send({})
    .expect(403);
  await client
    .post(base + "/auth/login")
    .set(headers)
    .set("Origin", "https://example.invalid")
    .send({})
    .expect(403);
  await client
    .post(base + "/auth/login")
    .set(headers)
    .send({})
    .expect(400);
  const attempt = await client
    .post(base + "/auth/login")
    .set(headers)
    .send({ email: "admin@demo.invalid", password: "wrong" })
    .expect(401);
  expect(attempt.body.error.code).toBe("LOGIN_FAILED");
});
it("sets an HttpOnly cookie, checks the session CSRF token and revokes on logout", async () => {
  const { agent, secure, cookie, session } = await login();
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("SameSite=Strict");
  expect(session.user).not.toHaveProperty("passwordHash");
  await agent.get(base + "/auth/me").expect(200);
  await agent
    .post(base + "/auth/logout")
    .set(headers)
    .send({})
    .expect(403);
  await agent
    .post(base + "/auth/logout")
    .set(secure)
    .send({})
    .expect(200);
  await client
    .get(base + "/auth/me")
    .set("Cookie", cookie.split(";")[0]!)
    .expect(401);
});
it("refuses expired sessions", async () => {
  const { agent, cookie } = await login();
  const token = cookie.split(";")[0]!.split("=")[1]!;
  await db.session.update({
    where: { tokenHash: digest(token) },
    data: { expiresAt: new Date(0) },
  });
  await agent.get(base + "/auth/me").expect(401);
});
it.each(["reception", "doctor", "billing", "nurse", "lab"])(
  "denies user administration to %s",
  async (role) => {
    const { agent, secure, session } = await login(credentials(role));
    expect(session.user.role).toBe(role.toUpperCase());
    await agent.get(base + "/users").expect(403);
    await agent
      .post(base + "/users")
      .set(secure)
      .send({})
      .expect(403);
    if (role !== "doctor")
      await agent.get(base + "/assigned/consultations").expect(403);
    await agent
      .post(base + "/auth/logout")
      .set(secure)
      .send({})
      .expect(200);
  },
);
it("scopes staff to the session hospital, rejects self-demotion and injected ownership", async () => {
  const { agent, secure, session } = await login();
  const other = await db.hospital.create({
    data: { name: "Isolation test", slug: suffix },
  });
  const foreign = await db.user.create({
    data: {
      hospitalId: other.id,
      email: "other-" + suffix,
      name: "Foreign",
      role: "LAB",
      passwordHash: randomUUID(),
    },
  });
  const list = await agent.get(base + "/users").expect(200);
  expect(
    list.body.data.every(
      (u: { hospitalId: string }) => u.hospitalId === session.user.hospitalId,
    ),
  ).toBe(true);
  expect(list.text).not.toContain("passwordHash");
  await agent
    .post(base + "/users")
    .set(secure)
    .send({
      hospitalId: other.id,
      email: "test-" + suffix,
      name: "Test",
      role: "NURSE",
    })
    .expect(400);
  await agent
    .patch(base + "/users/" + foreign.id)
    .set(secure)
    .send({ active: false })
    .expect(404);
  await agent
    .patch(base + "/users/" + session.user.id)
    .set(secure)
    .send({ role: "NURSE" })
    .expect(403);
  await agent
    .post(base + "/auth/logout")
    .set(secure)
    .send({})
    .expect(200);
});
it("restricts doctor records to the linked profile even when another ID is supplied", async () => {
  const { agent, secure, session } = await login(credentials("doctor"));
  const { hospitalId, id: userId } = session.user;
  const doctor = await db.doctor.findFirstOrThrow({
    where: { hospitalId, userId },
  });
  const patient = await db.patient.findFirstOrThrow({
    where: { hospitalId, uhid: "DEMO-001" },
  });
  const other = await db.doctor.create({
    data: {
      hospitalId,
      name: "Test only",
      department: "Test",
      specialty: "Test",
    },
  });
  const ids = [randomUUID(), randomUUID()];
  try {
    for (const [i, doctorId] of [doctor.id, other.id].entries()) {
      const appointment = await db.appointment.create({
        data: {
          id: ids[i]!,
          hospitalId,
          doctorId,
          patientId: patient.id,
          status: "COMPLETED",
          startsAt: new Date("2020-01-01T08:00:00Z"),
          endsAt: new Date("2020-01-01T09:00:00Z"),
        },
      });
      await db.consultation.create({
        data: {
          hospitalId,
          appointmentId: appointment.id,
          notes: "Fictional visit",
        },
      });
    }
    for (const resource of ["appointments", "consultations"]) {
      const result = await agent
        .get(base + "/assigned/" + resource + "?doctorId=" + other.id)
        .expect(200);
      expect(result.text).toContain(ids[0]);
      expect(result.text).not.toContain(ids[1]);
    }
  } finally {
    await db.consultation.deleteMany({ where: { appointmentId: { in: ids } } });
    await db.appointment.deleteMany({ where: { id: { in: ids } } });
    await db.doctor.delete({ where: { id: other.id } });
    await agent
      .post(base + "/auth/logout")
      .set(secure)
      .send({})
      .expect(200);
  }
});
it("creates, rotates credentials, changes roles, resets and deactivates with audit history", async () => {
  const admin = await login();
  const email = "staff-" + suffix;
  const input = { name: "Test Staff", email, role: "NURSE" };
  const created = await admin.agent
    .post(base + "/users")
    .set(admin.secure)
    .send(input)
    .expect(201);
  await admin.agent
    .post(base + "/users")
    .set(admin.secure)
    .send(input)
    .expect(409);
  const { temporaryPassword, user } = created.body.data;
  const record = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  expect(record.passwordHash.startsWith("$argon2id$")).toBe(true);
  const temp = await login({ email, password: temporaryPassword });
  expect(temp.session.user.mustChangePassword).toBe(true);
  await temp.agent.get(base + "/users").expect(403);
  const password = randomBytes(18).toString("hex");
  await temp.agent
    .post(base + "/auth/change-password")
    .set(temp.secure)
    .send({ currentPassword: temporaryPassword, newPassword: password })
    .expect(200);
  await temp.agent.get(base + "/auth/me").expect(401);
  const owner = await login({ email, password });
  const url = base + "/users/" + user.id;
  await admin.agent
    .patch(url)
    .set(admin.secure)
    .send({ role: "BILLING" })
    .expect(200);
  await owner.agent.get(base + "/auth/me").expect(401);
  const billing = await login({ email, password });
  expect(billing.session.permissions).toContain("payments.verify");
  await admin.agent
    .post(url + "/reset-password")
    .set(admin.secure)
    .send({ adminPassword: "wrong" })
    .expect(403);
  const reset = await admin.agent
    .post(url + "/reset-password")
    .set(admin.secure)
    .send({ adminPassword: credentials("admin").password })
    .expect(200);
  await billing.agent.get(base + "/auth/me").expect(401);
  const updated = { email, password: reset.body.data.temporaryPassword };
  const replacement = await login(updated);
  expect(replacement.session.user.mustChangePassword).toBe(true);
  await admin.agent
    .patch(url)
    .set(admin.secure)
    .send({ active: false })
    .expect(200);
  await replacement.agent.get(base + "/auth/me").expect(401);
  await client
    .post(base + "/auth/login")
    .set(headers)
    .send(updated)
    .expect(401);
  await admin.agent
    .patch(url)
    .set(admin.secure)
    .send({ active: true })
    .expect(200);
  const history = await db.auditLog.findMany({ where: { entityId: user.id } });
  expect(history.map((row) => row.action)).toEqual(
    expect.arrayContaining([
      "USER_CREATED",
      "PASSWORD_CHANGED",
      "ROLE_CHANGED",
      "PASSWORD_RESET",
      "USER_DEACTIVATED",
      "USER_ACTIVATED",
    ]),
  );
  expect(JSON.stringify(history).includes(password)).toBe(false);
  await admin.agent
    .post(base + "/auth/logout")
    .set(admin.secure)
    .send({})
    .expect(200);
}, 20000);

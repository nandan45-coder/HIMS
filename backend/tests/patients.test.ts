import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { createApp } from "../src/app.js";
import { db } from "../src/db.js";
import { cookie, digest, tenantSlug } from "../src/modules/auth/access.js";
import { sections, patientSchema } from "../../shared/patients.js";

vi.hoisted(() => vi.stubEnv("HOSPITAL_SLUG", crypto.randomUUID()));
const hospitalId = randomUUID(),
  other = randomUUID();
const api = request(createApp());
const base = "/api/v1/patients";
const sample = {
  fullName: "Test Patient",
  dateOfBirth: "2000-02-29",
  phone: "+1 (202) 555-0116",
  gender: "Female",
};
const tokens = {
  ADMIN: randomBytes(32).toString("base64url"),
  RECEPTION: randomBytes(32).toString("base64url"),
  LAB: randomBytes(32).toString("base64url"),
};
function headers(role: keyof typeof tokens = "ADMIN") {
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
async function register(fullName: string) {
  const result = await api
    .post(base)
    .set(headers("RECEPTION"))
    .send({ ...sample, fullName, address: "Demo Lane" })
    .expect(201);
  return patientSchema.parse(result.body.data);
}
it("allocates distinct UHIDs concurrently and blocks competing duplicates", async () => {
  const patients = await Promise.all(
    Array.from({ length: 5 }, (_, i) => register("Concurrent " + i)),
  );
  expect(new Set(patients.map((p) => p.uhid)).size).toBe(5);
  expect(patients.every((p) => /^PAT-\d{6}$/.test(p.uhid))).toBe(true);
  const results = await Promise.all(
    ["Test Patient", "test   patient"].map((fullName) =>
      api
        .post(base)
        .set(headers())
        .send({ ...sample, fullName }),
    ),
  );
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(results.find((r) => r.status === 409)?.body.error.existingId).toBe(
    results.find((r) => r.status === 201)?.body.data.id,
  );
});
it("searches by name, formatted phone and UHID with filters and pagination", async () => {
  const patient = await register("Search Alpha");
  await register("Search Beta");
  for (const q of [
    "Search alpha",
    "202-555-0116",
    patient.uhid.toLowerCase(),
  ]) {
    const response = await api
      .get(base)
      .set(headers())
      .query({ q, gender: "Female", size: 50 })
      .expect(200);
    expect(response.body.data.rows).toContainEqual(
      expect.objectContaining({ id: patient.id, phone: "+12025550116" }),
    );
    expect(response.body.data.rows[0]).not.toHaveProperty("address");
  }
  const page = await api
    .get(base)
    .set(headers())
    .query({ q: "search", page: 2, size: 1, sort: "name" })
    .expect(200);
  expect(page.body.data.total).toBe(2);
  expect(
    page.body.data.rows.map((r: { fullName: string }) => r.fullName),
  ).toEqual(["Search Beta"]);
  for (const query of [{ q: "search", gender: "Male" }, { q: "%" }]) {
    expect(
      (await api.get(base).set(headers()).query(query)).body.data.total,
    ).toBe(0);
  }
});
it("validates required fields, phone, dates, immutable fields, paging and authentication", async () => {
  await api.get(base).expect(401);
  await api.get(base).set(headers("LAB")).expect(403);
  await api
    .get(base + "?size=0")
    .set(headers())
    .expect(400);
  await api
    .post(base)
    .set({ ...headers(), "X-CSRF-Token": "invalid" })
    .send(sample)
    .expect(403);
  for (const invalid of [
    { fullName: " " },
    { gender: "" },
    { phone: "12" },
    { emergencyContact: "abc" },
    { dateOfBirth: "2021-02-29" },
    { dateOfBirth: "2999-01-01" },
    { hospitalId: other },
    { uhid: "FORGED" },
  ]) {
    await api
      .post(base)
      .set(headers())
      .send({ ...sample, ...invalid })
      .expect(400);
  }
});
it("persists edits, clears optional fields and rejects stale writes and changes to UHID", async () => {
  const p = await register("Edit Example"),
    path = base + "/" + p.id;
  const saved = await api
    .patch(path)
    .set(headers())
    .send({
      address: "",
      emergencyContactName: "Demo Contact",
      emergencyContact: "202-555-0120",
      version: p.updatedAt,
    })
    .expect(200);
  expect(saved.body.data).toMatchObject({
    address: null,
    emergencyContact: "2025550120",
    uhid: p.uhid,
    phone: p.phone,
  });
  await api
    .patch(path)
    .set(headers())
    .send({ version: p.updatedAt, phone: "2025550134" })
    .expect(409);
  for (const changes of [
    { uhid: "changed" },
    {},
    { phone: "invalid" },
    { hospitalId: other },
  ])
    await api.patch(path).set(headers()).send(changes).expect(400);
  expect((await api.get(path).set(headers()).expect(200)).body.data).toEqual(
    saved.body.data,
  );
});
it("prevents cross-hospital reads, writes, history, archive and directory leaks", async () => {
  const foreign = await db.patient.create({
    data: {
      ...sample,
      fullName: "Foreign Patient",
      dateOfBirth: new Date(sample.dateOfBirth),
      hospitalId: other,
      uhid: "PAT-000001",
    },
  });
  const path = base + "/" + foreign.id;
  expect(
    (await api.get(base + "?q=Foreign").set(headers())).body.data.total,
  ).toBe(0);
  await api.get(path).set(headers()).expect(404);
  await api.patch(path).set(headers()).send({ fullName: "Update" }).expect(404);
  await api
    .patch(path + "/archive")
    .set(headers())
    .send({ archived: true })
    .expect(404);
  for (const section of sections)
    await api
      .get(path + "/history/" + section)
      .set(headers())
      .expect(404);
});
it("reads all six histories, limits Reception and preserves history after archive", async () => {
  const { id: patientId, uhid } = await register("History Example");
  const path = base + "/" + patientId;
  const { id: doctorId } = await db.doctor.create({
    data: {
      hospitalId,
      name: "Test Doctor",
      specialty: "Test",
      department: "Test",
    },
  });
  const { id: wardId } = await db.ward.create({
    data: { hospitalId, name: "Test Ward" },
  });
  const { id: bedId } = await db.bed.create({
    data: { hospitalId, wardId, number: "1" },
  });
  const { id: appointmentId } = await db.appointment.create({
    data: {
      hospitalId,
      doctorId,
      patientId,
      startsAt: new Date(0),
      endsAt: new Date(60000),
    },
  });
  const archive = (archived = true) =>
    api
      .patch(path + "/archive")
      .set(headers())
      .send({ archived });
  await archive().expect(409);
  await db.appointment.update({
    where: { id: appointmentId },
    data: { status: "COMPLETED" },
  });
  await db.consultation.create({
    data: { hospitalId, appointmentId, notes: "Fictional notes" },
  });
  const { id: admissionId } = await db.admission.create({
    data: {
      hospitalId,
      patientId,
      doctorId,
      bedId,
      department: "Test",
      reason: "Example",
    },
  });
  await archive().expect(409);
  await db.admission.update({
    where: { id: admissionId },
    data: { status: "DISCHARGED" },
  });
  await db.discharge.create({
    data: {
      hospitalId,
      admissionId,
      summary: "Test summary",
      diagnosis: "Example",
    },
  });
  const { id: billId } = await db.bill.create({
    data: { hospitalId, patientId, admissionId, number: "TEST-1", total: 145 },
  });
  await db.payment.create({
    data: {
      hospitalId,
      billId,
      mode: "UPI",
      amount: 145,
      reference: "TEST12345678",
      proofKey: "private-proof",
    },
  });
  await api
    .patch(path + "/archive")
    .set(headers("RECEPTION"))
    .send({ archived: true })
    .expect(403);
  await archive().expect(200);
  await api
    .patch(path)
    .set(headers())
    .send({ phone: "2025550148" })
    .expect(409);
  expect(
    (await api.get(base).set(headers()).query({ q: uhid })).body.data.total,
  ).toBe(0);
  expect(
    (await api.get(base).set(headers()).query({ q: uhid, status: "archived" }))
      .body.data.total,
  ).toBe(1);
  const second = await register("Another Example");
  const expected = {
    appointments: "Test Doctor",
    consultations: "Fictional notes",
    admissions: "Test Ward",
    bills: "TEST-1",
    payments: "145.00",
    discharges: "Test summary",
  };
  for (const section of sections) {
    const endpoint = path + "/history/" + section;
    const response = await api.get(endpoint).set(headers()).expect(200);
    expect(response.body.data.rows).toHaveLength(1);
    expect(response.text).toContain(expected[section]);
    expect(response.text).not.toContain("private-proof");
    await api
      .get(endpoint)
      .set(headers("RECEPTION"))
      .expect(["appointments", "admissions"].includes(section) ? 200 : 403);
    expect(
      (
        await api
          .get(base + "/" + second.id + "/history/" + section)
          .set(headers())
      ).body.data.rows,
    ).toEqual([]);
  }
  await archive(false).expect(200);
  expect((await api.get(path).set(headers())).body.data.archivedAt).toBeNull();
  expect(
    await db.auditLog.count({ where: { hospitalId, entityId: patientId } }),
  ).toBe(3);
});

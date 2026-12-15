import { beforeAll, it, expect, vi } from "vitest";
import { api, hospitalId, other, headers } from "./tenant.js";
import { db } from "../src/db.js";
import { consultationSchema } from "../../shared/consultations.js";
vi.hoisted(() => vi.stubEnv("HOSPITAL_SLUG", crypto.randomUUID()));

const base = "/api/v1/consultations";
const sample = {
  revision: 0,
  symptoms: "Fictional example",
  diagnosis: "Demo entry",
  notes: "Test record only",
  advice: "",
  prescription: [{ name: "Demo item", instructions: "Example text only" }],
  complete: true,
};
let assigned: string, unassigned: string, foreign: string;
const person = {
  fullName: "Demo Visitor",
  gender: "Other",
  dateOfBirth: new Date("1990-02-02"),
  phone: "2025550101",
};
let count = 0;
async function fixture(
  doctorId = assigned,
  tenant = hospitalId,
  status: "CHECKED_IN" | "BOOKED" | "CANCELLED" = "CHECKED_IN",
) {
  const n = ++count;
  const patient = await db.patient.create({
    data: { ...person, uhid: "VISIT-" + n, hospitalId: tenant },
  });
  return db.appointment.create({
    data: {
      hospitalId: tenant,
      doctorId,
      patientId: patient.id,
      status,
      startsAt: new Date(n * 3600000),
      endsAt: new Date(n * 3600000 + 1800000),
    },
  });
}
beforeAll(async () => {
  const doctor = await db.user.findFirstOrThrow({
    where: { hospitalId, role: "DOCTOR" },
  });
  async function create(tenant: string, userId?: string) {
    return (
      await db.doctor.create({
        data: {
          hospitalId: tenant,
          userId,
          name: "Demo Doctor",
          department: "Demo OPD",
          specialty: "Demo",
        },
      })
    ).id;
  }
  assigned = await create(hospitalId, doctor.id);
  unassigned = await create(hospitalId);
  foreign = await create(other);
});
const write = (
  id: string,
  body: object,
  role: "ADMIN" | "DOCTOR" | "RECEPTION" | "LAB" = "DOCTOR",
) =>
  api
    .put(base + "/" + id)
    .set(headers(role))
    .send(body);
const read = (id: string) => api.get(base + "/" + id).set(headers("DOCTOR"));
const history = (patientId: string) =>
  api
    .get("/api/v1/patients/" + patientId + "/history/consultations")
    .set(headers());
it("reopens a partial draft and completes one immutable record with staff attribution", async () => {
  const { id, patientId } = await fixture();
  const page = await api.get(base).set(headers("DOCTOR")).expect(200);
  expect(page.body.data.rows).toContainEqual(expect.objectContaining({ id }));
  const draft = await write(id, {
    ...sample,
    complete: false,
    diagnosis: "",
    notes: "",
    prescription: [],
  }).expect(200);
  expect(draft.body.data).toMatchObject({
    revision: 1,
    completedAt: null,
    author: { name: "DOCTOR" },
  });
  const restored = consultationSchema.parse(
    (await read(id).expect(200)).body.data,
  );
  expect(restored.consultation?.symptoms).toBe(sample.symptoms);
  expect(restored.status).toBe("CHECKED_IN");
  expect(restored.patient.id).toBe(patientId);
  expect((await history(patientId)).body.data.rows).toEqual([]);
  const drafts = await api
    .get(base + "?view=drafts")
    .set(headers("DOCTOR"))
    .expect(200);
  expect(drafts.body.data.rows[0].id).toBe(id);
  expect(drafts.text).not.toContain(sample.symptoms);
  await write(id, sample).expect(409);
  const result = await write(id, { ...sample, revision: 1 }, "ADMIN").expect(
    200,
  );
  expect(result.body.data).toMatchObject({
    id: draft.body.data.id,
    author: { name: "DOCTOR" },
    editor: { name: "ADMIN" },
    revision: 2,
    completedAt: expect.any(String),
    prescription: sample.prescription,
  });
  await write(id, { ...sample, revision: 2, complete: false }).expect(409);
  const final = consultationSchema.parse((await read(id)).body.data);
  expect(final.status).toBe("COMPLETED");
  expect(final.consultation?.notes).toBe(sample.notes);
  const saved = await history(patientId).expect(200);
  expect(saved.body.data.rows[0].appointmentId).toBe(id);
  expect(saved.text).toContain(sample.diagnosis);
  expect(
    (await api.get(base + "?view=completed").set(headers("DOCTOR"))).body.data
      .rows[0].id,
  ).toBe(id);
  const audit = await db.auditLog.findMany({
    where: { hospitalId, entityId: result.body.data.id },
  });
  expect(audit).toHaveLength(2);
  expect(JSON.stringify(audit)).not.toContain(sample.notes);
});
it("validates required fields and blocks completion via the scheduling API", async () => {
  const { id } = await fixture();
  for (const invalid of [
    { symptoms: " " },
    { diagnosis: "" },
    { notes: "" },
    { prescription: [{ name: "Example", instructions: "" }] },
    { authorId: assigned },
    { hospitalId: other },
    { patientId: other },
    { revision: -1 },
    {
      complete: false,
      symptoms: " ",
      notes: "",
      diagnosis: "",
      prescription: [],
    },
  ]) {
    await write(id, { ...sample, ...invalid }).expect(400);
  }
  for (const role of ["ADMIN", "RECEPTION"] as const)
    await api
      .patch("/api/v1/appointments/" + id + "/status")
      .set(headers(role))
      .send({ status: "COMPLETED" })
      .expect(409);
  const unchanged = await read(id).expect(200);
  expect(unchanged.body.data).toMatchObject({
    status: "CHECKED_IN",
    consultation: null,
  });
  for (const status of ["BOOKED", "CANCELLED"] as const)
    await write(
      (await fixture(assigned, hospitalId, status)).id,
      sample,
    ).expect(409);
});
it("denies non-clinical roles, unassigned visits and cross-hospital reads and writes", async () => {
  const outside = await fixture(foreign, other);
  const local = await fixture(unassigned);
  await api.get(base).expect(401);
  for (const role of ["RECEPTION", "LAB"] as const) {
    await api.get(base).set(headers(role)).expect(403);
    await api
      .get(base + "/" + local.id)
      .set(headers(role))
      .expect(403);
    await write(local.id, sample, role).expect(403);
  }
  await api
    .get(base + "/" + outside.id)
    .set(headers())
    .expect(404);
  await write(outside.id, sample, "ADMIN").expect(404);
  await read(local.id).expect(404);
  await write(local.id, sample).expect(404);
  await write(local.id, sample, "ADMIN").expect(200);
  await read(local.id).expect(404);
  const page = await api.get(base + "?view=completed").set(headers("DOCTOR"));
  expect(page.text).not.toContain(local.id);
});
it("serializes competing first saves and rejects stale edits and duplicate completion", async () => {
  const { id } = await fixture();
  const draft = { ...sample, complete: false };
  const first = await Promise.all([
    write(id, draft),
    write(id, draft, "ADMIN"),
  ]);
  expect(first.map((r) => r.status).sort()).toEqual([200, 409]);
  const edit = { ...draft, revision: 1 };
  const edits = await Promise.all([write(id, edit), write(id, edit, "ADMIN")]);
  expect(edits.map((r) => r.status).sort()).toEqual([200, 409]);
  const final = { ...sample, revision: 2 };
  const attempts = await Promise.all([
    write(id, final),
    write(id, final, "ADMIN"),
  ]);
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(
    await db.consultation.count({ where: { hospitalId, appointmentId: id } }),
  ).toBe(1);
  expect(
    await db.auditLog.count({
      where: { hospitalId, entityId: id, action: "APPOINTMENT_STATUS_CHANGED" },
    }),
  ).toBe(1);
});

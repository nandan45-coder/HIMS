import { beforeAll, expect, it, vi } from "vitest";
import { api, hospitalId, other, headers } from "./tenant.js";
import { db } from "../src/db.js";
import { doctorSchema, visitSchema, type Status } from "../../shared/opd.js";
vi.hoisted(() => vi.stubEnv("HOSPITAL_SLUG", crypto.randomUUID()));

const doctors = "/api/v1/doctors",
  visits = "/api/v1/appointments";
const availability = {
  days: [0, 1, 2, 3, 4, 5, 6],
  start: "09:00",
  end: "11:00",
  duration: 30,
};
const profile = {
  name: "Dr. Sample",
  department: "OPD",
  specialty: "Family Medicine",
  phone: "2025550111",
  availability,
};
const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const details = {
  fullName: "Fictional Person",
  dateOfBirth: new Date("2001-01-01"),
  phone: "2025550112",
  gender: "Other",
  uhid: "DEMO-020",
};
let patientId: string;
beforeAll(async () => {
  patientId = (await db.patient.create({ data: { hospitalId, ...details } }))
    .id;
});
async function add(name: string, userId?: string) {
  const res = await api
    .post(doctors)
    .set(headers())
    .send({ ...profile, name, userId })
    .expect(201);
  return doctorSchema.parse(res.body.data);
}
function book(doctorId: string, changes: object = {}) {
  return api
    .post(visits)
    .set(headers("RECEPTION"))
    .send({
      patientId,
      doctorId,
      department: "OPD",
      date,
      time: "09:00",
      reason: "Sample visit",
      ...changes,
    });
}
function change(id: string, status: Status) {
  return api
    .patch(visits + "/" + id + "/status")
    .set(headers("RECEPTION"))
    .send({ status });
}
it("restricts doctor creation, validates hours, edits, searches and deactivates", async () => {
  await api.get(doctors).expect(401);
  await api.get(doctors).set(headers("LAB")).expect(403);
  await api.post(doctors).set(headers("RECEPTION")).send(profile).expect(403);
  for (const input of [
    { phone: "bad" },
    { availability: { ...availability, days: [] } },
    { availability: { ...availability, end: "09:15" } },
    { hospitalId: other },
  ])
    await api
      .post(doctors)
      .set(headers())
      .send({ ...profile, ...input })
      .expect(400);
  const doc = await add("Dr. Directory"),
    path = doctors + "/" + doc.id;
  await api.patch(path).set(headers("RECEPTION")).send(profile).expect(403);
  const saved = await api
    .patch(path)
    .set(headers())
    .send({
      ...profile,
      name: doc.name,
      version: doc.updatedAt,
      specialty: "Demo Surgery",
    })
    .expect(200);
  expect(saved.body.data.specialty).toBe("Demo Surgery");
  await api
    .patch(path)
    .set(headers())
    .send({ ...profile, version: doc.updatedAt })
    .expect(409);
  const result = await api
    .get(doctors)
    .set(headers("RECEPTION"))
    .query({ department: "OPD", q: "surgery" })
    .expect(200);
  expect(result.body.data.rows[0].id).toBe(doc.id);
  await api
    .patch(path + "/active")
    .set(headers())
    .send({ active: false })
    .expect(200);
  await book(doc.id).expect(404);
  expect(
    (await api.get(doctors).query({ status: "inactive" }).set(headers())).body
      .data.rows,
  ).toContainEqual(expect.objectContaining({ id: doc.id }));
  await api
    .patch(path + "/active")
    .set(headers())
    .send({ active: true })
    .expect(200);
});
it("serializes competing bookings, allows adjacent slots and releases cancellation", async () => {
  const doc = await add("Dr. Concurrent");
  const path = doctors + "/" + doc.id;
  const times = async () =>
    (
      await api
        .get(path + "/slots")
        .query({ date })
        .set(headers("RECEPTION"))
        .expect(200)
    ).body.data.times;
  expect(await times()).toEqual(["09:00", "09:30", "10:00", "10:30"]);
  const results = await Promise.all([book(doc.id), book(doc.id), book(doc.id)]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  const visit = visitSchema.parse(
    results.find((r) => r.status === 201)?.body.data,
  );
  expect(visit.startsAt).toBe(date + "T03:30:00.000Z");
  expect(await times()).not.toContain("09:00");
  await book(doc.id, { time: "09:30" }).expect(201);
  await api
    .patch(path + "/active")
    .set(headers())
    .send({ active: false })
    .expect(409);
  await api
    .patch(path)
    .set(headers())
    .send({
      ...profile,
      version: doc.updatedAt,
      availability: { ...availability, start: "10:00" },
    })
    .expect(409);
  await change(visit.id, "CANCELLED").expect(200);
  await change(visit.id, "CONFIRMED").expect(409);
  expect(await times()).toContain("09:00");
  await book(doc.id).expect(201);
  expect(
    await db.patient.count({ where: { hospitalId, uhid: details.uhid } }),
  ).toBe(1);
});
it("checks transitions, stores status history and filters saved records", async () => {
  const doc = await add("Dr. Transition");
  const row = visitSchema.parse((await book(doc.id).expect(201)).body.data);
  await change(row.id, "COMPLETED").expect(409);
  await change(row.id, "CHECKED_IN").expect(409);
  await change(row.id, "CONFIRMED").expect(200);
  await change(row.id, "CHECKED_IN").expect(200);
  await change(row.id, "CANCELLED").expect(409);
  await change(row.id, "COMPLETED").expect(409);
  await api
    .put("/api/v1/consultations/" + row.id)
    .set(headers())
    .send({
      revision: 0,
      complete: true,
      symptoms: "Fictional example",
      diagnosis: "Example only",
      notes: "Test entry",
      advice: "",
      prescription: [],
    })
    .expect(200);
  await change(row.id, "BOOKED").expect(409);
  const saved = await api
    .get(visits + "/" + row.id)
    .set(headers())
    .expect(200);
  expect(saved.body.data).toMatchObject({
    reason: "Sample visit",
    status: "COMPLETED",
    patient: { id: patientId },
  });
  const list = await api
    .get(visits)
    .set(headers())
    .query({
      doctorId: doc.id,
      date,
      department: "OPD",
      status: "COMPLETED",
      patientId,
      q: "DEMO-020",
    })
    .expect(200);
  expect(list.body.data.total).toBe(1);
  expect(list.body.data.rows[0]).not.toHaveProperty("reason");
  const history = await api
    .get("/api/v1/patients/" + patientId + "/history/appointments")
    .set(headers())
    .expect(200);
  expect(history.body.data.rows).toContainEqual(
    expect.objectContaining({ id: row.id, status: "COMPLETED" }),
  );
  expect(
    await db.auditLog.count({ where: { hospitalId, entityId: row.id } }),
  ).toBe(4);
});
it("rejects invalid time, closed days, archived patients and mismatched departments", async () => {
  const doc = await add("Dr. Availability");
  for (const changes of [
    { date: "2025-02-29" },
    { date: "2000-01-01" },
    { time: "08:59" },
    { time: "11:00" },
    { time: "09:12" },
    { time: "25:00" },
    { reason: " " },
    { department: "Surgery" },
    { endsAt: new Date() },
  ])
    await book(doc.id, changes).expect(400);
  const archived = await db.patient.create({
    data: { ...details, hospitalId, uhid: "DEMO-021", archivedAt: new Date() },
  });
  await book(doc.id, { patientId: archived.id }).expect(404);
  await api
    .patch(doctors + "/" + doc.id)
    .set(headers())
    .send({
      ...profile,
      version: doc.updatedAt,
      availability: {
        ...availability,
        days: [(new Date(date).getUTCDay() + 1) % 7],
      },
    })
    .expect(200);
  await book(doc.id).expect(400);
});
it("prevents cross-hospital reads, edits and bookings", async () => {
  const local = await add("Dr. Local");
  const foreign = await db.doctor.create({
    data: { ...profile, hospitalId: other },
  });
  const p = await db.patient.create({
    data: { ...details, hospitalId: other },
  });
  await book(foreign.id).expect(404);
  await book(local.id, { patientId: p.id }).expect(404);
  await api
    .get(doctors + "/" + foreign.id)
    .set(headers())
    .expect(404);
  await api
    .patch(doctors + "/" + foreign.id + "/active")
    .set(headers())
    .send({ active: false })
    .expect(404);
  const appointment = await db.appointment.create({
    data: {
      hospitalId: other,
      patientId: p.id,
      doctorId: foreign.id,
      startsAt: new Date(0),
      endsAt: new Date(60000),
    },
  });
  await api
    .get(visits + "/" + appointment.id)
    .set(headers())
    .expect(404);
  await change(appointment.id, "CANCELLED").expect(404);
  expect(
    (await api.get(visits).set(headers()).query({ doctorId: foreign.id })).body
      .data.total,
  ).toBe(0);
});
it("links only eligible staff and limits doctors to their own schedule", async () => {
  const account = await db.user.findFirstOrThrow({
    where: { hospitalId, role: "DOCTOR" },
  });
  const linked = await add("Dr. Linked", account.id);
  await api
    .post(doctors)
    .set(headers())
    .send({ ...profile, userId: account.id })
    .expect(409);
  const own = (await book(linked.id).expect(201)).body.data;
  const unrelated = (await book((await add("Dr. Different")).id).expect(201))
    .body.data;
  const staff = headers("DOCTOR");
  await api.get(visits).set(headers("LAB")).expect(403);
  await api.post(visits).set(staff).send({}).expect(403);
  await api
    .patch(visits + "/" + own.id + "/status")
    .set(staff)
    .send({ status: "CANCELLED" })
    .expect(403);
  await api
    .get(visits + "/" + unrelated.id)
    .set(staff)
    .expect(404);
  await api
    .get(visits + "/" + own.id)
    .set(staff)
    .expect(200);
  const list = await api.get(visits).set(staff).expect(200);
  expect(list.body.data.total).toBe(1);
  expect(list.body.data.rows[0].id).toBe(own.id);
});

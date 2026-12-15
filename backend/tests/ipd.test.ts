import { randomUUID } from "node:crypto";
import { beforeAll, expect, it, vi } from "vitest";
import { api, headers, hospitalId, other } from "./tenant.js";
import { db } from "../src/db.js";
import { admissionSchema, boardSchema } from "../../shared/ipd.js";
vi.hoisted(() => vi.stubEnv("HOSPITAL_SLUG", crypto.randomUUID()));
const root = "/api/v1/admissions",
  wards = root + "/wards",
  beds = root + "/beds";
let doctorId: string;
async function person(tenant = hospitalId) {
  return db.patient.create({
    data: {
      hospitalId: tenant,
      fullName: "Fictional Person",
      dateOfBirth: new Date("2000-01-01"),
      phone: "2025550111",
      gender: "Other",
      uhid: randomUUID(),
    },
  });
}
async function clinician(tenant: string) {
  return db.doctor.create({
    data: {
      hospitalId: tenant,
      department: "Test",
      name: "Dr. Sample",
      specialty: "Demo",
    },
  });
}
beforeAll(async () => {
  doctorId = (await clinician(hospitalId)).id;
});
async function ward() {
  return (
    await api
      .post(wards)
      .set(headers())
      .send({ name: "Demo " + randomUUID() })
      .expect(201)
  ).body.data.id as string;
}
function createBed(wardId: string, number = "A1", status = "AVAILABLE") {
  return api
    .post(beds)
    .set(headers())
    .send({ wardId, number, type: "Standard", status, room: "Test room" });
}
function admit(patientId: string, changes: object = {}, staff = headers()) {
  return api
    .post(root)
    .set(staff)
    .send({
      patientId,
      doctorId,
      department: "Test",
      date: "2025-01-01",
      time: "11:35",
      reason: "Fictional IPD visit",
      ...changes,
    });
}
async function waiting() {
  const patient = await person();
  const result = await admit(patient.id).expect(201);
  return result.body.data.id as string;
}
const assign = (
  id: string,
  bedId: string,
  role: "ADMIN" | "NURSE" | "RECEPTION" = "ADMIN",
) =>
  api
    .patch(root + "/" + id + "/bed")
    .set(headers(role))
    .send({ bedId });
const status = (
  id: string,
  from: string,
  status: string,
  role: "ADMIN" | "NURSE" | "RECEPTION" = "ADMIN",
) =>
  api
    .patch(beds + "/" + id + "/status")
    .set(headers(role))
    .send({ from, status });
const detail = async (id: string) =>
  admissionSchema.parse(
    (
      await api
        .get(root + "/" + id)
        .set(headers())
        .expect(200)
    ).body.data,
  );
const bedStatus = async (id: string) =>
  (await db.bed.findUniqueOrThrow({ where: { id } })).status;
it("admits an existing patient once, leaves the bed unassigned and validates input", async () => {
  const patient = await person();
  for (const invalid of [
    { reason: " " },
    { date: "2999-01-01" },
    { date: "1990-01-01" },
    { time: "25:99" },
    { department: "Other" },
    { bedId: randomUUID() },
    { status: "DISCHARGED" },
    { hospitalId: other },
  ])
    await admit(patient.id, invalid).expect(400);
  const attempts = await Promise.all([admit(patient.id), admit(patient.id)]);
  expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
  const id = attempts.find((r) => r.status === 201)!.body.data.id;
  const record = await detail(id);
  expect(record).toMatchObject({
    bed: null,
    allocatedAt: null,
    status: "ADMITTED",
    patient: { id: patient.id },
    admittedAt: "2025-01-01T06:05:00.000Z",
  });
  const list = await api
    .get(root)
    .set(headers("NURSE"))
    .query({ assignment: "waiting", q: patient.uhid })
    .expect(200);
  expect(list.body.data.total).toBe(1);
  expect(list.body.data.rows[0]).not.toHaveProperty("reason");
  await api
    .patch(root + "/" + id + "/status")
    .set(headers())
    .send({ status: "DISCHARGED" })
    .expect(404);
  await expect(
    db.admission.update({ where: { id }, data: { status: "DISCHARGED" } }),
  ).rejects.toThrow();
  await expect(
    db.discharge.create({
      data: { hospitalId, admissionId: id, diagnosis: "Test", summary: "Test" },
    }),
  ).rejects.toThrow();
});
it("serializes races for a bed and prevents releasing or replacing it while admitted", async () => {
  const wardId = await ward();
  const first = await waiting(),
    second = await waiting();
  const bedId = (await createBed(wardId).expect(201)).body.data.id;
  const results = await Promise.all([
    assign(first, bedId, "NURSE"),
    assign(second, bedId),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = results.find((r) => r.status === 200)!.body.data.id;
  const loser = winner === first ? second : first;
  const current = await detail(winner);
  expect(current.bed?.status).toBe("OCCUPIED");
  expect(current.allocatedAt).toBeTruthy();
  expect((await detail(loser)).bed).toBeNull();
  await assign(loser, bedId).expect(409);
  await assign(winner, (await createBed(wardId, "A2")).body.data.id).expect(
    409,
  );
  await api
    .patch(wards + "/" + wardId)
    .set(headers())
    .send({ active: false })
    .expect(409);
  for (const next of ["AVAILABLE", "CLEANING", "MAINTENANCE"])
    await status(bedId, "CLEANING", next).expect(409);
  await expect(
    db.bed.update({ where: { id: bedId }, data: { status: "AVAILABLE" } }),
  ).rejects.toThrow();
  await expect(
    db.admission.update({ where: { id: winner }, data: { bedId: null } }),
  ).rejects.toThrow();
  expect(await bedStatus(bedId)).toBe("OCCUPIED");
  const board = boardSchema.parse(
    (await api.get(wards).set(headers("NURSE")).expect(200)).body.data,
  );
  expect(
    board.find((w) => w.id === wardId)?.beds.find((b) => b.id === bedId)
      ?.admissions[0]?.id,
  ).toBe(winner);
  expect(
    await db.auditLog.count({
      where: { entityId: winner, action: "BED_ALLOCATED" },
    }),
  ).toBe(1);
});
it("serializes two beds competing for one admission", async () => {
  const wardId = await ward(),
    id = await waiting();
  const ids = [
    (await createBed(wardId, "B1")).body.data.id,
    (await createBed(wardId, "B2")).body.data.id,
  ];
  const results = await Promise.all(ids.map((b) => assign(id, b)));
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await Promise.all(ids.map(bedStatus))).sort()).toEqual([
    "AVAILABLE",
    "OCCUPIED",
  ]);
});
it("rolls back failed discharge, releases on finalization and preserves bed history across reuse", async () => {
  const wardId = await ward(),
    id = await waiting();
  const bedId = (await createBed(wardId)).body.data.id;
  await assign(id, bedId).expect(200);
  const original = await detail(id);
  await api
    .patch(wards + "/" + wardId)
    .set(headers())
    .send({ name: "Updated ward" })
    .expect(200);
  const data = {
    hospitalId,
    admissionId: id,
    diagnosis: "Fictional",
    summary: "Test",
  };
  await expect(
    db.$transaction(async (tx) => {
      await tx.discharge.create({ data });
      expect(
        (await tx.bed.findUniqueOrThrow({ where: { id: bedId } })).status,
      ).toBe("AVAILABLE");
      throw new Error("Simulated failure");
    }),
  ).rejects.toThrow("Simulated failure");
  expect(await bedStatus(bedId)).toBe("OCCUPIED");
  expect((await detail(id)).status).toBe("ADMITTED");
  await db.discharge.create({ data });
  expect((await detail(id)).status).toBe("DISCHARGED");
  expect(await bedStatus(bedId)).toBe("AVAILABLE");
  await assign(id, bedId).expect(409);
  await expect(
    db.admission.update({ where: { id }, data: { status: "ADMITTED" } }),
  ).rejects.toThrow();
  await assign(await waiting(), bedId).expect(200);
  const history = await api
    .get("/api/v1/patients/" + original.patient.id + "/history/admissions")
    .set(headers())
    .expect(200);
  expect(history.text).toContain(original.bed!.ward.name + " · A1");
  expect(history.text).toContain("Released");
  expect(history.text).toContain("Allocated");
});
it("protects ward administration and restricts manual cleaning and maintenance changes", async () => {
  const wardId = await ward(),
    id = await waiting();
  await api.get(wards).expect(401);
  await api.get(wards).set(headers("RECEPTION")).expect(403);
  await api.get(root).set(headers("DOCTOR")).expect(403);
  await api
    .post(wards)
    .set(headers("NURSE"))
    .send({ name: "Invalid" })
    .expect(403);
  await admit((await person()).id, {}, headers("NURSE")).expect(403);
  await createBed(wardId, "A1", "OCCUPIED").expect(400);
  const bedId = (await createBed(wardId, "a1", "CLEANING").expect(201)).body
    .data.id;
  await createBed(wardId, "A1").expect(409);
  await assign(id, bedId).expect(409);
  await status(bedId, "CLEANING", "MAINTENANCE", "NURSE").expect(403);
  await status(bedId, "CLEANING", "MAINTENANCE").expect(200);
  await status(bedId, "MAINTENANCE", "AVAILABLE", "NURSE").expect(403);
  await assign(id, bedId).expect(409);
  await status(bedId, "MAINTENANCE", "AVAILABLE").expect(200);
  await status(bedId, "AVAILABLE", "OCCUPIED").expect(400);
  await status(bedId, "AVAILABLE", "CLEANING", "NURSE").expect(200);
  await status(bedId, "CLEANING", "AVAILABLE", "NURSE").expect(200);
  await api
    .patch(wards + "/" + wardId)
    .set(headers())
    .send({ active: false })
    .expect(200);
  await createBed(wardId, "A2").expect(409);
  await assign(id, bedId).expect(409);
  await api
    .patch(wards + "/" + wardId)
    .set(headers())
    .send({ active: true })
    .expect(200);
  await assign(id, bedId, "RECEPTION").expect(403);
  await assign(id, bedId, "NURSE").expect(200);
});
it("isolates all patient, clinician, admission, bed and ward references by hospital", async () => {
  const foreignPatient = await person(other),
    foreignDoctor = await clinician(other);
  const foreignWard = await db.ward.create({
    data: { hospitalId: other, name: "Foreign ward" },
  });
  const foreignBed = await db.bed.create({
    data: { hospitalId: other, number: "Foreign bed", wardId: foreignWard.id },
  });
  const foreignAdmission = await db.admission.create({
    data: {
      hospitalId: other,
      patientId: foreignPatient.id,
      doctorId: foreignDoctor.id,
      department: "Test",
      reason: "Test",
    },
  });
  const p = await person(),
    id = await waiting();
  await admit(foreignPatient.id).expect(404);
  await admit(p.id, { doctorId: foreignDoctor.id }).expect(404);
  await createBed(foreignWard.id).expect(404);
  await api
    .patch(wards + "/" + foreignWard.id)
    .set(headers())
    .send({ active: false })
    .expect(404);
  await status(foreignBed.id, "AVAILABLE", "CLEANING").expect(404);
  await assign(id, foreignBed.id).expect(404);
  await assign(foreignAdmission.id, foreignBed.id).expect(404);
  await api
    .get(root + "/" + foreignAdmission.id)
    .set(headers())
    .expect(404);
  expect((await api.get(wards).set(headers())).text).not.toContain(
    "Foreign ward",
  );
  await db.patient.update({
    where: { id: p.id },
    data: { archivedAt: new Date() },
  });
  await admit(p.id).expect(404);
});

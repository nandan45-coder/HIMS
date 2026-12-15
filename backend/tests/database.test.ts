import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { db } from "../src/db.js";
import type { Prisma } from "../generated/prisma/client.js";
afterAll(() => db.$disconnect());

// Use temporary tenants and roll back every test, even on unexpected success.
async function fixture(
  test: (
    tx: Prisma.TransactionClient,
    hospitalId: string,
    patientId: string,
    doctorId: string,
    bedId: string,
  ) => Promise<void>,
) {
  const rollback = new Error("test rollback");
  try {
    await db.$transaction(async (tx) => {
      const { id: hospitalId } = await tx.hospital.create({
        data: { slug: randomUUID(), name: "Constraint test" },
      });
      const { id: patientId } = await tx.patient.create({
        data: {
          hospitalId,
          uhid: "DEMO-001",
          fullName: "Test",
          phone: "0000000000",
          dateOfBirth: new Date("2000-01-01"),
          gender: "Test",
        },
      });
      const { id: doctorId } = await tx.doctor.create({
        data: {
          hospitalId,
          name: "Test",
          specialty: "Test",
          department: "Test",
        },
      });
      const ward = await tx.ward.create({ data: { name: "Test", hospitalId } });
      const { id: bedId } = await tx.bed.create({
        data: { number: "1", hospitalId, wardId: ward.id },
      });
      await test(tx, hospitalId, patientId, doctorId, bedId);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

it("permits another hospital's UHID but rejects a local duplicate", () =>
  fixture(async (tx, hospitalId, patientId) => {
    const { id, ...data } = await tx.patient.findUniqueOrThrow({
      where: { id: patientId },
    });
    expect(id).toBe(patientId);
    await expect(
      tx.patient.create({ data: { ...data, hospitalId } }),
    ).rejects.toMatchObject({ code: "P2002" });
  }));
it("scopes bed numbers to the ward", () =>
  fixture(async (tx, hospitalId) => {
    const ward = await tx.ward.findFirstOrThrow({ where: { hospitalId } });
    const other = await tx.ward.create({ data: { hospitalId, name: "Other" } });
    const data = { number: "1", hospitalId };
    await tx.bed.create({ data: { ...data, wardId: other.id } });
    await expect(
      tx.bed.create({ data: { ...data, wardId: ward.id } }),
    ).rejects.toMatchObject({ code: "P2002" });
  }));
it("scopes canonical staff email addresses to the hospital", () =>
  fixture(async (tx, hospitalId) => {
    const other = await tx.hospital.create({
      data: { name: "Other", slug: randomUUID() },
    });
    const data = {
      hospitalId,
      email: "staff@example.invalid",
      name: "Test",
      active: false,
      passwordHash: randomUUID(),
      role: "NURSE" as const,
    };
    await tx.user.create({ data });
    await tx.user.create({ data: { ...data, hospitalId: other.id } });
    await expect(tx.user.create({ data })).rejects.toMatchObject({
      code: "P2002",
    });
  }));
it("rejects a cross-hospital patient on a bill", () =>
  fixture(async (tx, hospitalId, patientId) => {
    const demo = await tx.hospital.findUniqueOrThrow({
      where: { slug: "demo" },
    });
    expect(demo.id).not.toBe(hospitalId);
    await expect(
      tx.bill.create({
        data: { patientId, hospitalId: demo.id, number: randomUUID() },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  }));
it("rejects duplicate UPI references within a hospital", () =>
  fixture(async (tx, hospitalId, patientId) => {
    const bill = await tx.bill.create({
      data: { hospitalId, patientId, number: "TEST", total: 100 },
    });
    const data = {
      hospitalId,
      billId: bill.id,
      amount: 10,
      mode: "UPI" as const,
      reference: "TEST123",
    };
    await tx.payment.create({ data });
    await expect(tx.payment.create({ data })).rejects.toMatchObject({
      code: "P2002",
    });
  }));
it("prevents two active admissions for the same bed", () =>
  fixture(async (tx, hospitalId, patientId, doctorId, bedId) => {
    const other = await tx.patient.create({
      data: {
        hospitalId,
        uhid: "OTHER",
        fullName: "Other",
        phone: "0000000000",
        dateOfBirth: new Date("2000-01-01"),
        gender: "Test",
      },
    });
    const data = {
      hospitalId,
      patientId,
      doctorId,
      department: "Test",
      reason: "Test",
    };
    const first = await tx.admission.create({ data });
    const second = await tx.admission.create({
      data: { ...data, patientId: other.id },
    });
    await tx.admission.update({ where: { id: first.id }, data: { bedId } });
    await expect(
      tx.admission.update({ where: { id: second.id }, data: { bedId } }),
    ).rejects.toMatchObject({ code: "P2002" });
  }));
it("allows adjacent appointments and rejects overlapping active slots", () =>
  fixture(async (tx, hospitalId, patientId, doctorId) => {
    const slot = (minute: number) => ({
      hospitalId,
      doctorId,
      patientId,
      startsAt: new Date(Date.UTC(2030, 0, 1, 10, minute)),
      endsAt: new Date(Date.UTC(2030, 0, 1, 10, minute + 30)),
    });
    await tx.appointment.create({ data: slot(0) });
    await tx.appointment.create({ data: slot(30) });
    await expect(tx.appointment.create({ data: slot(10) })).rejects.toThrow(
      /doctor_booking_overlap|exclusion constraint|23P01/i,
    );
  }));

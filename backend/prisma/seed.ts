import { createHmac } from "node:crypto";
import { hashPassword } from "../src/modules/auth/passwords.js";
import { db } from "../src/db.js";

async function seed() {
  if (process.env.NODE_ENV === "production")
    throw new Error("Demo seeding is disabled in production.");
  const key = process.env.DEMO_ACCOUNT_KEY;
  if (!key || key.length < 32)
    throw new Error("Run npm run setup before seeding.");
  const names = {
    ADMIN: "Anika Rao",
    RECEPTION: "Leela Nair",
    DOCTOR: "Dr. Arun Example (Demo)",
    NURSE: "Mira Joshi",
    BILLING: "Kabir Patel",
    LAB: "Ravi Sen",
  };
  const staff = await Promise.all(
    (Object.keys(names) as (keyof typeof names)[]).map(async (role) => {
      const email = role.toLowerCase() + "@demo.invalid";
      const password = createHmac("sha256", key)
        .update(email)
        .digest("base64url")
        .slice(0, 18);
      return {
        role,
        email,
        name: names[role],
        passwordHash: await hashPassword(password),
        demoPassword: true,
      };
    }),
  );
  await db.$transaction(async (tx) => {
    const hospital = await tx.hospital.upsert({
      where: { slug: "demo" },
      update: {},
      create: { slug: "demo", name: "Willowbrook Demo Hospital" },
    });
    const hospitalId = hospital.id;
    const ward = await tx.ward.upsert({
      where: { hospitalId_name: { hospitalId, name: "Demo Ward" } },
      create: { hospitalId, name: "Demo Ward" },
      update: {},
    });
    for (const number of ["A-01", "A-02"]) {
      await tx.bed.upsert({
        where: {
          hospitalId_wardId_number: { hospitalId, wardId: ward.id, number },
        },
        update: {},
        create: { hospitalId, wardId: ward.id, number, room: "A" },
      });
    }
    await tx.patient.upsert({
      where: { hospitalId_uhid: { hospitalId, uhid: "DEMO-001" } },
      update: {},
      create: {
        hospitalId,
        uhid: "DEMO-001",
        fullName: "Asha Example (Demo)",
        dateOfBirth: new Date("1994-03-12T00:00:00Z"),
        gender: "Female",
        phone: "0000000000",
      },
    });
    const doctorId = "112c06a3-4d08-462f-b99b-9848f827ed84";
    await tx.doctor.upsert({
      where: { id: "112c06a3-4d08-462f-b99b-9848f827ed84", hospitalId },
      update: {},
      create: {
        id: "112c06a3-4d08-462f-b99b-9848f827ed84",
        hospitalId,
        name: "Dr. Arun Example (Demo)",
        department: "Outpatient",
        specialty: "General Medicine",
      },
    });
    for (const account of staff) {
      const user = await tx.user.upsert({
        where: { hospitalId_email: { hospitalId, email: account.email } },
        update: {},
        create: { hospitalId, ...account },
      });
      if (
        account.role === "DOCTOR" &&
        user.role === "DOCTOR" &&
        user.demoPassword
      )
        await tx.doctor.updateMany({
          where: { hospitalId, id: doctorId, userId: null },
          data: { userId: user.id },
        });
    }
  });
  console.log(
    "Fictional demo hospital, patient, doctor, ward, two beds and six staff accounts ready.",
  );
}
try {
  await seed();
} finally {
  await db.$disconnect();
}

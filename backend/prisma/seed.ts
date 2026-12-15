import { standardHours } from "../../shared/opd.js";
import { createHmac } from "node:crypto";
import { hashPassword } from "../src/modules/auth/passwords.js";
import { Prisma } from "../generated/prisma/client.js";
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
    const examples = [
      ["Naina Mehta", "1987-04-17", "Female"],
      ["Aditya Rao", "2001-11-02", "Male"],
      ["Ishani Das", "1976-02-19", "Female"],
      ["Samir Joshi", "1995-07-21", "Male"],
      ["Riya Kapoor", "2008-09-28", "Female"],
      ["Kiran Shah", "1964-01-04", "Other"],
      ["Divya Menon", "1999-05-15", "Female"],
      ["Rishi Verma", "1982-12-13", "Male"],
      ["Sana Khan", "1992-06-08", "Female"],
      ["Nikhil Bose", "1959-08-12", "Male"],
      ["Ananya Patel", "2004-03-22", "Female"],
    ] as const;
    await tx.patient.createMany({
      data: examples.map(([fullName, birth, gender], i) => ({
        hospitalId,
        uhid: "DEMO-" + String(i + 2).padStart(3, "0"),
        fullName,
        dateOfBirth: new Date(birth),
        gender,
        phone: "+120255501" + String(10 + i),
        address: i + 1 + " Example Lane, Demo City",
        emergencyContactName: "Sample contact",
        emergencyContact: "+120255501" + String(50 + i),
      })),
      skipDuplicates: true,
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
    await tx.doctor.updateMany({
      where: {
        hospitalId,
        id: doctorId,
        availability: { equals: Prisma.DbNull },
      },
      data: {
        availability: standardHours,
      },
    });
    await tx.doctor.updateMany({
      where: { hospitalId, id: doctorId, phone: null, email: null },
      data: {
        phone: "+12025550121",
        email: "arun@demo.invalid",
      },
    });
    await tx.doctor.createMany({
      skipDuplicates: true,
      data: [
        {
          id: "3de373eb-c95d-4038-98fa-ad55ab28cc38",
          name: "Dr. Kavya Rao",
          department: "Paediatrics",
          specialty: "General Paediatrics",
          phone: "+12025550122",
          email: "kavya@demo.invalid",
          hospitalId,
          availability: {
            ...standardHours,
            start: "10:00",
            end: "16:00",
            duration: 20,
          },
        },
        {
          id: "f5bffccd-d5a7-48fb-bda6-68d6dd2996d9",
          name: "Dr. Dev Shah",
          department: "Outpatient",
          specialty: "Family Medicine",
          phone: "+12025550123",
          email: "dev@demo.invalid",
          hospitalId,
          availability: {
            ...standardHours,
            days: [0, 2, 3, 4, 5],
            start: "12:00",
            end: "19:00",
          },
        },
      ],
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
    "Fictional demo hospital, patients, three doctors, ward, two beds and six staff accounts ready.",
  );
}
try {
  await seed();
} finally {
  await db.$disconnect();
}

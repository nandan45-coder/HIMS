import { z } from "zod";
import { clock, day, instant } from "./opd.js";
const label = z
  .string()
  .trim()
  .min(1, "Enter a value.")
  .max(80)
  .transform((v) => v.replace(/\s+/g, " "));
export const wardInput = z.strictObject({ name: label });
export const wardChange = z.union([
  wardInput,
  z.strictObject({ active: z.boolean() }),
]);
export const statuses = [
  "AVAILABLE",
  "OCCUPIED",
  "CLEANING",
  "MAINTENANCE",
] as const;
export type BedStatus = (typeof statuses)[number];
export const statusLabel: Record<BedStatus, string> = {
  AVAILABLE: "Available",
  OCCUPIED: "Occupied",
  CLEANING: "Cleaning",
  MAINTENANCE: "Maintenance",
};
export const manual = z.enum(["AVAILABLE", "CLEANING", "MAINTENANCE"]);
export const bedInput = z.strictObject({
  wardId: z.uuid(),
  number: z
    .string()
    .trim()
    .min(1, "Enter the bed number.")
    .max(24)
    .toUpperCase(),
  type: label,
  room: z.string().trim().max(40).nullable(),
  status: manual,
});
export const bedChange = z.strictObject({ status: manual, from: manual });
export const allocation = z.strictObject({ bedId: z.uuid() });
export const admissionInput = z
  .strictObject({
    patientId: z.uuid("Select an existing patient."),
    doctorId: z.uuid("Select a doctor."),
    department: z.string().trim().min(1).max(100),
    date: day,
    time: clock,
    reason: z.string().trim().min(1, "Enter an admission reason.").max(500),
  })
  .refine(
    (v) => instant(v.date, v.time).getTime() <= Date.now(),
    "Admission time cannot be in the future.",
  );
const patient = z.object({
  id: z.uuid(),
  fullName: z.string(),
  uhid: z.string(),
});
export const wardSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  active: z.boolean(),
});
const bed = z.object({
  id: z.uuid(),
  number: z.string(),
  type: z.string(),
  room: z.string().nullable(),
  status: z.enum(statuses),
});
export const boardSchema = z.array(
  wardSchema.extend({
    beds: z.array(
      bed.extend({ admissions: z.array(z.object({ id: z.uuid(), patient })) }),
    ),
  }),
);
export type Ward = z.infer<typeof boardSchema>[number];
export type Bed = Ward["beds"][number];
export const inpatient = z.object({
  id: z.uuid(),
  patient,
  doctor: z.object({ id: z.uuid(), name: z.string() }),
  admittedAt: z.string(),
  department: z.string(),
  allocatedAt: z.string().nullable(),
  status: z.enum(["ADMITTED", "DISCHARGED"]),
  wardAtAllocation: z.string().nullable(),
  bed: bed.extend({ ward: wardSchema }).nullable(),
});
export const admissionSchema = inpatient.extend({ reason: z.string() });
export type Admission = z.infer<typeof inpatient>;
export const admissionPage = z.object({
  page: z.number(),
  size: z.number(),
  total: z.number(),
  rows: z.array(inpatient),
});

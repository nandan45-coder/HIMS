import { z } from "zod";

export const genderOptions = [
  "Female",
  "Male",
  "Other",
  "Prefer not to say",
] as const;
export const sections = [
  "appointments",
  "consultations",
  "admissions",
  "bills",
  "payments",
  "discharges",
] as const;
export type Section = (typeof sections)[number];

export function todayInHospital() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"]
    .map((key) => parts.find((p) => p.type === key)?.value)
    .join("-");
}

const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^\+?[0-9\s().-]+$/, "Use a valid phone number with 7–15 digits.")
  .transform((v) => v.replace(/[\s().-]/g, ""))
  .pipe(
    z.string().regex(/^\+?\d{7,15}$/, "Enter a phone number with 7–15 digits."),
  );
const name = z
  .string()
  .trim()
  .min(2, "Enter at least two characters.")
  .max(120)
  .regex(/\p{L}/u, "Enter a name containing letters.")
  .transform((v) => v.replace(/\s+/g, " "));
const optional = (schema: typeof phone | typeof name) =>
  z.preprocess(
    (v) => (typeof v === "string" && !v.trim() ? null : v),
    schema.nullish(),
  );
export const patientInput = z.strictObject({
  fullName: name,
  dateOfBirth: z.iso
    .date("Enter a valid date of birth.")
    .refine(
      (value) => value >= "1900-01-01" && value <= todayInHospital(),
      "Choose a birth date from 1900 through today.",
    ),
  gender: z.enum(genderOptions, { error: "Select a gender." }),
  phone,
  address: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
  emergencyContactName: optional(name),
  emergencyContact: optional(phone),
});
export const rowSchema = z.object({
  id: z.uuid(),
  uhid: z.string(),
  fullName: z.string(),
  dateOfBirth: z.string(),
  gender: z.string(),
  phone: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});
export const patientSchema = rowSchema.extend({
  address: z.string().nullable(),
  emergencyContactName: z.string().nullable(),
  emergencyContact: z.string().nullable(),
});
export type Patient = z.infer<typeof patientSchema>;
export type PatientRow = z.infer<typeof rowSchema>;
export const historyRow = z.object({
  appointmentId: z.uuid().optional(),
  id: z.uuid(),
  date: z.string(),
  title: z.string(),
  status: z.string().optional(),
  details: z.array(z.tuple([z.string(), z.string()])),
});
export type HistoryRow = z.infer<typeof historyRow>;

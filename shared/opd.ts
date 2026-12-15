import { z } from "zod";
import { patientInput } from "./patients.js";

export const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const lengths = [15, 20, 30, 45, 60];
export const clock = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time in HH:mm format.");
export const day = z.iso
  .date()
  .refine((v) => v >= "1900-01-01" && v <= "9999-12-30", "Enter a valid date.");
export const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const asTime = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
export const schedule = z
  .strictObject({
    days: z
      .array(z.number().int().min(0).max(6))
      .min(1, "Choose at least one working day.")
      .max(7)
      .refine((v) => new Set(v).size === v.length),
    start: clock,
    end: clock,
    duration: z
      .number()
      .int()
      .refine((v) => lengths.includes(v), "Select a slot length."),
  })
  .refine(
    (v) => minutes(v.end) - minutes(v.start) >= v.duration,
    "Working hours must fit at least one whole slot.",
  );
export type Schedule = z.infer<typeof schedule>;
export const standardHours: Schedule = {
  days: [1, 2, 3, 4, 5, 6],
  start: "09:00",
  end: "17:00",
  duration: 30,
};
const label = z
  .string()
  .trim()
  .min(2, "Enter at least two characters.")
  .max(100)
  .transform((v) => v.replace(/\s+/g, " "));
export const doctorInput = z.strictObject({
  name: patientInput.shape.fullName,
  department: label,
  specialty: label,
  phone: patientInput.shape.phone,
  email: z.email("Enter a valid contact email.").max(254).nullish(),
  availability: schedule,
});
export const newDoctor = doctorInput.extend({ userId: z.uuid().nullish() });
export const doctorSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  department: z.string(),
  specialty: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  availability: schedule.nullable(),
  active: z.boolean(),
  updatedAt: z.string(),
});
export type Doctor = z.infer<typeof doctorSchema>;
export const statuses = [
  "BOOKED",
  "CONFIRMED",
  "CHECKED_IN",
  "COMPLETED",
  "CANCELLED",
] as const;
export const status = z.enum(statuses);
export type Status = z.infer<typeof status>;
export const transitions: Record<Status, Status[]> = {
  BOOKED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED"],
  CHECKED_IN: [],
  COMPLETED: [],
  CANCELLED: [],
};
export const statusLabel: Record<Status, string> = {
  BOOKED: "Booked",
  CONFIRMED: "Confirmed",
  CHECKED_IN: "Checked in",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const bookingInput = z.strictObject({
  patientId: z.uuid("Choose an existing patient."),
  doctorId: z.uuid("Choose a doctor."),
  department: label,
  date: day,
  time: clock,
  reason: z.string().trim().min(1, "Enter a reason for the visit.").max(500),
});
export const visitSchema = z.object({
  id: z.uuid(),
  department: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  status,
  patient: z.object({ id: z.uuid(), fullName: z.string(), uhid: z.string() }),
  doctor: doctorSchema.pick({ id: true, name: true, specialty: true }),
  reason: z.string().nullable().optional(),
  hasConsultation: z.boolean().optional(),
});
export type Visit = z.infer<typeof visitSchema>;

// All outpatient times are local to the demo hospital in India (UTC+05:30).
export function instant(date: string, time = "00:00") {
  return new Date(date + "T" + time + ":00+05:30");
}
export function localStamp(date: Date) {
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 16);
}
export function slotsFor(date: string, hours: Schedule) {
  if (!hours.days.includes(new Date(date).getUTCDay())) return [];
  const slots: string[] = [];
  for (
    let m = minutes(hours.start);
    m + hours.duration <= minutes(hours.end);
    m += hours.duration
  )
    slots.push(asTime(m));
  return slots;
}

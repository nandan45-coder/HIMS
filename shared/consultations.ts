import { z } from "zod";
import { visitSchema } from "./opd.js";

export const clinicalFields = {
  symptoms: "Symptoms",
  diagnosis: "Diagnosis",
  notes: "Clinical notes",
  advice: "Advice",
} as const;
export type ClinicalField = keyof typeof clinicalFields;
export const prescriptionItem = z.strictObject({
  name: z.string().trim().max(120),
  instructions: z.string().trim().max(400),
});
export type Item = z.infer<typeof prescriptionItem>;
const text = z
  .string()
  .trim()
  .max(4000, "Limit this field to 4,000 characters.");
export const consultationInput = z
  .strictObject({
    symptoms: text,
    diagnosis: text,
    notes: text,
    advice: text,
    prescription: z.array(prescriptionItem).max(20),
    revision: z.number().int().min(0),
    complete: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.complete) {
      for (const key of ["symptoms", "diagnosis", "notes"] as const) {
        if (!v[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: clinicalFields[key] + " required to complete the visit.",
          });
      }
      v.prescription.forEach((item, i) => {
        for (const key of ["name", "instructions"] as const)
          if (!item[key])
            ctx.addIssue({
              code: "custom",
              path: ["prescription", i, key],
              message:
                key === "name"
                  ? "Enter an item name or remove the row."
                  : "Enter the instructions for this item.",
            });
      });
    } else if (
      !v.symptoms &&
      !v.notes &&
      !v.diagnosis &&
      !v.advice &&
      !v.prescription.some((i) => i.name || i.instructions)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["symptoms"],
        message: "Enter at least one detail to save a draft.",
      });
    }
  });
export type SaveInput = z.infer<typeof consultationInput>;
const person = z.object({ id: z.uuid(), name: z.string() }).nullable();
export const recordSchema = z.object({
  id: z.uuid(),
  revision: z.number(),
  symptoms: z.string().nullable(),
  diagnosis: z.string().nullable(),
  notes: z.string(),
  advice: z.string().nullable(),
  prescription: z.array(prescriptionItem).nullable(),
  author: person,
  editor: person,
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
});
export const consultationSchema = visitSchema.extend({
  patient: visitSchema.shape.patient.extend({
    dateOfBirth: z.string(),
    gender: z.string(),
  }),
  hospital: z.object({ name: z.string() }),
  consultation: recordSchema.nullable(),
});
export type ConsultationVisit = z.infer<typeof consultationSchema>;
export const views = ["queue", "drafts", "completed"] as const;

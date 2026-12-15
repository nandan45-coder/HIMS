import { z } from "zod";
import {
  newDoctor,
  doctorInput,
  bookingInput,
  status,
  statuses,
} from "../../../../shared/opd.js";

const text = { type: "string" };
const uuid = { ...text, format: "uuid" };
const date = { ...text, format: "date" };
const id = { name: "id", in: "path", required: true, schema: uuid };
const query = (name: string, schema: object = text, required = false) => ({
  name,
  in: "query",
  schema,
  required,
});
const list = [
  query("page", { type: "integer", minimum: 1, default: 1 }),
  query("size", { type: "integer", minimum: 1, maximum: 50, default: 10 }),
  query("q"),
  query("department"),
];

function operation(
  summary: string,
  parameters: object[] = [],
  input?: z.ZodType,
  created = false,
) {
  const headers = input
    ? ["X-HIMS-Request", "X-CSRF-Token"].map((name, i) => ({
        in: "header",
        name,
        required: true,
        schema: i ? text : { ...text, enum: ["1"] },
      }))
    : [];
  return {
    summary,
    tags: ["Outpatient care"],
    security: [{ sessionCookie: [] }],
    parameters: [...parameters, ...headers],
    ...(input
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: z.toJSONSchema(input, {
                  target: "openapi-3.0",
                  io: "input",
                }),
              },
            },
          },
        }
      : {}),
    responses: {
      [created ? 201 : 200]: { description: "Success with a data envelope" },
      400: { description: "Invalid date, time or other input" },
      401: { description: "Sign in required" },
      403: { description: "Permission denied or missing request token" },
      404: { description: "Record unavailable in this hospital" },
      409: {
        description: "Conflicting schedule, account, version or visit status",
      },
    },
  };
}
export const opdPaths = {
  "/doctors": {
    get: operation("Search doctors by name, department, specialty or contact", [
      ...list,
      query("status", { ...text, enum: ["active", "inactive", "all"] }),
    ]),
    post: operation(
      "Create a doctor and optionally link a doctor account (Admin)",
      [],
      newDoctor,
      true,
    ),
  },
  "/doctors/options": { get: operation("List doctor and department choices") },
  "/doctors/accounts": {
    get: operation("List unlinked active doctor accounts (Admin)"),
  },
  "/doctors/{id}": {
    get: operation("View doctor profile", [id]),
    patch: operation(
      "Update a profile using updatedAt as version (Admin)",
      [id],
      doctorInput.extend({ version: z.iso.datetime() }),
    ),
  },
  "/doctors/{id}/active": {
    patch: operation(
      "Deactivate or reactivate a doctor (Admin)",
      [id],
      z.strictObject({ active: z.boolean() }),
    ),
  },
  "/doctors/{id}/slots": {
    get: operation("List remaining free slots in IST", [
      id,
      query("date", date, true),
    ]),
  },
  "/appointments": {
    get: operation(
      "Filter visits by patient name or UHID, date, department, doctor and status",
      [
        ...list,
        query("patientId", uuid),
        query("doctorId", uuid),
        query("date", date),
        query("status", { ...text, enum: statuses }),
      ],
    ),
    post: operation(
      "Book an available slot for an existing patient in IST",
      [],
      bookingInput,
      true,
    ),
  },
  "/appointments/{id}": {
    get: operation(
      "View a visit and reason, restricted to assigned visits for doctors",
      [id],
    ),
  },
  "/appointments/{id}/status": {
    patch: operation(
      "Confirm, check in or cancel a visit. Completion requires a consultation.",
      [id],
      z.strictObject({ status }),
    ),
  },
};

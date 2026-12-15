import { z } from "zod";
import {
  wardInput,
  wardChange,
  bedInput,
  bedChange,
  admissionInput,
  allocation,
} from "../../../../shared/ipd.js";
const id = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};
function operation(
  summary: string,
  parameters: object[] = [],
  input?: z.ZodType,
  created = false,
) {
  const headers = input
    ? ["X-HIMS-Request", "X-CSRF-Token"].map((name, i) => ({
        name,
        in: "header",
        required: true,
        schema: i ? { type: "string" } : { type: "string", enum: ["1"] },
      }))
    : [];
  return {
    summary,
    tags: ["Inpatient care"],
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
      400: { description: "Invalid input" },
      401: { description: "Sign in required" },
      403: { description: "Permission denied or missing request token" },
      404: { description: "Record unavailable in this hospital" },
      409: {
        description: "Duplicate record or unavailable bed, ward or admission",
      },
    },
  };
}
const query = (name: string, schema: object) => ({ name, in: "query", schema });
export const ipdPaths = {
  "/admissions": {
    get: operation("Search current inpatients by name or UHID", [
      query("q", { type: "string" }),
      query("wardId", { type: "string", format: "uuid" }),
      query("assignment", {
        type: "string",
        enum: ["waiting", "assigned", "all"],
      }),
      query("page", { type: "integer", minimum: 1 }),
      query("size", { type: "integer", minimum: 1, maximum: 50 }),
    ]),
    post: operation(
      "Admit an existing patient at the specified IST date and time (Admin)",
      [],
      admissionInput,
      true,
    ),
  },
  "/admissions/{id}": { get: operation("View admission details", [id]) },
  "/admissions/{id}/bed": {
    patch: operation(
      "Allocate an available bed to a waiting inpatient",
      [id],
      allocation,
    ),
  },
  "/admissions/wards": {
    get: operation("List hospital wards, beds and current occupants"),
    post: operation("Create a ward (Admin)", [], wardInput, true),
  },
  "/admissions/wards/{id}": {
    patch: operation(
      "Rename, deactivate or reactivate a ward (Admin)",
      [id],
      wardChange,
    ),
  },
  "/admissions/beds": {
    post: operation(
      "Create a bed in an active ward (Admin)",
      [],
      bedInput,
      true,
    ),
  },
  "/admissions/beds/{id}/status": {
    patch: operation(
      "Change an unoccupied bed status (maintenance requires Admin)",
      [id],
      bedChange,
    ),
  },
};

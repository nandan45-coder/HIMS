import { genderOptions, sections } from "../../../../shared/patients.js";

const text = { type: "string" };
const number = { type: "integer", minimum: 1 };
const id = {
  name: "id",
  in: "path",
  required: true,
  schema: { ...text, format: "uuid" },
};
const query = (name: string, schema: object) => ({ name, in: "query", schema });
const paging = [
  query("page", { ...number, default: 1 }),
  query("size", { ...number, maximum: 50, default: 10 }),
];
const fields = {
  fullName: { ...text, minLength: 2, maxLength: 120 },
  dateOfBirth: { ...text, format: "date" },
  gender: { ...text, enum: genderOptions },
  phone: {
    ...text,
    description: "7 to 15 digits, optional leading + and formatting",
  },
  address: { ...text, maxLength: 500, nullable: true },
  emergencyContactName: { ...text, nullable: true },
  emergencyContact: { ...text, nullable: true },
};
const write = (properties: object, required: string[] = []) => ({
  required: true,
  content: {
    "application/json": {
      schema: {
        type: "object",
        additionalProperties: false,
        properties,
        ...(required.length ? { required } : {}),
      },
    },
  },
});
function operation(
  summary: string,
  parameters: object[],
  description: string,
  requestBody?: object,
  status = 200,
) {
  return {
    summary,
    tags: ["Patients"],
    security: [{ sessionCookie: [] }],
    parameters: [
      ...parameters,
      ...(requestBody
        ? ["X-HIMS-Request", "X-CSRF-Token"].map((name, i) => ({
            name,
            in: "header",
            required: true,
            schema: i ? text : { ...text, enum: ["1"] },
          }))
        : []),
    ],
    requestBody,
    responses: {
      [status]: { description },
      400: { description: "Invalid input" },
      401: { description: "Sign in required" },
      403: { description: "Access denied or invalid request token" },
      404: { description: "No matching patient at this hospital" },
      ...(requestBody
        ? {
            409: {
              description:
                "Duplicate, stale or archived record, or ongoing care",
            },
          }
        : {}),
    },
  };
}
export const patientPaths = {
  "/patients": {
    get: operation(
      "Search patients by name, UHID or phone",
      [
        ...paging,
        query("q", text),
        query("gender", { ...text, enum: genderOptions }),
        query("status", {
          ...text,
          enum: ["active", "archived", "all"],
          default: "active",
        }),
        query("sort", { ...text, enum: ["newest", "name"] }),
      ],
      "Patient rows, page, size and total",
    ),
    post: operation(
      "Register a patient",
      [],
      "Saved profile with hospital-issued UHID",
      write(fields, ["fullName", "dateOfBirth", "gender", "phone"]),
      201,
    ),
  },
  "/patients/{id}": {
    get: operation("View patient", [id], "Patient profile"),
    patch: operation(
      "Edit patient details",
      [id],
      "Updated profile",
      write({
        ...fields,
        version: {
          ...text,
          format: "date-time",
          description: "Pass updatedAt to reject stale changes",
        },
      }),
    ),
  },
  "/patients/{id}/archive": {
    patch: operation(
      "Archive or restore a patient (Admin)",
      [id],
      "Updated profile",
      write({ archived: { type: "boolean" } }, ["archived"]),
    ),
  },
  "/patients/{id}/history/{section}": {
    get: operation(
      "View history (Reception can view appointments and admissions only)",
      [
        id,
        {
          name: "section",
          in: "path",
          required: true,
          schema: { ...text, enum: sections },
        },
        ...paging,
      ],
      "History rows, page and hasMore",
    ),
  },
};

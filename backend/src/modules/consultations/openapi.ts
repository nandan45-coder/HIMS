import { z } from "zod";
import { consultationInput, views } from "../../../../shared/consultations.js";
const appointment = {
  name: "appointmentId",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};
const text = { type: "string" };
const query = (name: string, schema: object) => ({ name, in: "query", schema });
const common = {
  tags: ["Consultations"],
  security: [{ sessionCookie: [] }],
  responses: {
    200: { description: "Success with a data envelope" },
    400: { description: "Invalid input" },
    401: { description: "Sign in required" },
    403: { description: "Permission or request token missing" },
    404: { description: "No accessible visit or recorded summary" },
    409: { description: "Stale revision or visit not open for editing" },
  },
};
export const consultationPaths = {
  "/consultations": {
    get: {
      ...common,
      summary:
        "List checked-in patients, drafts or completed notes in the current user's scope",
      parameters: [
        query("view", { ...text, enum: views, default: "queue" }),
        query("q", text),
        query("page", { type: "integer", minimum: 1 }),
        query("size", { type: "integer", minimum: 1, maximum: 50 }),
      ],
    },
  },
  "/consultations/{appointmentId}": {
    get: {
      ...common,
      summary: "Open a consultation workspace or final summary",
      parameters: [appointment],
    },
    put: {
      ...common,
      summary: "Save a draft or finalize a consultation",
      description:
        "Send revision 0 for a new record. For edits send the last saved revision. Completion requires symptoms, diagnosis, clinical notes and both fields for each prescription item. It closes the visit in the same transaction.",
      parameters: [
        appointment,
        ...["X-HIMS-Request", "X-CSRF-Token"].map((name, i) => ({
          name,
          in: "header",
          required: true,
          schema: i ? text : { ...text, enum: ["1"] },
        })),
      ],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: z.toJSONSchema(consultationInput, {
              target: "openapi-3.0",
              io: "input",
            }),
          },
        },
      },
    },
  },
};

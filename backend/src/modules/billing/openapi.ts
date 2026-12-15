import { z } from "zod";
import {
  settingsInput,
  invoiceInput,
  claimInput,
  decision,
} from "../../../../shared/billing.js";
function endpoint(
  summary: string,
  keys: string[] = [],
  body?: z.ZodType,
  created = false,
) {
  const parameters: object[] = keys.map((key) => ({
    name: key === ":id" ? "id" : key,
    in: key === ":id" ? "path" : "query",
    required: key === ":id",
    schema: { type: ["page", "size"].includes(key) ? "integer" : "string" },
  }));
  if (body)
    for (const name of ["X-HIMS-Request", "X-CSRF-Token"])
      parameters.push({
        name,
        in: "header",
        required: true,
        schema: {
          type: "string",
          ...(name === "X-HIMS-Request" ? { enum: ["1"] } : {}),
        },
      });
  return {
    summary,
    tags: ["Billing and payments"],
    security: [{ sessionCookie: [] }],
    parameters,
    ...(body
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: z.toJSONSchema(body, {
                  io: "input",
                  target: "openapi-3.0",
                }),
              },
            },
          },
        }
      : {}),
    responses: {
      [created ? 201 : 200]: { description: "Result inside data" },
      400: { description: "Invalid input" },
      401: { description: "Sign in required" },
      403: { description: "Access denied or missing request token" },
      404: { description: "Record not found" },
      409: {
        description:
          "Duplicate UTR, invalid admission, excess amount or prior review",
      },
    },
  };
}
const filters = ["page", "size", "q", "status"];
export const billingPaths = {
  "/billing/settings": {
    get: endpoint("Read hospital UPI instructions and charge rates"),
    patch: endpoint(
      "Update rates, UPI ID, payee and optional static PNG data URI (Admin)",
      [],
      settingsInput,
    ),
  },
  "/billing/patients": {
    get: endpoint("Find active patients and current admissions for billing", [
      "q",
      "id",
    ]),
  },
  "/billing/bills": {
    get: endpoint("Filter invoices by balance or review status", filters),
    post: endpoint("Issue an itemized invoice in INR", [], invoiceInput, true),
  },
  "/billing/bills/{id}": {
    get: endpoint(
      "Invoice, payment instructions, transfers and verified receipts",
      [":id"],
    ),
  },
  "/billing/bills/{id}/payments": {
    post: endpoint(
      "Submit a UPI claim with optional PNG data URI for manual review",
      [":id"],
      claimInput,
      true,
    ),
  },
  "/billing/payments": {
    get: endpoint(
      "Review queue and payment history (Billing or Admin)",
      filters,
    ),
  },
  "/billing/payments/{id}/attachment": {
    get: endpoint("Read a private reference image (Billing or Admin)", [":id"]),
  },
  "/billing/payments/{id}/review": {
    patch: endpoint(
      "Record a bank check and approve or reject exactly once (Billing or Admin)",
      [":id"],
      decision,
    ),
  },
};

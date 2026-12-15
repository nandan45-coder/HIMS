import { consultationPaths } from "../consultations/openapi.js";
import { opdPaths } from "../opd/openapi.js";
import { ipdPaths } from "../ipd/openapi.js";
import { billingPaths } from "../billing/openapi.js";
import { patientPaths } from "../patients/openapi.js";
import { staffPaths } from "../auth/openapi.js";
import { cookie } from "../auth/access.js";
export const openapi = {
  components: {
    securitySchemes: {
      sessionCookie: { type: "apiKey", in: "cookie", name: cookie },
    },
  },
  openapi: "3.0.3",
  info: {
    title: "HIMS API",
    version: "1.0.0",
    description: "Local assessment environment. Fictional demo data only.",
  },
  servers: [{ url: "/api/v1" }],
  paths: {
    ...staffPaths,
    ...patientPaths,
    ...ipdPaths,
    ...billingPaths,
    ...opdPaths,
    ...consultationPaths,
    "/health": {
      get: {
        summary: "Check API and demo database readiness",
        tags: ["System"],
        responses: {
          "200": {
            description: "Connected to the demo hospital",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data"],
                  properties: {
                    data: {
                      type: "object",
                      required: ["status", "database", "hospital"],
                      properties: {
                        status: { type: "string", enum: ["ok"] },
                        database: { type: "string", enum: ["connected"] },
                        hospital: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
          "503": {
            description: "Database or demo hospital unavailable",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["error"],
                  properties: {
                    error: {
                      type: "object",
                      required: ["code", "message"],
                      properties: {
                        code: {
                          type: "string",
                          enum: ["DATABASE_UNAVAILABLE"],
                        },
                        message: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

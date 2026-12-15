const role = {
  type: "string",
  enum: ["ADMIN", "RECEPTION", "DOCTOR", "NURSE", "BILLING", "LAB"],
};
const email = { type: "string", format: "email" };
const password = { type: "string", format: "password", writeOnly: true };
function endpoint(
  tag: string,
  summary: string,
  properties?: Record<string, unknown>,
  options: {
    login?: boolean;
    id?: boolean;
    created?: boolean;
    patch?: boolean;
  } = {},
) {
  const parameters = [];
  if (options.id)
    parameters.push({
      in: "path",
      name: "id",
      required: true,
      schema: { type: "string", format: "uuid" },
    });
  if (properties) {
    parameters.push({
      in: "header",
      name: "X-HIMS-Request",
      required: true,
      schema: { type: "string", default: "1" },
    });
    if (!options.login)
      parameters.push({
        in: "header",
        name: "X-CSRF-Token",
        required: true,
        description: "Use data.csrf from the current session.",
        schema: { type: "string" },
      });
  }
  return {
    tags: [tag],
    summary,
    parameters,
    security: options.login ? [] : [{ sessionCookie: [] }],
    ...(properties
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  properties,
                  ...(options.patch
                    ? { minProperties: 1, maxProperties: 1 }
                    : { required: Object.keys(properties) }),
                },
              },
            },
          },
        }
      : {}),
    responses: {
      [options.created ? "201" : "200"]: {
        description: "Success. JSON response under data.",
      },
      "400": { description: "Validation failed" },
      "401": { description: "Sign in required or credentials invalid" },
      "403": {
        description:
          "Access denied, password change required or request protection failed",
      },
      "404": { description: "No matching record in this hospital" },
      "409": { description: "Email already registered" },
      "429": { description: "Too many attempts" },
    },
  };
}
export const staffPaths = {
  "/auth/login": {
    post: endpoint(
      "Authentication",
      "Start a session and obtain data.csrf",
      { email, password },
      { login: true },
    ),
  },
  "/auth/me": {
    get: endpoint(
      "Authentication",
      "Read staff identity, permissions, expiry and CSRF token",
    ),
  },
  "/auth/logout": { post: endpoint("Authentication", "End this session", {}) },
  "/auth/change-password": {
    post: endpoint(
      "Authentication",
      "Change your password and revoke all sessions",
      {
        currentPassword: password,
        newPassword: { ...password, minLength: 12, maxLength: 128 },
      },
    ),
  },
  "/users": {
    get: endpoint("Administration", "List staff in your hospital"),
    post: endpoint(
      "Administration",
      "Create a staff account with a one-time password",
      { name: { type: "string" }, email, role },
      { created: true },
    ),
  },
  "/users/{id}": {
    patch: endpoint(
      "Administration",
      "Set either role or active status and revoke sessions",
      { role, active: { type: "boolean" } },
      { id: true, patch: true },
    ),
  },
  "/users/{id}/reset-password": {
    post: endpoint(
      "Administration",
      "Confirm your admin password to issue a temporary password",
      { adminPassword: password },
      { id: true },
    ),
  },
  "/assigned/appointments": {
    get: endpoint(
      "Assigned records",
      "List appointments assigned to your own doctor profile",
    ),
  },
  "/assigned/consultations": {
    get: endpoint(
      "Assigned records",
      "List consultations assigned to your own doctor profile",
    ),
  },
};

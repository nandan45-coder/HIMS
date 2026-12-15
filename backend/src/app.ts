import express, { type ErrorRequestHandler } from "express";
import { randomUUID } from "node:crypto";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { healthRouter, checkDatabase } from "./modules/health/health.js";
import { authRouter } from "./modules/auth/routes.js";
import { usersRouter } from "./modules/users/routes.js";
import { doctorsRouter } from "./modules/opd/doctors.js";
import { appointmentsRouter } from "./modules/opd/appointments.js";
import { consultationsRouter } from "./modules/consultations/routes.js";
import { ipdRouter } from "./modules/ipd/routes.js";
import { billingRouter } from "./modules/billing/routes.js";
import { patientsRouter } from "./modules/patients/routes.js";
import { assignedRouter } from "./modules/auth/assigned.js";
import { openapi } from "./modules/health/openapi.js";

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error?.status === 413 ? 413 : error?.status === 400 ? 400 : 500;
  const [code, message] = {
    400: ["BAD_REQUEST", "Invalid request."],
    413: ["PAYLOAD_TOO_LARGE", "Request body too large."],
    500: ["INTERNAL_ERROR", "Unexpected server error."],
  }[status];
  res.status(status).json({ error: { code, message } });
};

export function createApp(check = checkDatabase) {
  const app = express();
  app.use(helmet());
  app.use((req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.setHeader("X-Request-Id", requestId);
    res.on("finish", () =>
      console.info(
        JSON.stringify({
          requestId,
          method: req.method,
          route: req.route?.path ?? "unmatched",
          status: res.statusCode,
          ms: Math.round(performance.now() - start),
        }),
      ),
    );
    next();
  });
  app.use("/api/v1/billing", billingRouter);
  app.use(express.json({ limit: "100kb" }));
  app.use("/api/v1", healthRouter(check));
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/doctors", doctorsRouter);
  app.use("/api/v1/appointments", appointmentsRouter);
  app.use("/api/v1/consultations", consultationsRouter);
  app.use("/api/v1/admissions", ipdRouter);
  app.use("/api/v1/patients", patientsRouter);
  app.use("/api/v1/users", usersRouter);
  app.use("/api/v1/assigned", assignedRouter);
  app.get("/api/v1/openapi.json", (_req, res) => res.json(openapi));
  app.use(
    "/api/v1/docs",
    swaggerUi.serve,
    swaggerUi.setup(openapi, { swaggerOptions: { validatorUrl: null } }),
  );
  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route not found." } });
  });
  app.use(handleError);
  return app;
}

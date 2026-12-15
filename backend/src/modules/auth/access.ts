import { createHash } from "node:crypto";
import type { RequestHandler, Request, Response } from "express";
import type { Role, Prisma } from "../../../generated/prisma/client.js";
import { db } from "../../db.js";

export const production = process.env.NODE_ENV === "production";
export const tenantSlug = process.env.HOSPITAL_SLUG ?? "demo";
const origins = production
  ? [new URL(process.env.APP_ORIGIN ?? "").origin]
  : [
      "http://127.0.0.1:5173",
      "http://localhost:5173",
      "http://127.0.0.1:4000",
      "http://localhost:4000",
    ];
if (production && !origins[0]?.startsWith("https://"))
  throw new Error("An HTTPS APP_ORIGIN is required.");

const grants = {
  ADMIN: [
    "patients.manage",
    "patients.archive",
    "patients.history",
    "appointments.manage",
    "doctors.manage",
    "consultations.manage",
    "admissions.manage",
    "billing.manage",
    "payments.verify",
    "discharges.manage",
    "discharges.override",
    "reports.read",
    "users.manage",
    "settings.manage",
  ],
  RECEPTION: [
    "patients.manage",
    "appointments.manage",
    "doctors.read",
    "billing.submit",
  ],
  DOCTOR: ["appointments.assigned", "consultations.assigned"],
  NURSE: ["admissions.assist"],
  BILLING: ["billing.manage", "payments.verify"],
  LAB: [],
} as const satisfies Record<Role, readonly string[]>;
type Permission = (typeof grants)[Role][number];

export const publicFields = {
  id: true,
  hospitalId: true,
  name: true,
  email: true,
  role: true,
  active: true,
  mustChangePassword: true,
} as const;
export type Staff = Prisma.UserGetPayload<{ select: typeof publicFields }>;
type Identity = {
  user: Staff;
  tokenHash: string;
  expiresAt: Date;
  csrf: string;
};
declare module "express-serve-static-core" {
  interface Request {
    identity?: Identity;
  }
}
export function sessionView({ user, csrf, expiresAt }: Identity) {
  return {
    user,
    csrf,
    expiresAt,
    permissions: user.mustChangePassword ? [] : grants[user.role],
  };
}
export function fail(
  res: Response,
  status: number,
  code: string,
  message: string,
) {
  res.status(status).json({ error: { code, message } });
}
export const cookie = production ? "__Host-hims_session" : "hims_session";
export const cookieOptions = {
  httpOnly: true,
  secure: production,
  sameSite: "strict",
  path: "/",
} as const;
export const lifetime = 8 * 60 * 60 * 1000;
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function readToken(req: Request) {
  return req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
}
export function audit(
  tx: Prisma.TransactionClient,
  actor: Pick<Staff, "id" | "hospitalId">,
  action: string,
  entityId = actor.id,
  metadata?: Prisma.InputJsonObject,
) {
  return tx.auditLog.create({
    data: {
      hospitalId: actor.hospitalId,
      actorId: actor.id,
      action,
      entityType: "User",
      entityId,
      metadata,
    },
  });
}
const writes = (method: string) => !["GET", "HEAD", "OPTIONS"].includes(method);
export const protectRequests: RequestHandler = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const origin = req.get("Origin");
  if (
    writes(req.method) &&
    (req.get("X-HIMS-Request") !== "1" ||
      !req.is("application/json") ||
      (origin && !origins.includes(origin)) ||
      req.get("Sec-Fetch-Site") === "cross-site")
  ) {
    return fail(
      res,
      403,
      "UNTRUSTED_REQUEST",
      "Use the hospital application to perform this action.",
    );
  }
  next();
};

export const authenticate: RequestHandler = async (req, res, next) => {
  const token = readToken(req);
  const session =
    token && /^[a-zA-Z0-9_-]{43}$/.test(token)
      ? await db.session.findFirst({
          where: {
            tokenHash: digest(token),
            expiresAt: { gt: new Date() },
            hospital: { slug: tenantSlug },
            user: {
              active: true,
              ...(production ? { demoPassword: false } : {}),
            },
          },
          select: {
            user: { select: publicFields },
            tokenHash: true,
            expiresAt: true,
          },
        })
      : null;
  if (!session) {
    return fail(res, 401, "UNAUTHENTICATED", "Please sign in again.");
  }
  const csrf = digest("csrf:" + token);
  if (writes(req.method) && req.get("X-CSRF-Token") !== csrf)
    return fail(res, 403, "INVALID_CSRF", "Reload this page and retry.");
  req.identity = { ...session, csrf };
  next();
};

export function authorize(...allowed: Permission[]): RequestHandler {
  return async (req, res, next) => {
    const user = req.identity?.user;
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Please sign in.");
    if (user.mustChangePassword)
      return fail(
        res,
        403,
        "PASSWORD_REQUIRED",
        "Change your temporary password first.",
      );
    const permissions: readonly Permission[] = grants[user.role];
    if (!allowed.some((p) => permissions.includes(p))) {
      await audit(db, user, "ACCESS_DENIED", user.id, { permissions: allowed });
      return fail(
        res,
        403,
        "FORBIDDEN",
        "Your role does not have access to this action.",
      );
    }
    next();
  };
}

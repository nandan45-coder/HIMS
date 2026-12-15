import { randomBytes } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db } from "../../db.js";
import { hashPassword, matches } from "./passwords.js";
import {
  authenticate,
  audit,
  cookie,
  cookieOptions,
  digest,
  fail,
  lifetime,
  production,
  protectRequests,
  publicFields,
  readToken,
  sessionView,
  tenantSlug,
} from "./access.js";

export const emailSchema = z.string().trim().toLowerCase().max(254).email();
const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
const changeSchema = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword: z
    .string()
    .min(12)
    .max(128)
    .refine((v) => v.trim().length >= 12),
});
const throttle = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: "LOGIN_LIMIT",
        message: "Too many attempts. Try again in 15 minutes.",
      },
    },
  });

export const authRouter = Router();
authRouter.use(protectRequests);
authRouter.post("/login", throttle(), async (req, res) => {
  const input = loginSchema.safeParse(req.body);
  if (!input.success)
    return fail(
      res,
      400,
      "INVALID_LOGIN",
      "Enter a valid work email and password.",
    );
  const { email, password } = input.data;
  const hospital = await db.hospital.findUniqueOrThrow({
    where: { slug: tenantSlug },
    select: { id: true },
  });
  const hospitalId = hospital.id;
  const user = await db.user.findUnique({
    where: { hospitalId_email: { hospitalId, email } },
    select: { ...publicFields, passwordHash: true, demoPassword: true },
  });
  const valid = await matches(password, user?.passwordHash);
  if (!valid || !user?.active || (production && user.demoPassword)) {
    await db.auditLog.create({
      data: {
        hospitalId,
        actorId: null,
        action: "LOGIN_FAILED",
        entityType: user ? "User" : "Hospital",
        entityId: user?.id ?? hospitalId,
      },
    });
    return fail(res, 401, "LOGIN_FAILED", "Email or password is incorrect.");
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + lifetime);
  const tokenHash = digest(token);
  const previous = readToken(req);
  const current = await db.$transaction(async (tx) => {
    // Lock before issuing a session so a simultaneous password reset cannot leave an old login active.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id}::uuid AND "hospitalId"=${hospitalId}::uuid FOR UPDATE`;
    const fresh = await tx.user.findFirst({
      where: {
        id: user.id,
        hospitalId,
        active: true,
        passwordHash: user.passwordHash,
      },
      select: publicFields,
    });
    if (!fresh) return null;
    await tx.session.deleteMany({
      where: {
        hospitalId,
        OR: [
          { expiresAt: { lte: new Date() } },
          ...(previous ? [{ tokenHash: digest(previous) }] : []),
        ],
      },
    });
    await tx.session.create({
      data: { hospitalId, userId: user.id, tokenHash, expiresAt },
    });
    await audit(tx, user, "LOGIN_SUCCESS");
    return fresh;
  });
  if (!current)
    return fail(res, 401, "LOGIN_FAILED", "Email or password is incorrect.");
  res.cookie(cookie, token, { ...cookieOptions, maxAge: lifetime });
  res.json({
    data: sessionView({
      user: current,
      tokenHash,
      expiresAt,
      csrf: digest("csrf:" + token),
    }),
  });
});
authRouter.use(authenticate);
authRouter.get("/me", (req, res) => {
  res.json({ data: sessionView(req.identity!) });
});
authRouter.post("/logout", async (req, res) => {
  const { user, tokenHash } = req.identity!;
  await db.$transaction([
    db.session.deleteMany({
      where: { tokenHash, hospitalId: user.hospitalId },
    }),
    audit(db, user, "LOGOUT"),
  ]);
  res.clearCookie(cookie, cookieOptions).json({ data: { signedOut: true } });
});
authRouter.post("/change-password", throttle(), async (req, res) => {
  const parsed = changeSchema.safeParse(req.body);
  if (
    !parsed.success ||
    parsed.data.newPassword === parsed.data.currentPassword
  )
    return fail(
      res,
      400,
      "WEAK_PASSWORD",
      "Use a different password with 12–128 characters.",
    );
  const { user } = req.identity!;
  const where = { id: user.id, hospitalId: user.hospitalId, active: true };
  const record = await db.user.findFirst({
    where,
    select: { passwordHash: true },
  });
  if (
    !(await matches(parsed.data.currentPassword, record?.passwordHash)) ||
    !record
  ) {
    await audit(db, user, "PASSWORD_CHANGE_FAILED");
    return fail(res, 400, "INVALID_PASSWORD", "Current password is incorrect.");
  }
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const changed = await db.$transaction(async (tx) => {
    const result = await tx.user.updateMany({
      where: { ...where, passwordHash: record.passwordHash },
      data: { passwordHash, mustChangePassword: false, demoPassword: false },
    });
    if (!result.count) return false;
    await tx.session.deleteMany({
      where: { hospitalId: user.hospitalId, userId: user.id },
    });
    await audit(tx, user, "PASSWORD_CHANGED");
    return true;
  });
  if (!changed)
    return fail(res, 401, "SESSION_CHANGED", "Sign in again to continue.");
  res.clearCookie(cookie, cookieOptions).json({ data: { signedOut: true } });
});

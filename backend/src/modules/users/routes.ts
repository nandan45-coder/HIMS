import { Router } from "express";
import { randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Role, Prisma } from "../../../generated/prisma/client.js";
import { db } from "../../db.js";
import {
  authenticate,
  authorize,
  audit,
  fail,
  protectRequests,
  publicFields,
} from "../auth/access.js";
import { emailSchema } from "../auth/routes.js";
import { hashPassword, matches } from "../auth/passwords.js";

const role = z.enum(Role);
const create = z.strictObject({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  role,
});
const edit = z.union([
  z.strictObject({ role }),
  z.strictObject({ active: z.boolean() }),
]);
const reset = z.strictObject({ adminPassword: z.string().min(1).max(128) });
export const usersRouter = Router();
usersRouter.use(protectRequests, authenticate, authorize("users.manage"));
usersRouter.get("/", async (req, res) => {
  const { hospitalId } = req.identity!.user;
  const users = await db.user.findMany({
    where: { hospitalId },
    select: publicFields,
    orderBy: { name: "asc" },
  });
  res.json({ data: users });
});
usersRouter.post("/", async (req, res) => {
  const parsed = create.safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_USER", "Check the name, email and role.");
  const actor = req.identity!.user;
  const temporaryPassword = randomBytes(18).toString("base64url");
  const passwordHash = await hashPassword(temporaryPassword);
  try {
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          ...parsed.data,
          hospitalId: actor.hospitalId,
          passwordHash,
          mustChangePassword: true,
        },
        select: publicFields,
      });
      await audit(tx, actor, "USER_CREATED", created.id, {
        role: created.role,
      });
      return created;
    });
    res.status(201).json({ data: { user, temporaryPassword } });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return fail(
        res,
        409,
        "DUPLICATE_EMAIL",
        "This hospital already has a user with that email.",
      );
    throw error;
  }
});
usersRouter.use("/:id", (req, res, next) => {
  if (!z.uuid().safeParse(req.params.id).success)
    return fail(res, 400, "INVALID_ID", "Invalid user ID.");
  if (req.params.id.toLowerCase() === req.identity!.user.id)
    return fail(
      res,
      403,
      "SELF_EDIT",
      "You cannot administer your own account here.",
    );
  next();
});
usersRouter.patch("/:id", async (req, res) => {
  const parsed = edit.safeParse(req.body);
  if (!parsed.success)
    return fail(res, 400, "INVALID_UPDATE", "Choose a role or account status.");
  const actor = req.identity!.user;
  const where = { hospitalId: actor.hospitalId, id: req.params.id };
  const user = await db.$transaction(
    async (tx) => {
      const previous = await tx.user.findFirst({ where, select: publicFields });
      if (!previous) return null;
      const updated = await tx.user.update({
        where,
        data: parsed.data,
        select: publicFields,
      });
      await tx.session.deleteMany({
        where: { hospitalId: actor.hospitalId, userId: updated.id },
      });
      await audit(
        tx,
        actor,
        "role" in parsed.data
          ? "ROLE_CHANGED"
          : updated.active
            ? "USER_ACTIVATED"
            : "USER_DEACTIVATED",
        updated.id,
        {
          previousRole: previous.role,
          role: updated.role,
          active: updated.active,
        },
      );
      return updated;
    },
    { isolationLevel: "Serializable" },
  );
  if (!user) return fail(res, 404, "NOT_FOUND", "Staff member not found.");
  res.json({ data: user });
});
usersRouter.post(
  "/:id/reset-password",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: { code: "RESET_LIMIT", message: "Too many attempts. Try later." },
    },
  }),
  async (req, res) => {
    const input = reset.safeParse(req.body);
    const actor = req.identity!.user;
    const { hospitalId } = actor;
    const record = await db.user.findFirst({
      where: { hospitalId, id: actor.id, role: "ADMIN", active: true },
      select: { passwordHash: true },
    });
    if (
      !input.success ||
      !record ||
      !(await matches(input.data.adminPassword, record.passwordHash))
    ) {
      await audit(db, actor, "RESET_DENIED");
      return fail(
        res,
        403,
        "RESET_DENIED",
        "Check your administrator password.",
      );
    }
    const temporaryPassword = randomBytes(18).toString("base64url");
    const passwordHash = await hashPassword(temporaryPassword);
    const user = await db.$transaction(async (tx) => {
      const where = { hospitalId, id: String(req.params.id), active: true };
      const found = await tx.user.findFirst({ where, select: { id: true } });
      if (!found) return null;
      const updated = await tx.user.update({
        where,
        data: { passwordHash, mustChangePassword: true, demoPassword: false },
        select: publicFields,
      });
      await tx.session.deleteMany({
        where: { hospitalId, userId: updated.id },
      });
      await audit(tx, actor, "PASSWORD_RESET", updated.id);
      return updated;
    });
    if (!user)
      return fail(res, 404, "NOT_FOUND", "Active staff member not found.");
    res.json({ data: { user, temporaryPassword } });
  },
);

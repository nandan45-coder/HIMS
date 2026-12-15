import { tenantSlug } from "../auth/access.js";
import { Router } from "express";
import { db } from "../../db.js";

export async function checkDatabase() {
  // Read only the configured demo tenant. Never expose staff or patient data.
  const hospital = await db.hospital.findUnique({
    where: { slug: tenantSlug },
    select: { name: true },
  });
  if (!hospital) throw new Error("Demo hospital missing");
  return hospital.name;
}
export function healthRouter(check = checkDatabase) {
  const router = Router();
  router.get("/health", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const hospital = await check();
      res.json({ data: { status: "ok", database: "connected", hospital } });
    } catch {
      res.status(503).json({
        error: {
          code: "DATABASE_UNAVAILABLE",
          message: "Database or demo hospital unavailable.",
        },
      });
    }
  });
  return router;
}

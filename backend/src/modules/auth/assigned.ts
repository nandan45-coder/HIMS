import { Router } from "express";
import { db } from "../../db.js";
import { authenticate, authorize, protectRequests } from "./access.js";

// Resolve the clinician from the session, never from a client-supplied doctor ID.
export const assignedRouter = Router();
assignedRouter.use(protectRequests, authenticate);
assignedRouter.get(
  "/appointments",
  authorize("appointments.assigned", "appointments.manage"),
  async (req, res) => {
    const { id, hospitalId } = req.identity!.user;
    const data = await db.appointment.findMany({
      where: { hospitalId, doctor: { hospitalId, userId: id, active: true } },
      select: {
        id: true,
        startsAt: true,
        status: true,
        patient: { select: { fullName: true, uhid: true } },
      },
      orderBy: { startsAt: "asc" },
    });
    res.json({ data });
  },
);
assignedRouter.get(
  "/consultations",
  authorize("consultations.assigned", "consultations.manage"),
  async (req, res) => {
    const { id, hospitalId } = req.identity!.user;
    const data = await db.consultation.findMany({
      where: {
        hospitalId,
        appointment: {
          hospitalId,
          doctor: { hospitalId, userId: id, active: true },
        },
      },
      select: {
        id: true,
        appointmentId: true,
        createdAt: true,
        notes: true,
        diagnosis: true,
        appointment: {
          select: { patient: { select: { fullName: true, uhid: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ data });
  },
);

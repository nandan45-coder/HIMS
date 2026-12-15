import { db } from "../../db.js";
import type { HistoryRow, Section } from "../../../../shared/patients.js";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
const money = (amount: { toString(): string }) =>
  currency.format(Number(amount.toString()));
const stamp = (d?: Date | null) =>
  d
    ? d.toLocaleString("en-GB", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " IST"
    : null;
const doctor = { select: { name: true } };
function details(...fields: [string, string | null][]): HistoryRow["details"] {
  return fields.filter((field): field is [string, string] => !!field[1]);
}

// Select the minimum fields for the active tab. Clinical notes and financial
// details have a separate permission check in the router.
export async function getHistory(
  section: Section,
  hospitalId: string,
  patientId: string,
  page: number,
  size: number,
): Promise<HistoryRow[]> {
  const where = { hospitalId, patientId };
  const window = { skip: (page - 1) * size, take: size + 1 };
  switch (section) {
    case "appointments": {
      const rows = await db.appointment.findMany({
        ...window,
        where,
        orderBy: [{ startsAt: "desc" }, { id: "desc" }],
        select: { id: true, startsAt: true, status: true, doctor },
      });
      return rows.map((r) => ({
        id: r.id,
        date: r.startsAt.toISOString(),
        title: r.doctor.name,
        status: r.status,
        details: [],
      }));
    }
    case "consultations": {
      const rows = await db.consultation.findMany({
        ...window,
        where: { hospitalId, appointment: { ...where, status: "COMPLETED" } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          createdAt: true,
          appointmentId: true,
          symptoms: true,
          completedAt: true,
          author: { select: { name: true } },
          diagnosis: true,
          notes: true,
          advice: true,
          appointment: { select: { doctor } },
        },
      });
      return rows.map((r) => ({
        id: r.id,
        appointmentId: r.appointmentId,
        date: (r.completedAt ?? r.createdAt).toISOString(),
        title: r.appointment.doctor.name,
        details: details(
          ["Diagnosis", r.diagnosis],
          ["Symptoms", r.symptoms],
          ["Visit notes", r.notes],
          ["Recorded by", r.author?.name ?? null],
          ["Advice", r.advice],
        ),
      }));
    }
    case "admissions": {
      const rows = await db.admission.findMany({
        ...window,
        where,
        orderBy: [{ admittedAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          admittedAt: true,
          allocatedAt: true,
          wardAtAllocation: true,
          discharge: { select: { dischargedAt: true } },
          status: true,
          department: true,
          doctor,
          bed: {
            select: {
              number: true,
              type: true,
              room: true,
              ward: { select: { name: true } },
            },
          },
        },
      });
      return rows.map((r) => ({
        id: r.id,
        date: r.admittedAt.toISOString(),
        title: r.department,
        status: r.status,
        details: details(
          ["Attending doctor", r.doctor.name],
          [
            "Ward and bed",
            r.bed
              ? (r.wardAtAllocation ?? r.bed.ward.name) + " · " + r.bed.number
              : "Awaiting bed",
          ],
          ["Bed type", r.bed?.type ?? null],
          ["Room", r.bed?.room ?? null],
          ["Allocated", stamp(r.allocatedAt)],
          ["Released", stamp(r.discharge?.dischargedAt)],
        ),
      }));
    }
    case "bills": {
      const rows = await db.bill.findMany({
        ...window,
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          createdAt: true,
          number: true,
          total: true,
          paid: true,
          status: true,
        },
      });
      return rows.map((r) => ({
        id: r.id,
        date: r.createdAt.toISOString(),
        title: "Invoice " + r.number,
        status: r.status,
        details: details(
          ["Total", money(r.total)],
          ["Verified", money(r.paid)],
          ["Outstanding", money(r.total.minus(r.paid))],
        ),
      }));
    }
    case "payments": {
      const rows = await db.payment.findMany({
        ...window,
        where: { hospitalId, bill: where },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          createdAt: true,
          mode: true,
          amount: true,
          paymentDate: true,
          receiptNumber: true,
          status: true,
          bill: { select: { number: true } },
        },
      });
      return rows.map((r) => ({
        id: r.id,
        date: r.createdAt.toISOString(),
        title: money(r.amount),
        status: r.status,
        details: details(
          ["Invoice", r.bill.number],
          ["Method", r.mode.replaceAll("_", " ")],
          ["Payment date", r.paymentDate.toISOString().slice(0, 10)],
          ["Receipt", r.receiptNumber],
        ),
      }));
    }
    case "discharges": {
      const rows = await db.discharge.findMany({
        ...window,
        where: { hospitalId, admission: where },
        orderBy: [{ dischargedAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          dischargedAt: true,
          summary: true,
          advice: true,
          followUp: true,
          diagnosis: true,
          admission: { select: { department: true } },
        },
      });
      return rows.map((r) => ({
        id: r.id,
        date: r.dischargedAt.toISOString(),
        title: r.admission.department,
        details: details(
          ["Diagnosis", r.diagnosis],
          ["Summary", r.summary],
          ["Advice", r.advice],
          ["Follow-up", r.followUp],
        ),
      }));
    }
  }
}

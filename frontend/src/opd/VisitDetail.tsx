import { useState } from "react";
import { Link } from "react-router";
import { CalendarClock } from "lucide-react";
import { visitSchema, transitions, type Status } from "../../../shared/opd";
import { useAuth, errorMessage } from "../auth";
import { Alert, Button } from "../components/ui";
import { ConfirmDialog, Drawer, useToast } from "../components/overlays";
import { useResource, Pending } from "../components/resource";
import { dateText, time, VisitStatus } from "./common";
const actions: Record<Status, string> = {
  BOOKED: "Book",
  CONFIRMED: "Confirm visit",
  CHECKED_IN: "Check in",
  COMPLETED: "Complete visit",
  CANCELLED: "Cancel appointment",
};
export function VisitDetail({
  id,
  manage,
  close,
  changed,
}: {
  id: string;
  manage: boolean;
  close: () => void;
  changed: () => void;
}) {
  const { send, session } = useAuth();
  const canConsult = session?.permissions.some(
    (p) => p === "consultations.assigned" || p === "consultations.manage",
  );
  const toast = useToast();
  const path = "/appointments/" + id;
  const { data: visit, ...state } = useResource(path, visitSchema);
  const [confirm, setConfirm] = useState<Status>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function update(status: Status) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await send(path + "/status", { status }, "PATCH");
      toast(
        status === "CANCELLED"
          ? "Appointment cancelled. Slot released."
          : "Appointment status updated",
      );
      state.reload();
      changed();
    } catch (err) {
      setError(errorMessage(err));
      state.reload();
      changed();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open
      title="Appointment details"
      onClose={() => {
        if (!busy) close();
      }}
    >
      {!visit ? (
        <Pending {...state} />
      ) : (
        <div className="mt-6 grid gap-5 text-sm wrap-anywhere">
          <div className="rounded-xl bg-slate-50 p-4">
            <VisitStatus value={visit.status} />
            <h2 className="mt-3 text-xl font-semibold">
              {visit.patient.fullName}
            </h2>
            {manage ? (
              <Link
                className="font-mono text-sea underline"
                to={"/patients?patient=" + visit.patient.id}
              >
                {visit.patient.uhid}
              </Link>
            ) : (
              <span>{visit.patient.uhid}</span>
            )}
          </div>
          <div className="flex items-center gap-3 text-sea">
            <CalendarClock size={22} />
            <span className="font-semibold">
              {dateText(visit.startsAt)} · {time(visit.startsAt)}–
              {time(visit.endsAt)} IST
            </span>
          </div>
          <dl className="grid gap-4">
            {[
              ["Doctor", visit.doctor.name],
              ["Department", visit.department],
              ["Specialty", visit.doctor.specialty],
              ["Reason for visit", visit.reason || "Not provided"],
            ].map(([key, value]) => (
              <div key={key}>
                <dt className="mb-1 text-xs text-muted">{key}</dt>
                <dd className="font-medium leading-6">{value}</dd>
              </div>
            ))}
          </dl>
          {error && <Alert error>{error}</Alert>}
          {canConsult &&
            (visit.status === "CHECKED_IN" || visit.hasConsultation) && (
              <Button asChild>
                <Link to={"/consultations?visit=" + visit.id}>
                  {visit.status === "COMPLETED"
                    ? "View consultation summary"
                    : "Open consultation"}
                </Link>
              </Button>
            )}
          {canConsult && visit.hasConsultation === false && (
            <Alert>
              No consultation was recorded for this earlier appointment.
            </Alert>
          )}
          {!canConsult && visit.status === "CHECKED_IN" && (
            <Alert>
              Waiting for the clinician to complete the consultation.
            </Alert>
          )}
          {manage && transitions[visit.status].length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-5">
              {transitions[visit.status].map((s) => (
                <Button
                  disabled={busy}
                  variant={s === "CANCELLED" ? "outline" : "primary"}
                  key={s}
                  onClick={() => setConfirm(s)}
                >
                  {actions[s]}
                </Button>
              ))}
            </div>
          )}
          {confirm && (
            <ConfirmDialog
              open
              title={actions[confirm] + "?"}
              description={
                visit.patient.fullName +
                " · " +
                dateText(visit.startsAt) +
                " at " +
                time(visit.startsAt) +
                " IST. " +
                (confirm === "CANCELLED"
                  ? "This releases the slot for another booking."
                  : "This status change cannot be undone.")
              }
              confirmLabel={actions[confirm]}
              onConfirm={() => void update(confirm)}
              onClose={() => setConfirm(undefined)}
            />
          )}
        </div>
      )}
    </Drawer>
  );
}

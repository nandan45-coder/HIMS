import { useState, type FormEvent } from "react";
import { z } from "zod";
import { CalendarDays, Search, UserRound } from "lucide-react";
import {
  rowSchema,
  todayInHospital,
  type PatientRow,
} from "../../../shared/patients";
import {
  bookingInput,
  schedule,
  visitSchema,
  type Visit,
} from "../../../shared/opd";
import { useAuth, errorMessage, ApiError } from "../auth";
import {
  Alert,
  Button,
  DateInput,
  Field,
  FormLayout,
  Input,
  Select,
  cn,
} from "../components/ui";
import { Dialog } from "../components/overlays";
import { Pending, useResource } from "../components/resource";
import { hoursText, query, type Options } from "./common";

const matches = z.object({ rows: z.array(rowSchema), total: z.number() });
const slots = z.object({ times: z.array(z.string()), hours: schedule });
function PatientPicker({ choose }: { choose: (p: PatientRow) => void }) {
  const [search, setSearch] = useState("");
  const { data, ...state } = useResource(
    "/patients?" + query({ q: search.trim(), size: 5 }),
    matches,
    search ? 220 : 0,
  );
  return (
    <div>
      <Field label="Existing patient *">
        <span className="relative">
          <Search size={16} className="absolute top-3 left-3 text-muted" />
          <Input
            type="search"
            className="pl-9"
            data-initial-focus
            placeholder="Name, UHID or phone"
            maxLength={120}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </span>
      </Field>
      <div className="mt-2 max-h-44 divide-y divide-line overflow-auto rounded-lg border border-line text-sm">
        {!data ? (
          <Pending {...state} />
        ) : !data.rows.length ? (
          <p className="p-4 text-muted">
            No active patients found. Check the search or register the patient
            in Patients first.
          </p>
        ) : (
          data.rows.map((p) => (
            <button
              type="button"
              className="flex w-full flex-wrap items-center justify-between gap-1 px-3 py-2 text-left hover:bg-teal-50"
              key={p.id}
              onClick={() => choose(p)}
            >
              <span className="font-medium wrap-anywhere">{p.fullName}</span>
              <span className="text-xs text-muted">
                {p.uhid} · {p.phone}
              </span>
            </button>
          ))
        )}
      </div>
      {data && data.total > 5 && (
        <p className="mt-1 text-xs text-muted">
          Showing 5 of {data.total}. Refine your search to find another patient.
        </p>
      )}
    </div>
  );
}
export function Booking({
  options,
  patientId,
  doctorId,
  initialDate,
  close,
  saved,
}: {
  options: Options;
  patientId?: string;
  doctorId: string;
  initialDate: string;
  close: () => void;
  saved: (v: Visit) => void;
}) {
  const { send } = useAuth();
  const [preset, setPreset] = useState(patientId);
  const record = useResource(
    preset ? "/patients/" + encodeURIComponent(preset) : null,
    rowSchema,
  );
  const [selected, select] = useState<PatientRow>();
  const patient = selected ?? record.data;
  const doctors = options.rows.filter((d) => d.active);
  const current = doctors.find((d) => d.id === doctorId);
  const [department, setDepartment] = useState(current?.department ?? "");
  const [doctor, setDoctor] = useState(current?.id ?? "");
  const today = todayInHospital();
  const [date, setDate] = useState(initialDate >= today ? initialDate : today);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = useResource(
    doctor && date >= today
      ? "/doctors/" + doctor + "/slots?date=" + date
      : null,
    slots,
  );
  const times = available.data?.times;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const parsed = bookingInput.safeParse({
      patientId: patient?.id,
      doctorId: doctor,
      department,
      date,
      time,
      reason: new FormData(e.currentTarget).get("reason"),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]!.message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      saved(visitSchema.parse(await send("/appointments", parsed.data)));
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) {
        setTime("");
        available.reload();
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title="Book appointment"
      description="Choose an existing patient and a free OPD slot. All fields are required. Times are in IST."
      className="w-[min(94vw,650px)]"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <FormLayout autoComplete="off" onSubmit={submit} className="mt-5 gap-4">
        {patient ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-teal-50 p-3">
            <UserRound className="text-sea" size={20} />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold wrap-anywhere">{patient.fullName}</p>
              <p className="mt-1 text-xs text-muted">
                {patient.uhid} · {patient.phone}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPreset(undefined);
                select(undefined);
              }}
            >
              Change
            </Button>
          </div>
        ) : preset ? (
          <>
            <Pending {...record} />
            <Button variant="outline" onClick={() => setPreset(undefined)}>
              Choose another patient
            </Button>
          </>
        ) : (
          <PatientPicker choose={select} />
        )}
        {patient?.archivedAt && <Alert error>Choose an active patient.</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Department *">
            <Select
              required
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setDoctor("");
                setTime("");
              }}
            >
              <option value="">Select department</option>
              {[...new Set(doctors.map((d) => d.department))].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Doctor *">
            <Select
              required
              disabled={!department}
              value={doctor}
              onChange={(e) => {
                setDoctor(e.target.value);
                setTime("");
              }}
            >
              <option value="">Select doctor</option>
              {doctors
                .filter((d) => d.department === department)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <Field label="Appointment date *">
          <DateInput
            required
            min={today}
            max="9999-12-30"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setTime("");
            }}
          />
        </Field>
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">
            Available times (IST) *
          </legend>
          {!doctor || !date || date < today ? (
            <p className="mt-2 text-sm text-muted">
              Select a doctor and a date from today onward.
            </p>
          ) : !available.data ? (
            <Pending {...available} />
          ) : (
            <>
              <p className="mt-1 mb-3 text-xs leading-5 text-muted">
                {doctors.find((d) => d.id === doctor)?.specialty} ·{" "}
                {hoursText(available.data.hours)}
              </p>
              {times?.length ? (
                <div className="grid max-h-44 grid-cols-3 gap-2 overflow-auto p-1 sm:grid-cols-6">
                  {times.map((t) => (
                    <button
                      type="button"
                      className={cn(
                        "min-h-10 rounded-lg border text-sm font-medium tabular-nums",
                        time === t
                          ? "border-sea bg-sea text-white"
                          : "border-line hover:bg-teal-50",
                      )}
                      key={t}
                      aria-pressed={time === t}
                      onClick={() => setTime(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg bg-slate-50 p-3 text-sm text-muted">
                  No free slots on this date. Choose another day or doctor.
                </div>
              )}
            </>
          )}
        </fieldset>
        <Field label="Reason for visit *">
          <Input
            required
            name="reason"
            maxLength={500}
            placeholder="Brief reason for the appointment"
          />
        </Field>
        {error && <Alert error>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="outline" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={
              busy || !patient || !!patient.archivedAt || !times?.includes(time)
            }
          >
            <CalendarDays size={16} />
            {busy ? "Booking…" : time ? "Book at " + time : "Book appointment"}
          </Button>
        </div>
      </FormLayout>
    </Dialog>
  );
}

import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { z } from "zod";
import { BedDouble } from "lucide-react";
import {
  admissionInput,
  admissionPage,
  admissionSchema,
  type Bed,
  type Ward,
} from "../../../shared/ipd";
import { localStamp } from "../../../shared/opd";
import { rowSchema, type PatientRow } from "../../../shared/patients";
import { useAuth, errorMessage } from "../auth";
import { PatientPicker } from "../patients/PatientPicker";
import { date } from "../patients/common";
import { optionsSchema, query } from "../opd/common";
import {
  Alert,
  Badge,
  Button,
  DateInput,
  Field,
  FormLayout,
  Input,
  Pagination,
  Select,
  TimeInput,
} from "../components/ui";
import { Pending, useResource } from "../components/resource";
import { Dialog, Drawer, useToast } from "../components/overlays";

export function Admit({
  patientId,
  close,
  saved,
}: {
  patientId?: string;
  close: () => void;
  saved: (id: string) => void;
}) {
  const { send } = useAuth(),
    toast = useToast();
  const [preset, setPreset] = useState(patientId);
  const current = useResource(preset ? "/patients/" + preset : null, rowSchema);
  const doctors = useResource("/doctors/options", optionsSchema);
  const active = doctors.data?.rows.filter((d) => d.active) ?? [];
  const [selected, choose] = useState<PatientRow>();
  const patient = selected ?? current.data;
  const [department, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => localStamp(new Date()));
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const parsed = admissionInput.safeParse({
      ...Object.fromEntries(new FormData(e.currentTarget)),
      patientId: patient?.id,
      department,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]!.message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = z
        .object({ id: z.uuid() })
        .parse(await send("/admissions", parsed.data));
      toast("Patient admitted. Select a bed when ready.");
      saved(result.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title="Admit patient"
      description="Use an existing fictional patient. All fields are required. You can allocate a bed after admission."
      className="w-[min(94vw,600px)]"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <FormLayout autoComplete="off" className="mt-5 gap-4" onSubmit={submit}>
        {patient ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-teal-50 p-4 text-sm">
            <div className="min-w-0 wrap-anywhere">
              <p className="font-semibold">{patient.fullName}</p>
              <p className="text-xs text-muted">
                {patient.uhid} · {patient.phone}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPreset(undefined);
                choose(undefined);
              }}
            >
              Change
            </Button>
          </div>
        ) : preset ? (
          <>
            <Pending {...current} />
            <Button variant="outline" onClick={() => setPreset(undefined)}>
              Choose another patient
            </Button>
          </>
        ) : (
          <PatientPicker choose={choose} />
        )}
        {patient?.archivedAt && <Alert error>Choose an active patient.</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Admission date *">
            <DateInput
              name="date"
              min={patient?.dateOfBirth.slice(0, 10)}
              max={now.slice(0, 10)}
              defaultValue={now.slice(0, 10)}
              required
            />
          </Field>
          <Field label="Time (IST) *">
            <TimeInput name="time" defaultValue={now.slice(11)} required />
          </Field>
          <Field label="Department *">
            <Select
              required
              value={department}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Select department</option>
              {[...new Set(active.map((d) => d.department))].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </Select>
          </Field>
          <Field label="Attending doctor *">
            <Select
              required
              key={department}
              name="doctorId"
              disabled={!department}
            >
              <option value="">Select doctor</option>
              {active
                .filter((d) => d.department === department)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        {doctors.error && <Pending {...doctors} />}
        <Field label="Admission reason *">
          <textarea
            required
            name="reason"
            rows={3}
            maxLength={500}
            className="rounded-lg border border-slate-300 p-3 text-sm font-normal"
          />
        </Field>
        {error && <Alert error>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={busy || !patient || !!patient.archivedAt || !department}
          >
            {busy ? "Saving…" : "Confirm admission"}
          </Button>
        </div>
      </FormLayout>
    </Dialog>
  );
}
function useAllocate(changed: () => void, done: () => void) {
  const { send } = useAuth(),
    toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function allocate(id: string, bedId: string) {
    if (!id || !bedId || busy) return;
    setBusy(true);
    setError("");
    try {
      await send("/admissions/" + id + "/bed", { bedId }, "PATCH");
      toast("Bed allocated");
      done();
    } catch (err) {
      setError(errorMessage(err));
      changed();
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, allocate };
}
export function Assign({
  bed,
  ward,
  close,
  done,
  changed,
}: {
  bed: Bed;
  ward: Ward;
  close: () => void;
  done: () => void;
  changed: () => void;
}) {
  const [q, search] = useState("");
  const [page, go] = useState(1);
  const [id, select] = useState("");
  const { data, ...state } = useResource(
    "/admissions?" + query({ q, assignment: "waiting", page, size: 5 }),
    admissionPage,
    q ? 200 : 0,
  );
  const { allocate, busy, error } = useAllocate(() => {
    changed();
    state.reload();
    select("");
  }, done);
  const selected = data?.rows.find((r) => r.id === id);
  return (
    <Dialog
      open
      title="Allocate bed"
      description={ward.name + " · " + bed.number + " · " + bed.type}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <div className="mt-5 grid gap-4">
        <Field label="Patients awaiting a bed">
          <Input
            type="search"
            maxLength={120}
            autoComplete="off"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              go(1);
              select("");
            }}
            placeholder="Patient name or UHID"
          />
        </Field>
        {!data ? (
          <Pending {...state} />
        ) : !data.rows.length ? (
          <p className="text-sm text-muted">
            No matching admissions awaiting a bed. A patient must be admitted
            first.
          </p>
        ) : (
          <>
            {data.rows.map((r) => (
              <label
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-line p-3 text-sm has-checked:border-sea has-checked:bg-teal-50"
                key={r.id}
              >
                <input
                  type="radio"
                  name="admission"
                  checked={id === r.id}
                  onChange={() => select(r.id)}
                  className="accent-teal-700"
                />
                <span className="wrap-anywhere">
                  {r.patient.fullName} · {r.patient.uhid}
                  <span className="block text-xs text-muted">
                    {r.department} · {r.doctor.name}
                  </span>
                </span>
              </label>
            ))}
            {data.total > data.size && (
              <Pagination
                {...data}
                onPage={(p) => {
                  select("");
                  go(p);
                }}
              />
            )}
          </>
        )}
        {error && <Alert error>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!selected || busy}
            onClick={() => void allocate(id, bed.id)}
          >
            Confirm allocation
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
export function Detail({
  id,
  wards,
  close,
  changed,
  admin,
}: {
  id: string;
  wards: Ward[];
  close: () => void;
  changed: () => void;
  admin: boolean;
}) {
  const { data: r, ...state } = useResource(
    "/admissions/" + id,
    admissionSchema,
  );
  const [ward, select] = useState("");
  const [bedId, setBed] = useState("");
  function refresh() {
    changed();
    state.reload();
    setBed("");
    select("");
  }
  const { allocate, busy, error } = useAllocate(refresh, refresh);
  const free = wards
    .filter((w) => w.active)
    .flatMap((w) =>
      w.beds.filter((b) => b.status === "AVAILABLE").map((b) => ({ w, b })),
    );
  const chosen = free.find(({ b }) => b.id === bedId);
  return (
    <Drawer
      open
      title="Admission details"
      onClose={() => {
        if (!busy) close();
      }}
    >
      {!r ? (
        <Pending {...state} />
      ) : (
        <div className="mt-5 grid gap-5 text-sm wrap-anywhere">
          <div className="rounded-xl bg-slate-50 p-4">
            <Badge
              tone={
                r.status === "DISCHARGED" ? "gray" : r.bed ? "teal" : "amber"
              }
            >
              {r.status === "DISCHARGED"
                ? "Discharged"
                : r.bed
                  ? "Admitted"
                  : "Awaiting bed"}
            </Badge>
            <h2 className="mt-2 text-xl font-semibold">{r.patient.fullName}</h2>
            {admin ? (
              <Link
                to={"/patients?patient=" + r.patient.id}
                className="font-mono text-sea underline"
              >
                {r.patient.uhid}
              </Link>
            ) : (
              <span>{r.patient.uhid}</span>
            )}
            {admin && r.status === "ADMITTED" && (
              <Button asChild variant="outline" size="sm" className="ml-3">
                <Link to={"/billing?new=1&patient=" + r.patient.id}>
                  New invoice
                </Link>
              </Button>
            )}
          </div>
          <dl className="grid gap-4">
            {[
              ["Admitted", date(r.admittedAt, true) + " IST"],
              ["Attending doctor", r.doctor.name],
              ["Department", r.department],
              ["Reason", r.reason],
            ].map(([key, value]) => (
              <div key={key}>
                <dt className="mb-1 text-xs text-muted">{key}</dt>
                <dd className="font-medium whitespace-pre-wrap">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-4 border-t border-line pt-5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <BedDouble size={18} className="text-sea" />
              {r.bed ? "Bed assignment" : "Allocate bed"}
            </h2>
            {r.bed ? (
              <div className="grid gap-2">
                <p className="font-semibold">
                  {r.bed.ward.name} · {r.bed.number}
                </p>
                <p>
                  {r.bed.type}
                  {r.bed.room && " · Room " + r.bed.room}
                </p>
                {r.allocatedAt && (
                  <p className="text-muted">
                    Allocated {date(r.allocatedAt, true)} IST
                  </p>
                )}
                {r.status === "ADMITTED" && (
                  <p className="text-muted">
                    The bed stays occupied until discharge is finalized.
                  </p>
                )}
              </div>
            ) : (
              r.status === "ADMITTED" && (
                <>
                  {!free.length ? (
                    <p className="text-muted">
                      No beds available in active wards.
                    </p>
                  ) : (
                    <>
                      <Field label="Ward">
                        <Select
                          value={ward}
                          onChange={(e) => {
                            select(e.target.value);
                            setBed("");
                          }}
                        >
                          <option value="">All active wards</option>
                          {wards
                            .filter((w) =>
                              free.some((item) => item.w.id === w.id),
                            )
                            .map((w) => (
                              <option value={w.id} key={w.id}>
                                {w.name}
                              </option>
                            ))}
                        </Select>
                      </Field>
                      <Field label="Available bed *">
                        <Select
                          required
                          value={bedId}
                          onChange={(e) => setBed(e.target.value)}
                        >
                          <option value="">Select bed</option>
                          {free
                            .filter(({ w }) => !ward || ward === w.id)
                            .map(({ b, w }) => (
                              <option key={b.id} value={b.id}>
                                {w.name} · {b.number} · {b.type}
                                {b.room && " · " + b.room}
                              </option>
                            ))}
                        </Select>
                      </Field>
                      <Button
                        disabled={busy || !chosen}
                        onClick={() => void allocate(id, bedId)}
                      >
                        Confirm allocation
                      </Button>
                    </>
                  )}
                  <Button variant="ghost" disabled={busy} onClick={refresh}>
                    Refresh beds
                  </Button>
                </>
              )
            )}
            {error && <Alert error>{error}</Alert>}
          </div>
        </div>
      )}
    </Drawer>
  );
}

import { useState, type FormEvent } from "react";
import { z } from "zod";
import {
  days,
  lengths,
  doctorInput,
  standardHours,
  type Doctor,
} from "../../../shared/opd";
import { useAuth, errorMessage } from "../auth";
import {
  Alert,
  Button,
  Field,
  FormLayout,
  Input,
  Select,
  TimeInput,
} from "../components/ui";
import { Dialog, useToast } from "../components/overlays";
import { useResource } from "../components/resource";
const accounts = z.array(
  z.object({ id: z.uuid(), name: z.string(), email: z.string() }),
);
export function DoctorForm({
  doctor,
  close,
  saved,
}: {
  doctor?: Doctor;
  close: () => void;
  saved: () => void;
}) {
  const { send } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const { data, error } = useResource(
    doctor ? null : "/doctors/accounts",
    accounts,
  );
  const hours = doctor?.availability ?? standardHours;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = doctorInput.safeParse({
      name: form.get("name"),
      phone: form.get("phone"),
      department: form.get("department"),
      specialty: form.get("specialty"),
      email: form.get("email") || null,
      availability: {
        days: form.getAll("days").map(Number),
        start: form.get("start"),
        end: form.get("end"),
        duration: Number(form.get("duration")),
      },
    });
    if (!parsed.success) {
      const { path, message } = parsed.error.issues[0]!;
      setFailure(
        String(path[0]).replace(/^./, (s) => s.toUpperCase()) + " — " + message,
      );
      return;
    }
    setBusy(true);
    setFailure("");
    try {
      if (doctor)
        await send(
          "/doctors/" + doctor.id,
          { ...parsed.data, version: doctor.updatedAt },
          "PATCH",
        );
      else
        await send("/doctors", {
          ...parsed.data,
          userId: form.get("userId") || null,
        });
      toast(doctor ? "Doctor profile updated" : "Doctor added");
      saved();
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title={doctor ? "Edit doctor" : "Add doctor"}
      description="Use fictional contact details. Fields marked * are required."
      onClose={() => {
        if (!busy) close();
      }}
      className="w-[min(94vw,620px)]"
    >
      <FormLayout autoComplete="off" onSubmit={submit} className="mt-5 gap-4">
        <Field label="Doctor name *">
          <Input
            name="name"
            data-initial-focus
            required
            maxLength={120}
            defaultValue={doctor?.name}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department *">
            <Input
              name="department"
              required
              maxLength={100}
              defaultValue={doctor?.department}
            />
          </Field>
          <Field label="Specialty *">
            <Input
              name="specialty"
              required
              maxLength={100}
              defaultValue={doctor?.specialty}
            />
          </Field>
          <Field label="Phone *">
            <Input
              type="tel"
              name="phone"
              required
              maxLength={30}
              defaultValue={doctor?.phone ?? ""}
            />
          </Field>
          <Field label="Email (optional)">
            <Input
              name="email"
              type="email"
              maxLength={254}
              defaultValue={doctor?.email ?? ""}
            />
          </Field>
        </div>
        {!doctor && (
          <Field label="Doctor sign-in account (optional)">
            <Select name="userId" disabled={!data}>
              <option value="">No account linked</option>
              {data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.email}
                </option>
              ))}
            </Select>
            <span className="text-xs font-normal text-muted">
              {error ??
                "Link an existing doctor account at creation to give it access to assigned visits."}
            </span>
          </Field>
        )}
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-semibold">Working days *</legend>
          <div className="flex flex-wrap gap-2">
            {days.map((d, i) => (
              <label
                key={d}
                className="cursor-pointer rounded-lg border border-line px-2.5 py-2 text-sm has-checked:border-sea has-checked:bg-teal-50 has-checked:text-teal-900"
              >
                <input
                  type="checkbox"
                  name="days"
                  value={i}
                  defaultChecked={hours.days.includes(i)}
                  className="mr-1.5 accent-teal-700"
                />
                {d}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Start (IST) *">
            <TimeInput required name="start" defaultValue={hours.start} />
          </Field>
          <Field label="End (IST) *">
            <TimeInput required name="end" defaultValue={hours.end} />
          </Field>
          <Field label="Slot length *">
            <Select name="duration" defaultValue={hours.duration}>
              {lengths.map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {failure && <Alert error>{failure}</Alert>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="outline" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || (!doctor && !data && !error)}>
            {busy ? "Saving…" : doctor ? "Save changes" : "Add doctor"}
          </Button>
        </div>
      </FormLayout>
    </Dialog>
  );
}

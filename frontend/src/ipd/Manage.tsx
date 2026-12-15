import { useState, type FormEvent } from "react";
import {
  bedInput,
  manual,
  statusLabel,
  wardInput,
  type Ward,
} from "../../../shared/ipd";
import { useAuth, errorMessage } from "../auth";
import {
  Alert,
  Button,
  Field,
  FormLayout,
  Input,
  Select,
} from "../components/ui";
import { Dialog, useToast } from "../components/overlays";
import type { Modal } from "./Admissions";

export function Manage({
  modal: m,
  wards,
  admin,
  close,
  done,
  changed,
}: {
  modal: Extract<Modal, { kind: "bed" | "ward" | "status" | "toggle" }>;
  wards: Ward[];
  admin: boolean;
  close: () => void;
  done: () => void;
  changed: () => void;
}) {
  const { send } = useAuth(),
    toast = useToast();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const label =
    m.kind === "bed"
      ? "Add bed"
      : m.kind === "toggle"
        ? m.ward.active
          ? "Deactivate ward"
          : "Reactivate ward"
        : m.kind === "ward"
          ? m.ward
            ? "Edit ward"
            : "Add ward"
          : "Change bed status";
  const options = manual.options.filter((s) => admin || s !== "MAINTENANCE");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const values = new FormData(e.currentTarget);
    let path: string,
      body: object,
      method = "PATCH",
      message: string;
    if (m.kind === "ward") {
      const parsed = wardInput.safeParse({ name: values.get("name") });
      if (!parsed.success) {
        setError("Enter a ward name.");
        return;
      }
      path = "/wards" + (m.ward ? "/" + m.ward.id : "");
      method = m.ward ? "PATCH" : "POST";
      body = parsed.data;
      message = m.ward ? "Ward updated" : "Ward created";
    } else if (m.kind === "toggle") {
      path = "/wards/" + m.ward.id;
      body = { active: !m.ward.active };
      message = m.ward.active ? "Ward deactivated" : "Ward reactivated";
    } else if (m.kind === "bed") {
      const parsed = bedInput.safeParse({
        ...Object.fromEntries(values),
        room: values.get("room") || null,
      });
      if (!parsed.success) {
        setError("Enter a ward, bed number, type and initial status.");
        return;
      }
      path = "/beds";
      method = "POST";
      body = parsed.data;
      message = "Bed added";
    } else {
      path = "/beds/" + m.bed.id + "/status";
      body = { from: m.bed.status, status: values.get("status") };
      message = "Bed status updated";
    }
    setBusy(true);
    setError("");
    try {
      await send("/admissions" + path, body, method);
      toast(message);
      done();
    } catch (err) {
      setError(errorMessage(err));
      changed();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title={label}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <FormLayout className="mt-5" onSubmit={submit}>
        {m.kind === "ward" && (
          <Field label="Ward name *">
            <Input
              name="name"
              data-initial-focus
              required
              maxLength={80}
              defaultValue={m.ward?.name}
            />
          </Field>
        )}
        {m.kind === "toggle" && (
          <p className="text-sm leading-6 wrap-anywhere">
            {m.ward.name}
            {m.ward.active
              ? " and its beds will leave the active board. Admission history will be preserved."
              : " and its beds will return to the active board."}
          </p>
        )}
        {m.kind === "bed" && (
          <>
            <Field label="Ward *">
              <Select required name="wardId" defaultValue={m.ward?.id ?? ""}>
                <option value="">Choose ward</option>
                {wards
                  .filter((w) => w.active)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Bed number *">
                <Input required name="number" maxLength={24} />
              </Field>
              <Field label="Room (optional)">
                <Input name="room" maxLength={40} />
              </Field>
            </div>
            <Field label="Bed type *">
              <Input
                required
                name="type"
                maxLength={80}
                placeholder="e.g. Standard"
              />
            </Field>
            <Field label="Initial status *">
              <Select name="status">
                {options.map((s) => (
                  <option value={s} key={s}>
                    {statusLabel[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        {m.kind === "status" && (
          <>
            <p className="text-sm wrap-anywhere">
              {m.ward.name} · {m.bed.number} · Currently{" "}
              {statusLabel[m.bed.status]}
            </p>
            <Field label="New status *">
              <Select required name="status" defaultValue="">
                <option value="">Choose status</option>
                {options
                  .filter((s) => s !== m.bed.status)
                  .map((s) => (
                    <option value={s} key={s}>
                      {statusLabel[s]}
                    </option>
                  ))}
              </Select>
            </Field>
          </>
        )}
        {error && <Alert error>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            variant={
              m.kind === "toggle" && m.ward.active ? "danger" : "primary"
            }
            disabled={busy}
            type="submit"
          >
            {busy
              ? "Saving…"
              : m.kind === "status"
                ? "Confirm status"
                : m.kind === "ward" && m.ward
                  ? "Save changes"
                  : label}
          </Button>
        </div>
      </FormLayout>
    </Dialog>
  );
}

import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  patientInput,
  patientSchema,
  genderOptions,
  todayInHospital,
  type Patient,
} from "../../../shared/patients";
import { ApiError, errorMessage, useAuth } from "../auth";
import {
  Alert,
  Button,
  DateInput,
  Field,
  FormLayout,
  Input,
  Select,
} from "../components/ui";
import { Dialog, useToast } from "../components/overlays";

export function PatientForm({
  patient,
  onClose,
  onSaved,
}: {
  patient?: Patient;
  onClose: () => void;
  onSaved: (p: Patient) => void;
}) {
  const { send } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<{
    message: string;
    existingId?: string;
  }>();
  function field(name: keyof typeof patientInput.shape) {
    return {
      name,
      "aria-invalid": !!errors[name],
      "aria-describedby": errors[name] ? name + "-error" : undefined,
    };
  }
  function hint(name: string) {
    return errors[name] ? (
      <span id={name + "-error"} className="text-xs text-red-700">
        {errors[name]}
      </span>
    ) : null;
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const result = patientInput.safeParse(
      Object.fromEntries(new FormData(form)),
    );
    setFailure(undefined);
    if (!result.success) {
      const issues: Record<string, string> = {};
      for (const issue of result.error.issues)
        issues[String(issue.path[0])] ??= issue.message;
      setErrors(issues);
      form
        .querySelector<HTMLElement>('[name="' + Object.keys(issues)[0] + '"]')
        ?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const data = patient
        ? await send(
            "/patients/" + patient.id,
            { ...result.data, version: patient.updatedAt },
            "PATCH",
          )
        : await send("/patients", result.data);
      const saved = patientSchema.parse(data);
      toast(
        patient
          ? "Patient details updated"
          : "Patient registered · " + saved.uhid,
      );
      onSaved(saved);
    } catch (error) {
      setFailure({
        message: errorMessage(error),
        existingId: error instanceof ApiError ? error.existingId : undefined,
      });
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      title={patient ? "Edit patient" : "Register patient"}
      description={
        (patient
          ? patient.uhid + ". "
          : "A UHID will be assigned on registration. ") +
        "Fields marked * are required."
      }
      className="w-[min(94vw,600px)]"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <FormLayout
        noValidate
        autoComplete="off"
        className="mt-6 gap-4"
        onSubmit={save}
      >
        <Field label="Full name *">
          <Input
            {...field("fullName")}
            required
            data-initial-focus
            maxLength={120}
            defaultValue={patient?.fullName}
          />
          {hint("fullName")}
        </Field>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label="Date of birth *">
            <DateInput
              {...field("dateOfBirth")}
              required
              min="1900-01-01"
              max={todayInHospital()}
              defaultValue={patient?.dateOfBirth.slice(0, 10)}
            />
            {hint("dateOfBirth")}
          </Field>
          <Field label="Gender *">
            <Select
              {...field("gender")}
              required
              defaultValue={patient?.gender ?? ""}
            >
              <option value="">Select gender</option>
              {genderOptions.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </Select>
            {hint("gender")}
          </Field>
        </div>
        <Field label="Phone *">
          <Input
            {...field("phone")}
            required
            type="tel"
            maxLength={30}
            placeholder="7 to 15 digits"
            defaultValue={patient?.phone}
          />
          {hint("phone")}
        </Field>
        <Field label="Address (optional)">
          <textarea
            {...field("address")}
            maxLength={500}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            rows={2}
            defaultValue={patient?.address ?? ""}
          />
          {hint("address")}
        </Field>
        <fieldset className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold">
            Emergency contact
          </legend>
          <Field label="Contact name (optional)">
            <Input
              {...field("emergencyContactName")}
              maxLength={120}
              defaultValue={patient?.emergencyContactName ?? ""}
            />
            {hint("emergencyContactName")}
          </Field>
          <Field label="Contact phone (optional)">
            <Input
              {...field("emergencyContact")}
              type="tel"
              maxLength={30}
              defaultValue={patient?.emergencyContact ?? ""}
            />
            {hint("emergencyContact")}
          </Field>
        </fieldset>
        {failure && (
          <Alert error>
            {failure.message}
            {failure.existingId && (
              <Link
                className="block font-semibold underline"
                to={"/patients?patient=" + failure.existingId}
                onClick={onClose}
              >
                Open existing patient
              </Link>
            )}
          </Alert>
        )}
        <div className="mt-1 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : patient ? "Save changes" : "Register patient"}
          </Button>
        </div>
      </FormLayout>
    </Dialog>
  );
}

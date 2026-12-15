import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  Check,
  ClipboardPenLine,
  Plus,
  Save,
  Trash2,
  Pill,
} from "lucide-react";
import {
  clinicalFields,
  consultationInput,
  recordSchema,
  type ClinicalField,
  type ConsultationVisit,
  type Item,
  type SaveInput,
} from "../../../shared/consultations";
import { ApiError, errorMessage, useAuth } from "../auth";
import { Alert, Button, Card, Field, Input } from "../components/ui";
import { ConfirmDialog, useToast } from "../components/overlays";
import { date } from "../patients/common";
type Note = NonNullable<ConsultationVisit["consultation"]>;
type Row = Item & { key: string };
const areas = Object.keys(clinicalFields) as ClinicalField[];
export function Editor({
  visit,
  note,
  onSave,
}: {
  visit: ConsultationVisit;
  note: Note | null;
  onSave: (n: Note) => void;
}) {
  const { send } = useAuth(),
    toast = useToast();
  const [items, setItems] = useState<Row[]>(() =>
    (note?.prescription ?? []).map((i) => ({ ...i, key: crypto.randomUUID() })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [conflict, setConflict] = useState(false);
  const navigate = useNavigate();
  const [leave, setLeave] = useState<string>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<SaveInput>();
  const [remove, setRemove] = useState<string>();
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    function guard(e: MouseEvent) {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        !(e.target instanceof Element)
      )
        return;
      const link = e.target.closest<HTMLAnchorElement>("a[href]");
      if (
        !link ||
        link.target === "_blank" ||
        link.origin !== location.origin ||
        link.hash ||
        link.href === location.href
      )
        return;
      e.preventDefault();
      if (!busy) setLeave(link.pathname + link.search);
    }
    document.addEventListener("click", guard, true);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("click", guard, true);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, busy]);
  function changeItem(index: number, key: keyof Item, value: string) {
    setItems((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );
  }
  function validate(form: HTMLFormElement, complete: boolean) {
    if (busy) return;
    const values = new FormData(form);
    const parsed = consultationInput.safeParse({
      ...Object.fromEntries(areas.map((key) => [key, values.get(key)])),
      prescription: items.map(({ name, instructions }) => ({
        name,
        instructions,
      })),
      revision: note?.revision ?? 0,
      complete,
    });
    setFailure("");
    setConflict(false);
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues)
        issues[issue.path.join("-")] ??= issue.message;
      setErrors(issues);
      document.getElementById("field-" + Object.keys(issues)[0])?.focus();
      return;
    }
    setErrors({});
    if (complete) setPending(parsed.data);
    else void save(parsed.data);
  }
  async function save(body: SaveInput) {
    if (busy) return;
    setBusy(true);
    try {
      const saved = recordSchema.parse(
        await send("/consultations/" + visit.id, body, "PUT"),
      );
      setDirty(false);
      onSave(saved);
      toast(
        body.complete
          ? "Consultation and visit completed"
          : "Consultation draft saved",
      );
      if (body.complete) window.scrollTo(0, 0);
    } catch (err) {
      setFailure(errorMessage(err));
      setConflict(err instanceof ApiError && err.status === 409);
    } finally {
      setBusy(false);
    }
  }
  function props(key: string) {
    return {
      id: "field-" + key,
      "aria-invalid": !!errors[key],
      "aria-describedby": errors[key] ? "error-" + key : undefined,
    };
  }
  function hint(key: string) {
    return errors[key] ? (
      <span className="text-xs text-red-700" id={"error-" + key}>
        {errors[key]}
      </span>
    ) : null;
  }
  return (
    <form
      noValidate
      autoComplete="off"
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        validate(e.currentTarget, true);
      }}
    >
      <fieldset
        disabled={busy}
        className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"
      >
        <Card className="grid gap-4 p-5">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <ClipboardPenLine size={18} className="text-sea" />
              Clinical record
            </h2>
            <p className="mt-1 text-xs leading-5 text-muted">
              Fields marked * are required to complete the visit.
            </p>
          </div>
          {areas.map((key) => (
            <Field
              label={
                clinicalFields[key] + (key === "advice" ? " (optional)" : " *")
              }
              key={key}
            >
              <textarea
                {...props(key)}
                name={key}
                defaultValue={note?.[key] ?? ""}
                maxLength={4000}
                rows={key === "notes" ? 4 : 2}
                className="min-h-16 w-full resize-y rounded-lg border border-slate-300 p-3 text-sm font-normal aria-invalid:border-red-600"
              />
              {hint(key)}
            </Field>
          ))}
        </Card>
        <div className="grid min-w-0 gap-5">
          <Card className="grid gap-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <Pill className="text-sea" size={18} />
                Prescription
              </h2>
              <Button
                size="sm"
                variant="outline"
                disabled={items.length >= 20}
                onClick={() => {
                  setItems((prev) => [
                    ...prev,
                    { name: "", instructions: "", key: crypto.randomUUID() },
                  ]);
                  setDirty(true);
                }}
              >
                <Plus size={15} />
                Add item
              </Button>
            </div>
            {!items.length && (
              <p className="rounded-lg border border-dashed border-line p-4 text-sm leading-6 text-muted">
                No prescription items. Add an item only if needed.
              </p>
            )}
            {items.map((row, i) => (
              <fieldset
                className="grid min-w-0 gap-3 border-t border-line pt-2"
                key={row.key}
              >
                <legend className="pr-2 text-xs font-semibold text-muted">
                  Item {i + 1}
                </legend>
                <Field label="Item name *">
                  <Input
                    {...props("prescription-" + i + "-name")}
                    value={row.name}
                    maxLength={120}
                    onChange={(e) => changeItem(i, "name", e.target.value)}
                  />
                  {hint("prescription-" + i + "-name")}
                </Field>
                <Field label="Instructions *">
                  <Input
                    {...props("prescription-" + i + "-instructions")}
                    value={row.instructions}
                    maxLength={400}
                    onChange={(e) =>
                      changeItem(i, "instructions", e.target.value)
                    }
                  />
                  {hint("prescription-" + i + "-instructions")}
                </Field>
                <Button
                  className="justify-self-end text-red-700"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRemove(row.key)}
                >
                  <Trash2 size={14} />
                  Remove item {i + 1}
                </Button>
              </fieldset>
            ))}
            {items.length === 20 && (
              <p className="text-xs text-muted">
                Maximum of 20 prescription items.
              </p>
            )}
          </Card>
          <Card className="grid gap-4 p-5">
            <h2 className="font-semibold">Visit status</h2>
            <div
              className="grid gap-1 text-sm leading-6 text-muted"
              aria-live="polite"
            >
              {note && (
                <p>
                  Last saved by {note.editor?.name ?? "Unknown"} ·{" "}
                  {date(note.updatedAt, true)} IST
                </p>
              )}
              {dirty && (
                <p className="font-medium text-amber-800">Unsaved changes</p>
              )}
              <p>
                Save a draft to continue later. Completing the visit locks this
                record.
              </p>
            </div>
            {Object.keys(errors).length > 0 && (
              <Alert error>Review the highlighted fields.</Alert>
            )}
            {failure && (
              <Alert error>
                {failure}
                {conflict && (
                  <a
                    href={"?visit=" + visit.id}
                    className="block font-semibold underline"
                  >
                    Reopen saved version
                  </a>
                )}
              </Alert>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={(e) => {
                  if (e.currentTarget.form)
                    validate(e.currentTarget.form, false);
                }}
              >
                <Save size={16} />
                Save draft
              </Button>
              <Button type="submit">
                <Check size={17} />
                {busy ? "Saving…" : "Complete visit"}
              </Button>
            </div>
          </Card>
        </div>
      </fieldset>
      <ConfirmDialog
        open={!!leave}
        title="Discard unsaved changes?"
        description="Save a draft before leaving to keep these changes."
        confirmLabel="Discard changes"
        onClose={() => setLeave(undefined)}
        onConfirm={() => {
          if (leave) {
            setDirty(false);
            navigate(leave);
          }
        }}
      />
      <ConfirmDialog
        open={!!pending}
        title="Complete consultation?"
        description={
          "Save the final record for " +
          visit.patient.fullName +
          " (" +
          visit.patient.uhid +
          ") and mark this appointment completed. The record will become read-only."
        }
        confirmLabel="Save and complete"
        onClose={() => setPending(undefined)}
        onConfirm={() => {
          if (pending) void save(pending);
        }}
      />
      <ConfirmDialog
        open={!!remove}
        title="Remove prescription item?"
        description="This entry will be removed from the form. Save the consultation to apply the change."
        confirmLabel="Remove item"
        onClose={() => setRemove(undefined)}
        onConfirm={() => {
          setItems((prev) => prev.filter((i) => i.key !== remove));
          setDirty(true);
          setErrors({});
        }}
      />
    </form>
  );
}

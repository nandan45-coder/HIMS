import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import {
  matches,
  settingsSchema,
  charges,
  invoiceInput,
  calculate,
  categories,
  chargeNames,
  type Line,
  type Match,
  type Settings,
} from "../../../shared/billing";
import { useAuth, errorMessage } from "../auth";
import { useToast } from "../components/overlays";
import {
  Button,
  Card,
  Input,
  Select,
  Field,
  Alert,
  FormLayout,
} from "../components/ui";
import { PageHeader } from "../components/patterns";
import { Pending, useResource } from "../components/resource";
import { date } from "../patients/common";
import { query } from "../opd/common";
import { amount } from "./common";

export function Create({ patientId }: { patientId?: string }) {
  const settings = useResource("/billing/settings", settingsSchema);
  const [preset, setPreset] = useState(patientId);
  const [q, search] = useState("");
  const [chosen, choose] = useState<Match>();
  const { data, ...state } = useResource(
    chosen
      ? null
      : "/billing/patients?" + query(preset ? { id: preset } : { q }),
    matches,
    q ? 200 : 0,
  );
  const current = chosen ?? (preset ? data?.[0] : undefined);
  return (
    <>
      <PageHeader
        title="New invoice"
        description="Select a patient, add charges and review the amount before issuing."
        actions={
          <Button asChild variant="outline">
            <Link to="/billing">Cancel</Link>
          </Button>
        }
      />
      <Card className="mb-5 grid gap-3 p-5">
        {current || preset ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {current ? (
              <div>
                <p className="font-semibold wrap-anywhere">
                  {current.fullName}
                </p>
                <p className="text-sm text-muted">{current.uhid}</p>
              </div>
            ) : !data ? (
              <Pending {...state} />
            ) : (
              <Alert error>Active patient unavailable.</Alert>
            )}
            <Button
              variant="outline"
              onClick={() => {
                choose(undefined);
                setPreset(undefined);
                search("");
              }}
            >
              Change patient
            </Button>
          </div>
        ) : (
          <>
            <Field label="Existing patient">
              <Input
                type="search"
                maxLength={120}
                value={q}
                onChange={(e) => search(e.target.value)}
                placeholder="Search by name or UHID"
              />
            </Field>
            {!data ? (
              <Pending {...state} />
            ) : !data.length ? (
              <p className="text-sm text-muted">No matching active patient.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {data.map((p) => (
                  <button
                    className="grid gap-1 rounded-lg border border-line p-3 text-left text-sm font-semibold wrap-anywhere hover:border-sea hover:bg-teal-50"
                    key={p.id}
                    onClick={() => choose(p)}
                  >
                    {p.fullName}
                    <span className="text-xs font-normal text-muted">
                      {p.uhid}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </Card>
      {current &&
        (!settings.data ? (
          <Pending {...settings} />
        ) : (
          <Editor
            key={current.id}
            patient={current}
            rates={settings.data.chargeRates}
          />
        ))}
    </>
  );
}
function Editor({
  patient,
  rates,
}: {
  patient: Match;
  rates: Settings["chargeRates"];
}) {
  const { send } = useAuth(),
    toast = useToast(),
    [, setParams] = useSearchParams();
  function fresh(type: Line["type"]): Line {
    return {
      type,
      description: chargeNames[type],
      unitPrice: rates[type],
      quantity: 1,
    };
  }
  const [items, set] = useState(() => [fresh("CONSULTATION")]);
  const [admissionId, link] = useState(patient.admissions[0]?.id ?? "");
  const [discount, setDiscount] = useState("0"),
    [taxRate, setTax] = useState("0");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const input = { items, discount, taxRate };
  const valid = charges.safeParse(input);
  const totals = valid.success
    ? calculate(valid.data.items, valid.data.discount, valid.data.taxRate)
    : null;
  function update(index: number, change: Partial<Line>) {
    set(items.map((r, i) => (i === index ? { ...r, ...change } : r)));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = invoiceInput.safeParse({
      ...input,
      patientId: patient.id,
      admissionId: admissionId || null,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    if (!totals)
      return setError(
        "Check rates and discount. The total must be positive and within the supported range.",
      );
    setBusy(true);
    setError("");
    try {
      const created = z
        .object({ id: z.uuid() })
        .parse(await send("/billing/bills", parsed.data));
      toast("Invoice issued");
      setParams({ invoice: created.id }, { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormLayout onSubmit={submit}>
      {patient.admissions.length > 0 && (
        <Card className="p-5">
          <Field label="Admission">
            <Select value={admissionId} onChange={(e) => link(e.target.value)}>
              <option value="">Outpatient · No admission</option>
              {patient.admissions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.department} · Admitted {date(a.admittedAt, true)} IST
                </option>
              ))}
            </Select>
          </Field>
        </Card>
      )}
      <Card className="grid gap-4 p-5">
        <h2 className="font-semibold">Itemized charges</h2>
        {items.map((item, i) => (
          <div
            key={i}
            className="grid grid-cols-2 items-end gap-3 border-b border-line pb-4 lg:grid-cols-[1fr_1.5fr_0.45fr_0.8fr_auto]"
          >
            <Field label="Category">
              <Select
                value={item.type}
                onChange={(e) =>
                  update(i, fresh(e.target.value as Line["type"]))
                }
              >
                {categories.map((k) => (
                  <option key={k} value={k}>
                    {chargeNames[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Description">
              <Input
                required
                maxLength={150}
                value={item.description}
                onChange={(e) => update(i, { description: e.target.value })}
              />
            </Field>
            <Field label="Quantity">
              <Input
                type="number"
                min="1"
                max="9999"
                required
                value={item.quantity || ""}
                onChange={(e) =>
                  update(i, { quantity: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Rate (₹)">
              <Input
                inputMode="decimal"
                required
                value={item.unitPrice}
                onChange={(e) => update(i, { unitPrice: e.target.value })}
              />
            </Field>
            <Button
              variant="ghost"
              size="icon"
              disabled={items.length === 1}
              aria-label={"Remove charge " + (i + 1)}
              onClick={() => set(items.filter((_, n) => n !== i))}
            >
              <Trash2 size={17} />
            </Button>
          </div>
        ))}
        <Button
          className="w-fit"
          variant="outline"
          disabled={items.length >= 50}
          onClick={() => set([...items, fresh("OTHER")])}
        >
          <Plus size={16} />
          Add charge
        </Button>
      </Card>
      <Card className="grid gap-5 p-5 sm:grid-cols-2">
        <div className="grid content-start gap-4 sm:max-w-sm">
          <Field label="Discount (₹)">
            <Input
              required
              inputMode="decimal"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </Field>
          <Field label="Tax after discount (%)">
            <Input
              required
              inputMode="decimal"
              value={taxRate}
              onChange={(e) => setTax(e.target.value)}
            />
          </Field>
        </div>
        <div
          className="grid content-start gap-3 rounded-xl bg-slate-50 p-4 text-sm tabular-nums"
          aria-live="polite"
        >
          {totals ? (
            <>
              <p className="flex justify-between">
                Subtotal <span>{amount(totals.subtotal)}</span>
              </p>
              <p className="flex justify-between">
                Discount{" "}
                <span>
                  {Number(discount) > 0 && "−"}
                  {amount(discount)}
                </span>
              </p>
              <p className="flex justify-between">
                Tax <span>{amount(totals.tax)}</span>
              </p>
              <p className="flex flex-wrap justify-between border-t border-line pt-3 text-lg font-bold">
                Grand total <span>{amount(totals.total)}</span>
              </p>
            </>
          ) : (
            <p>Check charges, tax and discount to preview the total.</p>
          )}
        </div>
      </Card>
      {error && <Alert error>{error}</Alert>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="text-sm text-muted">
          Issued invoices cannot be edited.
        </span>
        <Button type="submit" disabled={busy}>
          {busy ? "Issuing…" : "Issue invoice"}
        </Button>
      </div>
    </FormLayout>
  );
}

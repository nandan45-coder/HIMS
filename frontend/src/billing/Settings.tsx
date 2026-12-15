import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { QrCode, IndianRupee } from "lucide-react";
import {
  categories,
  chargeNames,
  settingsInput,
  settingsSchema,
  type Settings,
} from "../../../shared/billing";
import { useAuth, errorMessage } from "../auth";
import { PageHeader } from "../components/patterns";
import {
  Button,
  Card,
  Field,
  Input,
  FormLayout,
  Alert,
} from "../components/ui";
import { Pending, useResource } from "../components/resource";
import { useToast } from "../components/overlays";
import { Upload, readImage } from "./common";
export default function HospitalSettings() {
  const { data, ...state } = useResource("/billing/settings", settingsSchema);
  return (
    <>
      <PageHeader
        title="Hospital Settings"
        description="Payment instructions and sample charge rates for this hospital."
        actions={
          <Button asChild variant="outline">
            <Link to="/billing">Open billing</Link>
          </Button>
        }
      />
      {data ? (
        <Editor settings={data} reload={state.reload} />
      ) : (
        <Pending {...state} />
      )}
    </>
  );
}
function Editor({
  settings: s,
  reload,
}: {
  settings: Settings;
  reload: () => void;
}) {
  const { send } = useAuth(),
    toast = useToast();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? "").trim();
    setError("");
    setBusy(true);
    try {
      const qrImage =
        (await readImage(form, true)) ??
        (form.has("remove") ? null : s.qrImage);
      const parsed = settingsInput.safeParse({
        upiId: field("upiId") || null,
        payeeName: field("payeeName") || null,
        qrImage,
        chargeRates: Object.fromEntries(categories.map((k) => [k, field(k)])),
      });
      if (!parsed.success) return setError(parsed.error.issues[0]!.message);
      await send("/billing/settings", parsed.data, "PATCH").catch((e) => {
        throw Error(errorMessage(e));
      });
      toast("Hospital settings saved");
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormLayout onSubmit={submit}>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="grid gap-5 p-5 sm:p-6">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <QrCode className="text-sea" size={20} />
              UPI instructions
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              {s.name} · Enter the hospital’s UPI ID and payee to generate an
              invoice QR. Clear both fields and remove any uploaded QR to
              disable it.
            </p>
          </div>
          <Field label="Hospital UPI ID">
            <Input
              name="upiId"
              placeholder="name@bank"
              defaultValue={s.upiId ?? ""}
            />
          </Field>
          <Field label="Payee display name">
            <Input
              name="payeeName"
              maxLength={80}
              defaultValue={s.payeeName ?? ""}
            />
          </Field>
          {s.qrImage && (
            <div>
              <img width="140" src={s.qrImage} alt="Saved hospital UPI QR" />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="remove" />
                Remove saved QR
              </label>
            </div>
          )}
          <Upload qr />
          <p className="text-sm text-muted">
            The optional static QR must match this UPI ID and have no preset
            amount. The invoice QR includes the balance.
          </p>
        </Card>
        <Card className="grid gap-5 p-5 sm:p-6">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <IndianRupee className="text-sea" size={20} />
              Sample rates
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Default prices in INR for new lines. Staff can adjust a rate
              before issuing an invoice.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {categories.map((k) => (
              <Field key={k} label={chargeNames[k] + " (₹)"}>
                <Input
                  name={k}
                  inputMode="decimal"
                  required
                  defaultValue={s.chargeRates[k]}
                />
              </Field>
            ))}
          </div>
        </Card>
      </div>
      {error && <Alert error>{error}</Alert>}
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </FormLayout>
  );
}

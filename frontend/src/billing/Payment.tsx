import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { z } from "zod";
import { QRCodeSVG } from "qrcode.react";
import { ShieldCheck } from "lucide-react";
import {
  upiIntent,
  claimInput,
  decision,
  paise,
  type Invoice,
  type Payment,
} from "../../../shared/billing";
import { todayInHospital } from "../../../shared/patients";
import { useAuth, errorMessage } from "../auth";
import { date } from "../patients/common";
import { useResource, Pending } from "../components/resource";
import { useToast, Dialog } from "../components/overlays";
import {
  Button,
  Card,
  Input,
  FormLayout,
  Field,
  DateInput,
  Alert,
} from "../components/ui";
import { Upload, readImage, amount, Status } from "./common";

export function Instructions({
  bill,
  done,
}: {
  bill: Invoice;
  done: () => void;
}) {
  const [open, set] = useState(false),
    [custom, toggle] = useState(false);
  const { upiId, payeeName, qrImage } = bill.hospital;
  return (
    <Card className="overflow-hidden">
      <div className="grid gap-1 bg-[#102c49] p-5 text-white">
        <span className="text-sm text-slate-200">Outstanding balance</span>
        <strong className="text-3xl tabular-nums wrap-anywhere">
          {amount(bill.outstanding)}
        </strong>
        <p className="text-sm">Reference · {bill.number}</p>
      </div>
      <div className="grid gap-4 p-5 text-sm">
        {bill.status === "PAID" ? (
          <div className="flex items-center gap-2 font-semibold text-sea">
            <ShieldCheck size={20} />
            Paid in full
          </div>
        ) : (
          <>
            {bill.pending > 0 && (
              <Alert>
                A transfer is awaiting verification. Check its status before
                paying again.
              </Alert>
            )}
            {upiId && payeeName ? (
              <div className="grid justify-items-center gap-2 text-center wrap-anywhere">
                <h2 className="font-semibold">
                  {custom ? "Hospital QR" : "Scan to pay by UPI"}
                </h2>
                {custom && qrImage ? (
                  <img
                    className="max-h-56"
                    src={qrImage}
                    alt="Hospital UPI QR"
                  />
                ) : (
                  <QRCodeSVG
                    title="UPI QR for outstanding balance"
                    role="img"
                    aria-label="UPI QR for outstanding balance"
                    size={212}
                    className="h-auto max-w-full"
                    level="M"
                    marginSize={4}
                    value={upiIntent(
                      upiId,
                      payeeName,
                      bill.outstanding,
                      bill.number,
                    )}
                  />
                )}
                <strong>{payeeName}</strong>
                <p className="font-mono text-sea">{upiId}</p>
                {custom && (
                  <p>
                    Enter {amount(bill.outstanding)} and use reference{" "}
                    {bill.number}.
                  </p>
                )}
                {qrImage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggle(!custom)}
                  >
                    {custom ? "Show invoice QR" : "Show hospital QR"}
                  </Button>
                )}
              </div>
            ) : (
              <Alert>
                UPI QR is unavailable. Admin can configure the hospital payee in
                Hospital Settings.
              </Alert>
            )}
            <p className="leading-6 text-muted">
              Only transfers verified against the hospital’s bank records reduce
              this balance. A QR code or screenshot cannot confirm payment.
            </p>
            <Button onClick={() => set(true)}>Submit transfer</Button>
          </>
        )}
      </div>
      {open && <Submit bill={bill} close={() => set(false)} done={done} />}
    </Card>
  );
}
function Submit({
  bill,
  close,
  done,
}: {
  bill: Invoice;
  close: () => void;
  done: () => void;
}) {
  const { send } = useAuth(),
    toast = useToast();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const parsed = claimInput.safeParse({
        amount: form.get("amount"),
        paymentDate: form.get("paymentDate"),
        reference: form.get("reference"),
        attachment: await readImage(form),
      });
      if (!parsed.success) return setError(parsed.error.issues[0]!.message);
      if (paise(parsed.data.amount) > paise(bill.outstanding))
        return setError("Enter an amount within the outstanding balance.");
      await send("/billing/bills/" + bill.id + "/payments", parsed.data).catch(
        (e) => {
          throw Error(errorMessage(e));
        },
      );
      toast("Transfer submitted for verification");
      close();
      done();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      title="Submit UPI transfer"
      onClose={() => {
        if (!busy) close();
      }}
      description={
        bill.number + " · " + amount(bill.outstanding) + " outstanding"
      }
    >
      <FormLayout className="mt-5" onSubmit={submit}>
        <Field label="UTR / transaction reference">
          <Input
            name="reference"
            required
            maxLength={40}
            autoComplete="off"
            placeholder="6–40 letters or digits"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Claimed amount (₹)">
            <Input
              name="amount"
              required
              inputMode="decimal"
              defaultValue={bill.outstanding}
            />
          </Field>
          <Field label="Payment date">
            <DateInput
              name="paymentDate"
              required
              max={todayInHospital()}
              defaultValue={todayInHospital()}
            />
          </Field>
        </div>
        <Upload />
        <Alert>
          Billing or Admin must check this transfer before a receipt is issued.
        </Alert>
        {error && <Alert error>{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Submitting…" : "Send for verification"}
          </Button>
        </div>
      </FormLayout>
    </Dialog>
  );
}
const proof = z.string();
function Attachment({ id }: { id: string }) {
  const { data, ...state } = useResource(
    "/billing/payments/" + id + "/attachment",
    proof,
  );
  return data ? (
    <img
      src={data}
      alt="Submitted transfer screenshot"
      className="max-h-96 max-w-full object-contain"
    />
  ) : (
    <Pending {...state} />
  );
}
export function Transfer({
  payment: p,
  canReview,
  bill,
  done,
  highlight,
}: {
  payment: Payment;
  canReview: boolean;
  bill: Invoice;
  done: () => void;
  highlight: boolean;
}) {
  const [show, toggle] = useState(false);
  return (
    <section
      className={
        "grid gap-3 border-t border-line p-5 text-sm wrap-anywhere " +
        (highlight ? "bg-teal-50/50" : "")
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-lg">{amount(p.amount)}</strong>
        <Status value={p.status} />
      </div>
      <p>
        {p.mode} · {date(p.paymentDate)} ·{" "}
        <span className="font-mono">{p.reference}</span>
      </p>
      {p.reviewer && p.reviewedAt && (
        <p className="text-muted">
          Reviewed by {p.reviewer.name} · {date(p.reviewedAt, true)} IST
          {p.reviewReason && (
            <span className="mt-1 block">{p.reviewReason}</span>
          )}
        </p>
      )}
      {p.receiptNumber && (
        <Button variant="outline" size="sm" className="w-fit" asChild>
          <Link to={"?invoice=" + bill.id + "&receipt=" + p.id}>
            View receipt
          </Link>
        </Button>
      )}
      {p.hasAttachment && canReview && (
        <>
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => toggle(!show)}
          >
            {show ? "Hide screenshot" : "View screenshot"}
          </Button>
          {show && <Attachment id={p.id} />}
        </>
      )}
      {p.status === "VERIFICATION_REQUIRED" && canReview && (
        <Review bill={bill} payment={p} done={done} />
      )}
    </section>
  );
}
function Review({
  bill,
  payment: p,
  done,
}: {
  bill: Invoice;
  payment: Payment;
  done: () => void;
}) {
  const { send } = useAuth(),
    toast = useToast();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const over = paise(p.amount) > paise(bill.outstanding);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    const parsed = decision.safeParse({
      action,
      checked: form.has("checked"),
      reason: form.get("reason"),
    });
    if (!parsed.success)
      return setError("Confirm the check and enter a reason.");
    setBusy(true);
    setError("");
    try {
      await send("/billing/payments/" + p.id + "/review", parsed.data, "PATCH");
      toast(
        action === "approve"
          ? "Transfer verified. Receipt issued."
          : "Transfer rejected",
      );
      done();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormLayout
      onSubmit={submit}
      className="rounded-xl border border-line bg-slate-50 p-4"
    >
      <label className="flex items-start gap-2 leading-5">
        <input
          className="mt-1 shrink-0 accent-teal-700"
          required
          type="checkbox"
          name="checked"
        />
        I compared the UTR, date and amount with the hospital’s bank or UPI
        records.
      </label>
      <Field label="Decision reason">
        <Input
          required
          name="reason"
          maxLength={300}
          placeholder="Explain the match or discrepancy"
        />
      </Field>
      {over && (
        <Alert error>
          The claim exceeds the remaining balance and cannot be approved.
        </Alert>
      )}
      {error && <Alert error>{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" value="approve" disabled={busy || over}>
          Approve transfer
        </Button>
        <Button type="submit" variant="outline" value="reject" disabled={busy}>
          Reject transfer
        </Button>
      </div>
    </FormLayout>
  );
}

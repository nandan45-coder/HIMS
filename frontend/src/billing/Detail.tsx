import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router";
import { Printer, ArrowLeft, RefreshCw } from "lucide-react";
import {
  invoice,
  chargeNames,
  type Invoice,
  type Payment,
} from "../../../shared/billing";
import { Pending, useResource } from "../components/resource";
import { PageHeader } from "../components/patterns";
import { Button, Card, Alert } from "../components/ui";
import { date } from "../patients/common";
import { amount, Status } from "./common";
import { Instructions, Transfer } from "./Payment";

export function Detail({
  id,
  review,
  focus,
  back,
}: {
  id: string;
  review: boolean;
  focus: string | null;
  back: string;
}) {
  const { data: bill, ...state } = useResource("/billing/bills/" + id, invoice);
  const [params] = useSearchParams();
  const receipt = bill?.payments.find(
    (p) => p.receiptNumber && p.id === params.get("receipt"),
  );
  const paper = bill && <Document bill={bill} receipt={receipt} />;
  return (
    <>
      <Button asChild size="sm" variant="ghost" className="mb-2">
        <Link to={receipt ? "?invoice=" + id : "?tab=" + back}>
          <ArrowLeft size={15} />
          {receipt ? "Back to invoice" : "Back to billing"}
        </Link>
      </Button>
      <PageHeader
        title={receipt ? "Payment receipt" : "Invoice details"}
        actions={
          bill && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={state.reload}>
                <RefreshCw size={16} />
                Refresh
              </Button>
              <Button onClick={() => window.print()}>
                <Printer size={16} />
                Print / Save PDF
              </Button>
            </div>
          )
        }
      />
      {!bill ? (
        <Pending {...state} />
      ) : (
        <>
          {params.has("receipt") && !receipt && (
            <Alert error>Receipt unavailable for this transfer.</Alert>
          )}
          <div
            className={
              receipt
                ? "mx-auto max-w-3xl"
                : "grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]"
            }
          >
            <div className="grid min-w-0 gap-5">
              <Card className="p-5 sm:p-7">{paper}</Card>
              {!receipt && (
                <Card>
                  <h2 className="p-5 font-semibold">Payment history</h2>
                  {!bill.payments.length && (
                    <p className="px-5 pb-5 text-sm text-muted">
                      No transfers submitted for this invoice.
                    </p>
                  )}
                  {bill.payments
                    .slice()
                    .sort(
                      (a, b) => Number(b.id === focus) - Number(a.id === focus),
                    )
                    .map((p) => (
                      <Transfer
                        key={p.id}
                        payment={p}
                        canReview={review}
                        bill={bill}
                        done={state.reload}
                        highlight={focus === p.id}
                      />
                    ))}
                </Card>
              )}
            </div>
            {!receipt && (
              <div className="row-start-1 min-w-0 xl:col-start-2 xl:row-start-auto">
                <Instructions bill={bill} done={state.reload} />
              </div>
            )}
          </div>
          {createPortal(
            <div className="billing-print hidden">{paper}</div>,
            document.body,
          )}
        </>
      )}
    </>
  );
}
function Document({
  bill: b,
  receipt: r,
}: {
  bill: Invoice;
  receipt?: Payment;
}) {
  const sums = [
    ["Subtotal", amount(b.subtotal)],
    ["Discount", (Number(b.discount) > 0 ? "−" : "") + amount(b.discount)],
    ["Tax (" + b.taxRate + "%)", amount(b.tax)],
    ["Grand total", amount(b.total)],
    ["Verified payments", amount(b.paid)],
    ["Outstanding", amount(b.outstanding)],
  ];
  return (
    <article className="grid gap-6 text-sm wrap-anywhere tabular-nums">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-sea pb-5">
        <div>
          <p className="mb-1 text-xs font-bold tracking-widest text-sea uppercase">
            {r ? "Payment receipt" : "Invoice"}
          </p>
          <h2 className="text-lg font-bold">{b.hospital.name}</h2>
          <p className="mt-1 font-mono text-xs">
            {r ? r.receiptNumber : b.number}
          </p>
        </div>
        <div className="grid justify-items-start gap-2">
          <Status value={r ? "VERIFIED" : b.status} />
          <span className="text-xs text-muted">
            {date(r?.reviewedAt ?? b.createdAt, true)} IST
          </span>
        </div>
      </header>
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <p className="mb-1 text-xs text-muted">Patient</p>
          <strong>{b.patient.fullName}</strong>
          <p className="font-mono text-xs text-muted">{b.patient.uhid}</p>
        </div>
        <div>
          <p className="mb-1 text-xs text-muted">
            {r ? "Invoice reference" : "Visit"}
          </p>
          <strong>
            {r
              ? b.number
              : b.admission
                ? b.admission.department + " · IPD"
                : "Outpatient"}
          </strong>
          {!r && b.admission && (
            <p className="text-xs text-muted">
              Admitted {date(b.admission.admittedAt, true)} IST
            </p>
          )}
        </div>
      </div>
      {r ? (
        <>
          <div className="rounded-lg bg-teal-50 p-5 text-teal-900">
            <p>Amount received</p>
            <strong className="text-2xl">{amount(r.amount)}</strong>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            {[
              ["Method", r.mode],
              ["UTR / reference", r.reference],
              ["Payment date", date(r.paymentDate)],
              ["Verified by", r.reviewer?.name],
              [
                "Balance after payment",
                r.balanceAfter && amount(r.balanceAfter),
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="mt-1 font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <>
          <table
            aria-label="Itemized charges"
            className="w-full table-fixed text-left text-xs sm:text-sm"
          >
            <thead className="border-y border-line bg-slate-50 text-muted">
              <tr>
                <th className="w-[36%] py-3 pl-1">Charge</th>
                <th className="w-[12%] text-right">Qty</th>
                <th className="text-right">Rate</th>
                <th className="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {b.items.map((item, i) => (
                <tr key={i} className="border-b border-line">
                  <td className="py-3 pl-1 font-semibold">
                    {item.description}
                    {item.description !== chargeNames[item.type] && (
                      <span className="block text-xs font-normal text-muted">
                        {chargeNames[item.type]}
                      </span>
                    )}
                  </td>
                  <td className="text-right">{item.quantity}</td>
                  <td className="text-right">{amount(item.unitPrice)}</td>
                  <td className="text-right font-semibold">
                    {amount(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto grid w-full max-w-sm gap-2">
            {sums.map(([key, value], i) => (
              <div
                key={key}
                className={
                  "flex flex-wrap justify-between gap-2 " +
                  (i === 5
                    ? "rounded-lg bg-teal-50 p-3 text-base font-bold text-teal-900"
                    : i === 3
                      ? "border-t border-line pt-3 font-bold"
                      : "text-muted")
                }
              >
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <footer className="border-t border-line pt-3 text-xs text-muted">
        Fictional demo data · All amounts in INR ·{" "}
        {r
          ? "Receipt for a manually verified transfer"
          : "Only verified payments are credited"}
      </footer>
    </article>
  );
}

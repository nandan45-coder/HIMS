import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { z } from "zod";
import { Plus, FileText, ShieldCheck, Settings, RefreshCw } from "lucide-react";
import {
  billPage,
  historyPage,
  labels,
  accounts,
  reviews,
} from "../../../shared/billing";
import { useSession } from "../auth";
import {
  Button,
  Card,
  Input,
  Select,
  EmptyState,
  Pagination,
  Tabs,
} from "../components/ui";
import { PageHeader, DataTable } from "../components/patterns";
import { Pending, useResource } from "../components/resource";
import { query } from "../opd/common";
import { date } from "../patients/common";
import { Status, amount } from "./common";
import { Create } from "./Create";
import { Detail } from "./Detail";

export default function Billing() {
  const { permissions } = useSession(),
    [params, set] = useSearchParams();
  const manage = permissions.includes("billing.manage"),
    admin = permissions.includes("settings.manage");
  const id = z.uuid().safeParse(params.get("invoice")).data,
    patient = z.uuid().safeParse(params.get("patient")).data;
  const tab =
    manage && ["queue", "history"].includes(params.get("tab") ?? "")
      ? params.get("tab")!
      : "invoices";
  if (id)
    return (
      <Detail
        key={id}
        id={id}
        review={manage}
        focus={params.get("payment")}
        back={tab}
      />
    );
  if (manage && params.has("new")) return <Create patientId={patient} />;
  const invoices = <Invoices manage={manage} />;
  return (
    <>
      <PageHeader
        title="Billing & Payments"
        description={
          manage
            ? "Issue invoices and verify transfers against hospital records."
            : "Find an invoice and submit UPI transfer details for review."
        }
        actions={
          manage && (
            <div className="flex flex-wrap gap-2">
              {admin && (
                <Button asChild variant="outline">
                  <Link to="/settings">
                    <Settings size={16} />
                    Settings
                  </Link>
                </Button>
              )}
              <Button asChild>
                <Link to="?new=1">
                  <Plus size={16} />
                  New invoice
                </Link>
              </Button>
            </div>
          )
        }
      />
      {manage ? (
        <Tabs
          label="Billing workspace"
          value={tab}
          onChange={(tab) => set({ tab })}
          items={[
            { label: "Invoices", value: "invoices", content: invoices },
            {
              label: "Verification queue",
              value: "queue",
              content: <Transfers queue />,
            },
            {
              label: "Payment history",
              value: "history",
              content: <Transfers queue={false} />,
            },
          ]}
        />
      ) : (
        invoices
      )}
    </>
  );
}
function useFilters() {
  const [filters, set] = useState({ q: "", status: "", page: 1 });
  return {
    filters,
    update: (changes: Partial<typeof filters>) =>
      set((f) => ({ ...f, page: 1, ...changes })),
  };
}
function Invoices({ manage }: { manage: boolean }) {
  const { filters, update } = useFilters();
  const { data, ...state } = useResource(
    "/billing/bills?" + query(filters),
    billPage,
    filters.q ? 220 : 0,
  );
  return (
    <Card>
      <div className="grid items-center gap-3 p-4 sm:flex sm:flex-wrap">
        <Input
          type="search"
          aria-label="Search invoices"
          placeholder="Invoice number, patient or UHID"
          maxLength={120}
          className="sm:flex-1"
          value={filters.q}
          onChange={(e) => update({ q: e.target.value })}
        />
        <Select
          aria-label="Bill status"
          value={filters.status}
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">All statuses</option>
          {([...accounts, "VERIFICATION_REQUIRED", "REJECTED"] as const).map(
            (k) => (
              <option key={k} value={k}>
                {k === "REJECTED" ? "Has a rejection" : labels[k]}
              </option>
            ),
          )}
        </Select>
        <Button variant="outline" onClick={state.reload}>
          <RefreshCw size={15} />
          Refresh
        </Button>
      </div>
      {!data ? (
        <Pending {...state} />
      ) : (
        <>
          <DataTable
            label="Invoices"
            rows={data.rows}
            getKey={(r) => r.id}
            empty={
              <EmptyState
                icon={FileText}
                title="No invoices found"
                description={
                  filters.q || filters.status
                    ? "Try another patient or status."
                    : manage
                      ? "Create an invoice for an existing fictional patient."
                      : "Invoices appear here when issued by Billing or Admin."
                }
              />
            }
            columns={[
              {
                title: "Invoice",
                key: "number",
                cell: (r) => (
                  <div className="grid gap-1 whitespace-nowrap">
                    <Link
                      className="font-semibold text-sea underline"
                      to={"?invoice=" + r.id}
                    >
                      {r.number}
                    </Link>
                    <span className="text-xs text-muted">
                      {date(r.createdAt)}
                    </span>
                  </div>
                ),
              },
              {
                title: "Patient",
                key: "patient",
                cell: (r) => (
                  <div className="grid gap-1">
                    <span className="font-semibold">{r.patient.fullName}</span>
                    <span className="font-mono text-xs text-muted">
                      {r.patient.uhid}
                    </span>
                  </div>
                ),
              },
              { title: "Total", key: "total", cell: (r) => amount(r.total) },
              { title: "Verified", key: "paid", cell: (r) => amount(r.paid) },
              {
                title: "Outstanding",
                key: "due",
                cell: (r) => <strong>{amount(r.outstanding)}</strong>,
              },
              {
                title: "Status",
                key: "status",
                cell: (r) => (
                  <div className="flex flex-wrap gap-1">
                    <Status value={r.status} />
                    {r.pending > 0 && <Status value="VERIFICATION_REQUIRED" />}
                  </div>
                ),
              },
              {
                title: "Open",
                key: "open",
                hiddenTitle: true,
                cell: (r) => (
                  <Button asChild size="sm" variant="outline">
                    <Link to={"?invoice=" + r.id}>View</Link>
                  </Button>
                ),
              },
            ]}
          />
          <Pagination
            page={data.page}
            total={data.total}
            size={data.size}
            onPage={(page) => update({ page })}
          />
        </>
      )}
    </Card>
  );
}
function Transfers({ queue }: { queue: boolean }) {
  const { filters, update } = useFilters();
  const { data, ...state } = useResource(
    "/billing/payments?" +
      query({
        ...filters,
        status: queue ? "VERIFICATION_REQUIRED" : filters.status,
      }),
    historyPage,
    filters.q ? 220 : 0,
  );
  return (
    <Card>
      {queue && (
        <div className="flex items-center gap-3 rounded-t-2xl bg-teal-50 px-5 py-4 text-sm text-teal-900">
          <ShieldCheck className="shrink-0" size={20} />
          Compare each transfer with the hospital’s bank or UPI records before
          deciding. A screenshot alone cannot confirm payment.
        </div>
      )}
      <div className="grid gap-3 p-4 sm:flex sm:flex-wrap">
        <Input
          type="search"
          aria-label="Search transfers"
          placeholder="UTR, invoice number or UHID"
          maxLength={120}
          className="sm:flex-1"
          value={filters.q}
          onChange={(e) => update({ q: e.target.value })}
        />
        {!queue && (
          <Select
            aria-label="Transfer status"
            value={filters.status}
            onChange={(e) => update({ status: e.target.value })}
          >
            <option value="">All transfers</option>
            {reviews.map((k) => (
              <option value={k} key={k}>
                {labels[k]}
              </option>
            ))}
          </Select>
        )}
        <Button variant="outline" onClick={state.reload}>
          <RefreshCw size={15} />
          Refresh
        </Button>
      </div>
      {!data ? (
        <Pending {...state} />
      ) : (
        <>
          <DataTable
            label={queue ? "Verification queue" : "Payment history"}
            rows={data.rows}
            getKey={(r) => r.id}
            empty={
              <EmptyState
                icon={ShieldCheck}
                title={
                  queue ? "No transfers awaiting review" : "No transfers found"
                }
                description="Submitted transfers appear here when they match your filters."
              />
            }
            columns={[
              {
                key: "utr",
                title: "UTR / reference",
                cell: (r) => (
                  <div className="grid gap-1">
                    <span className="font-mono font-semibold wrap-anywhere">
                      {r.reference}
                    </span>
                    <span className="text-xs text-muted">
                      {date(r.paymentDate)}
                    </span>
                  </div>
                ),
              },
              {
                key: "bill",
                title: "Invoice",
                cell: (r) => (
                  <div className="grid gap-1">
                    <span>{r.bill.number}</span>
                    <span className="text-xs text-muted">
                      {r.bill.patient.fullName} · {r.bill.patient.uhid}
                    </span>
                  </div>
                ),
              },
              {
                key: "amount",
                title: "Amount",
                cell: (r) => <strong>{amount(r.amount)}</strong>,
              },
              {
                key: "status",
                title: "Status",
                cell: (r) => <Status value={r.status} />,
              },
              {
                key: "open",
                title: "Open",
                hiddenTitle: true,
                cell: (r) => (
                  <Button
                    asChild
                    size="sm"
                    variant={queue ? "primary" : "outline"}
                  >
                    <Link
                      to={
                        "?" +
                        query({
                          tab: queue ? "queue" : "history",
                          invoice: r.bill.id,
                          payment: r.id,
                        })
                      }
                    >
                      {queue ? "Review" : "View"}
                    </Link>
                  </Button>
                ),
              },
            ]}
          />
          <Pagination
            page={data.page}
            total={data.total}
            size={data.size}
            onPage={(page) => update({ page })}
          />
        </>
      )}
    </Card>
  );
}

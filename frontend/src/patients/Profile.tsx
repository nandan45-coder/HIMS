import { useState } from "react";
import { Link } from "react-router";
import { z } from "zod";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ClipboardList,
  LockKeyhole,
  Pencil,
  Phone,
  UserRound,
  HeartPulse,
  type LucideIcon,
} from "lucide-react";
import {
  historyRow,
  patientSchema,
  sections,
  type Patient,
  type Section,
} from "../../../shared/patients";
import { useAuth, useSession, errorMessage } from "../auth";
import { ConfirmDialog, useToast } from "../components/overlays";
import { Alert, Badge, Button, Card, EmptyState, Tabs } from "../components/ui";
import { age, Avatar, date, Pending, Status, usePatientData } from "./common";
import { PatientForm } from "./PatientForm";

const titles: Record<Section, string> = {
  appointments: "Appointments",
  consultations: "Consultations",
  admissions: "Admissions",
  bills: "Bills",
  payments: "Payments",
  discharges: "Discharge history",
};
const historySchema = z.object({
  rows: z.array(historyRow),
  page: z.number(),
  hasMore: z.boolean(),
});
function Details({ items }: { items: [string, string | null][] }) {
  return (
    <dl className="grid gap-4 text-sm">
      {items.map(([key, value]) => (
        <div key={key}>
          <dt className="mb-1 text-xs text-muted">{key}</dt>
          <dd className="leading-6 font-medium whitespace-pre-wrap wrap-anywhere">
            {value || "Not provided"}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function Panel({
  title,
  icon: Icon,
  items,
}: {
  title: string;
  icon: LucideIcon;
  items: [string, string | null][];
}) {
  return (
    <Card className="p-5">
      <h2 className="mb-5 flex items-center gap-2 border-b border-line pb-4 font-semibold">
        <Icon className="text-sea" size={18} />
        {title}
      </h2>
      <Details items={items} />
    </Card>
  );
}
function Overview({ patient: p }: { patient: Patient }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Panel
        icon={UserRound}
        title="Patient details"
        items={[
          ["Date of birth", date(p.dateOfBirth)],
          ["Gender", p.gender],
          ["Registered", date(p.createdAt, true)],
          ...(p.archivedAt
            ? [["Archived", date(p.archivedAt, true)] as [string, string]]
            : []),
        ]}
      />
      <Panel
        icon={Phone}
        title="Contact details"
        items={[
          ["Phone", p.phone],
          ["Address", p.address],
        ]}
      />
      <Panel
        icon={HeartPulse}
        title="Emergency contact"
        items={[
          ["Contact name", p.emergencyContactName],
          ["Contact phone", p.emergencyContact],
        ]}
      />
    </div>
  );
}
function History({ id, section }: { id: string; section: Section }) {
  const [page, setPage] = useState(1);
  const { data, error, reload } = usePatientData(
    "/patients/" + id + "/history/" + section + "?page=" + page,
    historySchema,
  );
  if (!data) return <Pending error={error} reload={reload} />;
  if (!data.rows.length && page === 1)
    return (
      <Card>
        <EmptyState
          icon={ClipboardList}
          title={"No " + section + " yet"}
          description="Entries linked to this patient will appear here."
        />
      </Card>
    );
  return (
    <Card className="divide-y divide-line">
      {data.rows.map((row) => (
        <article key={row.id} className="grid gap-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-semibold wrap-anywhere">{row.title}</h2>
            {row.status && (
              <Badge tone="blue" className="capitalize">
                {row.status.replaceAll("_", " ").toLowerCase()}
              </Badge>
            )}
            <time className="text-sm text-muted sm:ml-auto" dateTime={row.date}>
              {date(row.date, true)}
            </time>
          </div>
          {!!row.details.length && <Details items={row.details} />}
          {section === "bills" && (
            <Link
              className="w-fit text-sm font-semibold text-sea hover:underline"
              to={"/billing?invoice=" + row.id}
            >
              View invoice
            </Link>
          )}
          {row.appointmentId && (
            <Link
              className="w-fit text-sm font-semibold text-sea hover:underline"
              to={"/consultations?visit=" + row.appointmentId}
            >
              View consultation summary
            </Link>
          )}
        </article>
      ))}
      {(page > 1 || data.hasMore) && (
        <div className="flex items-center justify-end gap-3 p-4 text-sm">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          Page {page}
          <Button
            variant="outline"
            disabled={!data.hasMore}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </Card>
  );
}
export function Profile({ id }: { id: string }) {
  const { permissions } = useSession();
  const { send } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState("overview");
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const path = "/patients/" + encodeURIComponent(id);
  const { data: p, error, reload } = usePatientData(path, patientSchema);
  const action = p?.archivedAt ? "Restore" : "Archive";
  async function toggle() {
    if (!p || busy) return;
    setBusy(true);
    setFailure("");
    try {
      await send(path + "/archive", { archived: !p.archivedAt }, "PATCH");
      toast(p.archivedAt ? "Patient restored" : "Patient archived");
      reload();
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link
        to="/patients"
        className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-sea hover:underline"
      >
        <ArrowLeft size={16} />
        Back to patients
      </Link>
      {!p ? (
        <Pending error={error} reload={reload} />
      ) : (
        <>
          <Card className="mb-6 flex flex-wrap items-center justify-between gap-5 p-5 sm:p-6">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar large patient={p} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold tracking-tight wrap-anywhere">
                    {p.fullName}
                  </h1>
                  <Status patient={p} />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                  <span className="font-mono font-semibold text-sea">
                    {p.uhid}
                  </span>{" "}
                  · {age(p.dateOfBirth)} · {p.gender}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!p.archivedAt && permissions.includes("appointments.manage") && (
                <Button asChild variant="outline">
                  <Link to={"/appointments?book=" + p.id}>
                    Book appointment
                  </Link>
                </Button>
              )}
              {!p.archivedAt && permissions.includes("admissions.manage") && (
                <Button asChild variant="outline">
                  <Link to={"/admissions?admit=" + p.id}>Admit patient</Link>
                </Button>
              )}
              {!p.archivedAt && permissions.includes("billing.manage") && (
                <Button asChild variant="outline">
                  <Link to={"/billing?new=1&patient=" + p.id}>New invoice</Link>
                </Button>
              )}
              {permissions.includes("patients.archive") && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirm(true)}
                >
                  {p.archivedAt ? (
                    <ArchiveRestore size={16} />
                  ) : (
                    <Archive size={16} />
                  )}
                  {action}
                </Button>
              )}
              {!p.archivedAt && (
                <Button disabled={busy} onClick={() => setEdit(true)}>
                  <Pencil size={16} />
                  Edit patient
                </Button>
              )}
            </div>
          </Card>
          {failure && (
            <div className="mb-4">
              <Alert error>{failure}</Alert>
            </div>
          )}
          <Tabs
            label="Patient record"
            value={tab}
            onChange={setTab}
            items={[
              {
                value: "overview",
                label: "Overview",
                content: <Overview patient={p} />,
              },
              ...sections.map((section) => ({
                value: section,
                label: titles[section],
                content:
                  permissions.includes("patients.history") ||
                  section === "admissions" ||
                  section === "appointments" ? (
                    <History id={p.id} section={section} />
                  ) : (
                    <Card>
                      <EmptyState
                        icon={LockKeyhole}
                        title="Restricted history"
                        description="Your role does not have access to this section."
                      />
                    </Card>
                  ),
              })),
            ]}
          />
          {edit && (
            <PatientForm
              patient={p}
              onClose={() => setEdit(false)}
              onSaved={() => {
                setEdit(false);
                setFailure("");
                reload();
              }}
            />
          )}
          <ConfirmDialog
            open={confirm}
            onClose={() => setConfirm(false)}
            title={action + " patient?"}
            description={
              p.uhid +
              (p.archivedAt
                ? " will return to the active directory."
                : " will leave the active directory. Its history will be preserved and edits disabled until restored.")
            }
            confirmLabel={action + " patient"}
            onConfirm={() => void toggle()}
          />
        </>
      )}
    </>
  );
}

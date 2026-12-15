import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { z } from "zod";
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Search,
  Stethoscope,
} from "lucide-react";
import {
  consultationSchema,
  type ConsultationVisit,
} from "../../../shared/consultations";
import { useSession } from "../auth";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Pagination,
  Tabs,
} from "../components/ui";
import { DataTable, PageHeader } from "../components/patterns";
import { Pending, useResource } from "../components/resource";
import { age, date } from "../patients/common";
import { dateText, query, time, visitsPage } from "../opd/common";
import { Editor } from "./Editor";
import { Summary } from "./Summary";
const views = [
  ["queue", "Waiting"],
  ["drafts", "Drafts"],
  ["completed", "Completed"],
] as const;
export default function Consultations() {
  const [params] = useSearchParams();
  const appointment = params.get("visit");
  const doctor = useSession().user.role === "DOCTOR";
  const [view, setView] = useState("queue");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { data, ...state } = useResource(
    appointment
      ? null
      : "/consultations?" + query({ view, page, q: search.trim() }),
    visitsPage,
    search ? 220 : 0,
  );
  if (appointment) return <Workspace key={appointment} id={appointment} />;
  const completed = view === "completed";
  const draft = view === "drafts";
  const action = completed
    ? "View summary"
    : draft
      ? "Resume draft"
      : "Start consultation";
  const content = (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="relative w-full sm:max-w-sm">
          <Search size={17} className="absolute top-3 left-3 text-muted" />
          <Input
            aria-label="Search consultations"
            type="search"
            className="pl-10"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Patient name or UHID"
            autoComplete="off"
            maxLength={120}
          />
        </div>
        {data && (
          <p className="text-sm text-muted" aria-live="polite">
            {data.total} {data.total === 1 ? "visit" : "visits"}
          </p>
        )}
      </div>
      {!data ? (
        <Pending {...state} />
      ) : (
        <>
          <DataTable
            label="Consultation visits"
            rows={data.rows}
            getKey={(r) => r.id}
            empty={
              <EmptyState
                icon={ClipboardList}
                title={
                  search
                    ? "No matching visits"
                    : completed
                      ? "No completed consultations"
                      : draft
                        ? "No saved drafts"
                        : "No patients waiting"
                }
                description={
                  search
                    ? "Check the patient name or UHID."
                    : completed
                      ? "Completed visit summaries will appear here."
                      : draft
                        ? "Partially saved notes will appear here."
                        : "Patients appear here when Reception or Admin checks them in."
                }
              >
                {search && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setPage(1);
                    }}
                  >
                    Clear search
                  </Button>
                )}
              </EmptyState>
            }
            columns={[
              {
                key: "name",
                title: "Patient",
                cell: (r) => (
                  <Link
                    className="grid gap-1 wrap-anywhere hover:text-sea"
                    to={"?visit=" + r.id}
                  >
                    <span className="font-semibold">{r.patient.fullName}</span>
                    <span className="font-mono text-xs text-muted">
                      {r.patient.uhid}
                    </span>
                    <span className="text-xs text-muted sm:hidden">
                      {date(r.startsAt, true)} IST
                    </span>
                    <span className="text-xs text-muted md:hidden">
                      {r.doctor.name}
                    </span>
                  </Link>
                ),
              },
              {
                key: "time",
                title: "Appointment (IST)",
                className: "hidden sm:table-cell",
                cell: (r) => (
                  <>
                    <p className="font-semibold">{time(r.startsAt)}</p>
                    <p className="mt-1 text-xs text-muted">
                      {dateText(r.startsAt)}
                    </p>
                  </>
                ),
              },
              {
                key: "doctor",
                title: "Doctor / Department",
                className: "hidden md:table-cell wrap-anywhere",
                cell: (r) => (
                  <>
                    {r.doctor.name}
                    <p className="mt-1 text-xs text-muted">{r.department}</p>
                  </>
                ),
              },
              {
                key: "status",
                title: "Status",
                className: "hidden xl:table-cell",
                cell: () => (
                  <Badge tone={completed ? "teal" : draft ? "blue" : "amber"}>
                    {completed ? "Completed" : draft ? "Draft" : "Checked in"}
                  </Badge>
                ),
              },
              {
                key: "action",
                title: "Action",
                hiddenTitle: true,
                cell: (r) => (
                  <div className="flex justify-end">
                    <Button
                      asChild
                      size="sm"
                      variant={completed ? "outline" : "primary"}
                    >
                      <Link to={"?visit=" + r.id}>
                        <span className="max-sm:sr-only">{action}</span>
                        <span aria-hidden className="sm:hidden">
                          {completed ? "View" : draft ? "Resume" : "Start"}
                        </span>
                        <ChevronRight size={14} />
                      </Link>
                    </Button>
                  </div>
                ),
              },
            ]}
          />
          {data.total > data.size && <Pagination {...data} onPage={setPage} />}
        </>
      )}
    </Card>
  );
  return (
    <>
      <PageHeader
        title={doctor ? "My consultations" : "Consultations"}
        description={
          doctor
            ? "Your assigned visits and saved consultation notes."
            : "Review checked-in patients and consultation records across departments."
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/appointments">
              <CalendarDays size={17} />
              Appointments
            </Link>
          </Button>
        }
      />
      <Tabs
        label="Consultation status"
        value={view}
        onChange={(v) => {
          setView(v);
          setPage(1);
        }}
        items={views.map(([value, label]) => ({ value, label, content }))}
      />
    </>
  );
}
function Workspace({ id }: { id: string }) {
  const valid = z.uuid().safeParse(id).success;
  const { data, ...state } = useResource(
    valid ? "/consultations/" + id : null,
    consultationSchema,
  );
  const [saved, setSaved] = useState<ConsultationVisit["consultation"]>();
  const record = saved ?? data?.consultation;
  const done = data?.status === "COMPLETED" || !!record?.completedAt;
  return (
    <>
      <Link
        to="/consultations"
        className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-sea hover:underline"
      >
        <ArrowLeft size={16} />
        Back to consultations
      </Link>
      {!valid ? (
        <EmptyState
          icon={Stethoscope}
          title="Invalid appointment link"
          description="Choose a visit from Consultations."
        />
      ) : !data ? (
        <Pending {...state} />
      ) : done && record ? (
        <Summary visit={data} note={record} />
      ) : (
        <>
          <PageHeader
            title="Consultation"
            description="Fictional demo data only. Enter your own observations and instructions."
            actions={
              <Badge tone={record ? "blue" : "amber"}>
                {record ? "Draft saved" : "Checked in"}
              </Badge>
            }
          />
          <Card className="mb-5 grid items-start gap-4 border-l-4 border-l-sea p-5 text-sm wrap-anywhere md:grid-cols-3">
            <div>
              <h2 className="mb-1 text-lg font-semibold">
                {data.patient.fullName}
              </h2>
              <p className="text-muted">
                <span className="font-mono text-sea">{data.patient.uhid}</span>{" "}
                · {age(data.patient.dateOfBirth)} · {data.patient.gender}
              </p>
            </div>
            <div>
              <p className="mb-1 font-semibold">{data.doctor.name}</p>
              <p className="text-muted">
                {data.department} · {date(data.startsAt, true)} IST
              </p>
            </div>
            <div>
              <p className="mb-1 text-xs text-muted">Reason for visit</p>
              {data.reason || "Not provided"}
            </div>
          </Card>
          <Editor visit={data} note={record ?? null} onSave={setSaved} />
        </>
      )}
    </>
  );
}

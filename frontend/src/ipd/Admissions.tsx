import { useState } from "react";
import { useSearchParams } from "react-router";
import { z } from "zod";
import {
  BedDouble,
  Building2,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  UserRoundPlus,
  UsersRound,
} from "lucide-react";
import {
  boardSchema,
  admissionPage,
  statusLabel,
  statuses,
  type Ward,
  type Bed,
  type BedStatus,
} from "../../../shared/ipd";
import { useSession } from "../auth";
import { Pending, useResource } from "../components/resource";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Pagination,
  Select,
  Tabs,
  cn,
} from "../components/ui";
import { PageHeader, DataTable } from "../components/patterns";
import { date } from "../patients/common";
import { query } from "../opd/common";
import { Admit, Detail, Assign } from "./Inpatient";
import { Manage } from "./Manage";

export type Modal =
  | { kind: "admit"; patient?: string }
  | { kind: "detail"; id: string }
  | { kind: "assign"; ward: Ward; bed: Bed }
  | { kind: "ward"; ward?: Ward }
  | { kind: "toggle"; ward: Ward }
  | { kind: "bed"; ward?: Ward }
  | { kind: "status"; bed: Bed; ward: Ward };
type Panel = { wards: Ward[]; open: (modal: Modal) => void; admin: boolean };
const colors = {
  AVAILABLE: ["teal", "bg-teal-50 text-teal-800"],
  OCCUPIED: ["blue", "bg-blue-50 text-blue-800"],
  CLEANING: ["amber", "bg-amber-50 text-amber-900"],
  MAINTENANCE: ["gray", "bg-slate-100 text-slate-700"],
} as const;
function BedBoard({ wards, open, admin }: Panel) {
  const [status, filter] = useState<BedStatus>();
  const [ward, setWard] = useState("");
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const active = wards.filter((w) => w.active);
  const beds = active.flatMap((w) => w.beds.map((b) => ({ w, b })));
  const visible = beds.filter(
    ({ w, b }) =>
      (!ward || w.id === ward) &&
      (!type || b.type === type) &&
      [
        b.number,
        b.room,
        b.admissions[0]?.patient.fullName,
        b.admissions[0]?.patient.uhid,
      ].some((s) => s?.toLowerCase().includes(search.toLowerCase().trim())),
  );
  const matches = visible.filter(({ b }) => !status || b.status === status);
  function reset() {
    setSearch("");
    setWard("");
    setType("");
    filter(undefined);
  }
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statuses.map((s) => (
          <button
            key={s}
            type="button"
            className={cn(
              "flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-card transition-colors hover:border-sea",
              status === s ? "border-sea ring-1 ring-sea" : "border-line",
            )}
            aria-pressed={s === status}
            onClick={() => filter(status === s ? undefined : s)}
          >
            <span
              className={cn(
                "grid size-10 place-items-center rounded-xl",
                colors[s][1],
              )}
            >
              <BedDouble size={21} />
            </span>
            <span>
              <span className="block text-xl font-bold">
                {visible.filter(({ b }) => b.status === s).length}
              </span>
              <span className="text-[13px] text-muted">{statusLabel[s]}</span>
            </span>
          </button>
        ))}
      </div>
      <Card className="mb-5 grid items-center gap-3 p-4 sm:flex sm:flex-wrap">
        <div className="relative min-w-0 flex-[1_1_220px]">
          <Search className="absolute top-3 left-3 text-muted" size={16} />
          <Input
            aria-label="Search beds"
            className="pl-9"
            placeholder="Bed, room, patient or UHID"
            type="search"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          aria-label="Filter by ward"
          className="sm:max-w-48"
          value={ward}
          onChange={(e) => setWard(e.target.value)}
        >
          <option value="">All active wards</option>
          {active.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by bed type"
          className="sm:max-w-44"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All bed types</option>
          {[...new Set(beds.map(({ b }) => b.type))].sort().map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
        <Button variant="ghost" onClick={reset}>
          Reset
        </Button>
        {admin && active.length > 0 && (
          <Button
            variant="outline"
            onClick={() =>
              open({ kind: "bed", ward: active.find((w) => w.id === ward) })
            }
          >
            <Plus size={16} />
            Add bed
          </Button>
        )}
      </Card>
      {!matches.length && (
        <Card>
          <EmptyState
            icon={BedDouble}
            title={beds.length ? "No matching beds" : "No beds in active wards"}
            description={
              beds.length
                ? "Change the filters to see other beds."
                : "An administrator can add wards and beds from Wards."
            }
          >
            {beds.length > 0 && (
              <Button variant="outline" onClick={reset}>
                Clear filters
              </Button>
            )}
          </EmptyState>
        </Card>
      )}
      {active.map((w) => {
        const rows = matches.filter((m) => m.w.id === w.id);
        if (!rows.length) return null;
        return (
          <section key={w.id} className="mb-7">
            <h2 className="mb-3 flex items-center gap-2 font-semibold wrap-anywhere">
              <Building2 size={18} className="shrink-0 text-sea" />
              {w.name}
              <Badge>{rows.length}</Badge>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {rows.map(({ b }) => {
                const occupant = b.admissions[0];
                return (
                  <Card
                    key={b.id}
                    className="flex flex-col gap-3 p-4 wrap-anywhere"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-lg font-semibold">{b.number}</h3>
                      <Badge tone={colors[b.status][0]}>
                        <span className="size-1.5 rounded-full bg-current" />
                        {statusLabel[b.status]}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted">
                      {b.type}
                      {b.room && " · Room " + b.room}
                    </p>
                    {occupant && (
                      <p className="text-sm font-medium">
                        {occupant.patient.fullName}{" "}
                        <span className="font-mono text-xs text-muted">
                          {occupant.patient.uhid}
                        </span>
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-3">
                      {occupant ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            open({ kind: "detail", id: occupant.id })
                          }
                        >
                          Admission details
                          <ChevronRight size={14} />
                        </Button>
                      ) : (
                        <>
                          {b.status === "AVAILABLE" && (
                            <Button
                              size="sm"
                              onClick={() =>
                                open({ kind: "assign", ward: w, bed: b })
                              }
                            >
                              Allocate bed
                            </Button>
                          )}
                          {b.status !== "OCCUPIED" &&
                          (admin || b.status !== "MAINTENANCE") ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                open({ kind: "status", ward: w, bed: b })
                              }
                            >
                              Change status
                            </Button>
                          ) : (
                            <span className="text-xs text-muted">
                              Contact Admin for maintenance.
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
function Inpatients({ wards, open }: Panel) {
  const defaults = { page: 1, q: "", assignment: "all", wardId: "" };
  const [filters, set] = useState(defaults);
  function filter(v: Partial<typeof defaults>) {
    set((f) => ({ ...f, page: 1, ...v }));
  }
  const { data, ...state } = useResource(
    "/admissions?" + query(filters),
    admissionPage,
    filters.q ? 220 : 0,
  );
  return (
    <Card>
      <div className="grid gap-3 p-4 sm:flex sm:flex-wrap">
        <Input
          type="search"
          aria-label="Search inpatients"
          autoComplete="off"
          maxLength={120}
          placeholder="Patient name or UHID"
          className="sm:flex-1"
          value={filters.q}
          onChange={(e) => filter({ q: e.target.value })}
        />
        <Select
          aria-label="Bed assignment"
          value={filters.assignment}
          onChange={(e) => filter({ assignment: e.target.value, wardId: "" })}
        >
          <option value="all">All inpatients</option>
          <option value="waiting">Awaiting bed</option>
          <option value="assigned">Bed allocated</option>
        </Select>
        <Select
          aria-label="Inpatient ward"
          className="sm:max-w-48"
          value={filters.wardId}
          onChange={(e) =>
            filter({ wardId: e.target.value, assignment: "all" })
          }
        >
          <option value="">All wards</option>
          {wards
            .filter((w) => w.active)
            .map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
        </Select>
        <Button variant="ghost" onClick={() => set(defaults)}>
          Reset
        </Button>
      </div>
      {!data ? (
        <Pending {...state} />
      ) : (
        <>
          <DataTable
            label="Current inpatients"
            rows={data.rows}
            getKey={(r) => r.id}
            empty={
              <EmptyState
                icon={UsersRound}
                title="No inpatients found"
                description="New admissions appear here, including patients awaiting a bed."
              />
            }
            columns={[
              {
                key: "patient",
                title: "Patient",
                cell: (r) => (
                  <button
                    className="grid gap-1 text-left font-semibold wrap-anywhere hover:text-sea"
                    onClick={() => open({ kind: "detail", id: r.id })}
                  >
                    {r.patient.fullName}
                    <span className="font-mono text-xs font-normal text-muted">
                      {r.patient.uhid}
                    </span>
                    <span className="text-xs font-normal text-muted sm:hidden">
                      {r.bed
                        ? r.bed.ward.name + " · " + r.bed.number
                        : "Awaiting bed"}
                    </span>
                  </button>
                ),
              },
              {
                key: "admitted",
                title: "Admitted (IST)",
                className: "hidden xl:table-cell",
                cell: (r) => date(r.admittedAt, true),
              },
              {
                key: "doctor",
                title: "Attending doctor",
                className: "hidden md:table-cell wrap-anywhere",
                cell: (r) => (
                  <>
                    {r.doctor.name}
                    <div className="text-muted">{r.department}</div>
                  </>
                ),
              },
              {
                key: "bed",
                title: "Ward / Bed",
                className: "hidden sm:table-cell wrap-anywhere",
                cell: (r) =>
                  r.bed ? (
                    r.bed.ward.name + " · " + r.bed.number
                  ) : (
                    <Badge tone="amber">Awaiting bed</Badge>
                  ),
              },
              {
                key: "detail",
                title: "Action",
                hiddenTitle: true,
                cell: (r) => (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => open({ kind: "detail", id: r.id })}
                  >
                    {r.bed ? "Details" : "Allocate bed"}
                  </Button>
                ),
              },
            ]}
          />
          {data.total > data.size && (
            <Pagination {...data} onPage={(page) => filter({ page })} />
          )}
        </>
      )}
    </Card>
  );
}
function Wards({ wards, open, admin }: Panel) {
  return (
    <>
      {admin && (
        <div className="mb-4 flex justify-end">
          <Button onClick={() => open({ kind: "ward" })}>
            <Plus size={16} />
            Add ward
          </Button>
        </div>
      )}
      {!wards.length && (
        <EmptyState
          icon={Building2}
          title="No wards"
          description="An administrator can create a ward to get started."
        />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {wards.map((w) => (
          <Card key={w.id} className="grid gap-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold wrap-anywhere">{w.name}</h2>
              <Badge tone={w.active ? "teal" : "gray"}>
                {w.active ? "Active" : "Inactive"}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              {statuses.map((s) => (
                <Badge key={s} tone={colors[s][0]}>
                  {w.beds.filter((b) => b.status === s).length} {statusLabel[s]}
                </Badge>
              ))}
            </div>
            {admin && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                {w.active && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => open({ kind: "bed", ward: w })}
                  >
                    Add bed
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => open({ kind: "ward", ward: w })}
                >
                  Edit ward
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => open({ kind: "toggle", ward: w })}
                >
                  {w.active ? "Deactivate" : "Reactivate"}
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
export default function Admissions() {
  const admin = useSession().permissions.includes("admissions.manage");
  const [params, setParams] = useSearchParams();
  const patient = z.uuid().safeParse(params.get("admit")).data;
  const [modal, open] = useState<Modal | undefined>(
    admin && patient ? { kind: "admit", patient } : undefined,
  );
  const [tab, setTab] = useState("board");
  const { data, ...state } = useResource("/admissions/wards", boardSchema);
  const wards = data ?? [];
  const props = { wards, open, admin };
  function close() {
    open(undefined);
    if (patient) setParams({}, { replace: true });
  }
  function done() {
    close();
    state.reload();
  }
  function show(id: string) {
    close();
    state.reload();
    setTab("inpatients");
    open({ kind: "detail", id });
  }
  return (
    <>
      <PageHeader
        title="Admissions & Beds"
        description="Current inpatients and bed availability in this hospital."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={state.reload}>
              <RefreshCw size={15} />
              Refresh
            </Button>
            {admin && (
              <Button onClick={() => open({ kind: "admit" })}>
                <UserRoundPlus size={16} />
                Admit patient
              </Button>
            )}
          </div>
        }
      />
      {!data ? (
        <Pending {...state} />
      ) : (
        <Tabs
          label="Inpatient workspace"
          value={tab}
          onChange={setTab}
          items={[
            {
              value: "board",
              label: "Bed board",
              content: <BedBoard {...props} />,
            },
            {
              value: "inpatients",
              label: "Inpatients",
              content: <Inpatients {...props} />,
            },
            { value: "wards", label: "Wards", content: <Wards {...props} /> },
          ]}
        />
      )}
      {modal &&
        (modal.kind === "admit" ? (
          <Admit patientId={modal.patient} close={close} saved={show} />
        ) : modal.kind === "detail" ? (
          <Detail
            key={modal.id}
            id={modal.id}
            wards={wards}
            close={close}
            changed={state.reload}
            admin={admin}
          />
        ) : modal.kind === "assign" ? (
          <Assign
            bed={modal.bed}
            ward={modal.ward}
            close={close}
            changed={state.reload}
            done={done}
          />
        ) : (
          <Manage
            modal={modal}
            wards={wards}
            admin={admin}
            close={close}
            done={done}
            changed={state.reload}
          />
        ))}
    </>
  );
}

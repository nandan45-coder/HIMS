import { useState } from "react";
import { CalendarDays, ChevronRight, RotateCcw, Search } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  cn,
  DateInput,
  EmptyState,
  Field,
  FormLayout,
  Input,
  Select,
  Tabs,
  TimeInput,
} from "../components/ui";
import { DataTable, FilterBar, PageHeader } from "../components/patterns";
import { ConfirmDialog, Drawer, useToast } from "../components/overlays";
import { Pagination } from "../components/ui";
import {
  formatTime,
  localDate,
  statusTones,
  visits,
  type Visit,
} from "./fixtures";

const colors = [
  "bg-[#d8efec] text-teal-800",
  "bg-violet-100 text-violet-800",
  "bg-orange-100 text-orange-900",
  "bg-blue-100 text-blue-800",
  "bg-pink-100 text-pink-800",
];
function Patient({ visit }: { visit: Visit }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className={cn(
          "hidden size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold sm:grid",
          colors[visits.indexOf(visit) % colors.length],
        )}
      >
        {visit.name
          .split(" ")
          .map((n) => n[0])
          .join("")}
      </span>
      <div>
        <div className="font-semibold">{visit.name}</div>
        <span className="text-xs text-muted @min-[570px]:hidden">
          {formatTime(visit.time)}
        </span>
      </div>
    </div>
  );
}
function Status({ visit }: { visit: Visit }) {
  return (
    <Badge
      tone={statusTones[visit.status]}
      className="gap-1.5 px-2 text-[11px] @min-[600px]:text-xs"
    >
      <span className="size-1.5 rounded-full bg-current" />
      {visit.status}
    </Badge>
  );
}

function ScheduleTable({
  rows,
  page,
  setPage,
  reset,
}: {
  rows: Visit[];
  page: number;
  setPage: (n: number) => void;
  reset: () => void;
}) {
  const [detail, setDetail] = useState<{
    visit: Visit;
    trigger: HTMLElement;
  }>();
  const size = 5;
  return (
    <div className="@container">
      <DataTable
        label="Fictional appointment schedule"
        rows={rows.slice((page - 1) * size, page * size)}
        getKey={(row) => row.time}
        empty={
          <EmptyState
            icon={CalendarDays}
            title="No appointments found"
            description="The preview has sample appointments for today only."
          >
            <Button variant="outline" onClick={reset}>
              Clear filters
            </Button>
          </EmptyState>
        }
        columns={[
          {
            key: "name",
            title: "Patient",
            cell: (visit) => <Patient visit={visit} />,
            className: "pl-3! @min-[400px]:pl-5!",
          },
          {
            key: "time",
            title: "Time",
            cell: (visit) => formatTime(visit.time),
            className:
              "hidden @min-[570px]:table-cell whitespace-nowrap text-muted",
          },
          {
            key: "doctor",
            title: "Doctor",
            cell: (visit) => visit.doctor,
            className: "hidden @min-[440px]:table-cell",
          },
          {
            key: "department",
            title: "Department",
            cell: (visit) => visit.department,
            className: "hidden @min-[840px]:table-cell text-muted",
          },
          {
            key: "status",
            title: "Status",
            cell: (visit) => <Status visit={visit} />,
            className: "px-1",
          },
          {
            key: "detail",
            title: "Details",
            hiddenTitle: true,
            className: "w-10 px-0! @min-[400px]:pr-3!",
            cell: (visit) => (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"View " + visit.name}
                onClick={(e) => setDetail({ visit, trigger: e.currentTarget })}
              >
                <ChevronRight size={17} />
              </Button>
            ),
          },
        ]}
      />
      {rows.length > size && (
        <Pagination
          page={page}
          size={size}
          total={rows.length}
          onPage={setPage}
        />
      )}
      <Drawer
        open={!!detail}
        title="Appointment details"
        onClose={() => setDetail(undefined)}
        returnFocus={detail?.trigger}
      >
        {detail && (
          <div className="mt-8">
            <div className="flex items-center justify-between gap-3">
              <Patient visit={detail.visit} />
              <Status visit={detail.visit} />
            </div>
            <dl className="my-6 divide-y divide-line text-sm">
              {[
                ["Time", formatTime(detail.visit.time)],
                ["Doctor", detail.visit.doctor],
                ["Department", detail.visit.department],
              ].map(([key, value]) => (
                <div key={key} className="flex justify-between gap-2 py-4">
                  <dt className="text-muted">{key}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <Badge tone="teal">Fictional demo data</Badge>
          </div>
        )}
      </Drawer>
    </div>
  );
}
export function Schedule({ full = false }: { full?: boolean }) {
  const today = localDate(new Date());
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const [tab, setTab] = useState("all");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState(false);
  const toast = useToast();
  const dirty = !!(query || status || date !== today || time || tab !== "all");
  function reset() {
    setQuery("");
    setStatus("");
    setDate(today);
    setTime("");
    setPage(1);
    setTab("all");
    toast("Schedule filters cleared");
  }
  const rows = visits.filter(
    (v) =>
      date === today &&
      (!status || v.status === status) &&
      v.time >= time &&
      [v.name, v.doctor, v.department].some((text) =>
        text.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const select = (
    <Select
      aria-label="Filter by status"
      className={cn("text-[13px]", !full && "min-h-9 px-2 pr-7 text-[13px]!")}
      value={status}
      onChange={(e) => {
        setStatus(e.target.value);
        setPage(1);
      }}
    >
      <option value="">All statuses</option>
      {Object.keys(statusTones).map((s) => (
        <option key={s}>{s}</option>
      ))}
    </Select>
  );
  const table = (filtered: Visit[]) => (
    <ScheduleTable
      rows={filtered}
      page={page}
      setPage={setPage}
      reset={reset}
    />
  );
  if (!full)
    return (
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 sm:p-5">
          <h2 className="text-base font-semibold tracking-tight sm:text-[17px]">
            Today’s appointments
          </h2>
          {select}
        </div>
        {table(rows)}
      </Card>
    );
  return (
    <>
      <PageHeader
        title="Appointments"
        description="Fictional schedule preview. Booking and editing are unavailable."
        actions={<Badge tone="teal">Demo data</Badge>}
      />
      <Card className="mb-5 p-4 sm:p-5">
        <FormLayout onSubmit={(e) => e.preventDefault()}>
          <FilterBar className="grid grid-cols-2 [&>label:first-child]:col-span-2 sm:flex sm:[&>label:first-child]:flex-1 sm:[&>label:first-child]:basis-52">
            <Field label="Search schedule">
              <span className="relative min-w-0">
                <Search
                  className="absolute top-3 left-3 text-muted"
                  size={16}
                />
                <Input
                  className="pl-9"
                  type="search"
                  placeholder="Patient or doctor"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </span>
            </Field>
            <Field label="Date">
              <DateInput
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setPage(1);
                }}
              />
            </Field>
            <Field label="From time">
              <TimeInput
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  setPage(1);
                }}
              />
            </Field>
            <Field label="Status">{select}</Field>
            <Button
              variant="ghost"
              className="justify-self-start"
              disabled={!dirty}
              onClick={() => setConfirm(true)}
            >
              <RotateCcw size={15} />
              Reset
            </Button>
          </FilterBar>
        </FormLayout>
      </Card>
      <Tabs
        label="Schedule view"
        value={tab}
        onChange={(value) => {
          setTab(value);
          setPage(1);
        }}
        items={[
          {
            label: "All visits",
            value: "all",
            content: <Card className="overflow-hidden">{table(rows)}</Card>,
          },
          {
            label: "Active visits",
            value: "active",
            content: (
              <Card className="overflow-hidden">
                {table(
                  rows.filter(
                    (v) => !["Completed", "Cancelled"].includes(v.status),
                  ),
                )}
              </Card>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Reset schedule filters?"
        description="This clears your search and shows all visits for today."
        confirmLabel="Reset filters"
        onConfirm={reset}
      />
    </>
  );
}

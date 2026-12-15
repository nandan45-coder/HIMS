import { useState } from "react";
import { useSearchParams } from "react-router";
import { z } from "zod";
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import {
  day,
  statuses,
  statusLabel,
  localStamp,
  type Visit,
} from "../../../shared/opd";
import { todayInHospital } from "../../../shared/patients";
import { useSession } from "../auth";
import {
  Button,
  Card,
  DateInput,
  EmptyState,
  Input,
  Pagination,
  Select,
  Tabs,
} from "../components/ui";
import { DataTable, PageHeader } from "../components/patterns";
import { useToast } from "../components/overlays";
import { Pending, useResource } from "../components/resource";
import {
  dateText,
  time,
  optionsSchema,
  visitsPage,
  VisitStatus,
  query,
} from "./common";
import { Booking } from "./Booking";
import { VisitDetail } from "./VisitDetail";

function offset(day: string, n: number) {
  const value = new Date(day);
  value.setUTCDate(value.getUTCDate() + n);
  return value.toISOString().slice(0, 10);
}
const defaults = { q: "", doctorId: "", department: "", status: "", page: 1 };
export default function Appointments() {
  const [params, setParams] = useSearchParams();
  const manage = useSession().permissions.includes("appointments.manage");
  const doctorId = z.uuid().safeParse(params.get("doctor")).data ?? "";
  const patientId = z.uuid().safeParse(params.get("book")).data;
  const [filters, setFilters] = useState({ ...defaults, doctorId });
  const [date, setDate] = useState(
    () => day.safeParse(params.get("date")).data ?? todayInHospital(),
  );
  const [view, setView] = useState("day");
  const [booking, setBooking] = useState(!!patientId);
  const [detail, setDetail] = useState("");
  const toast = useToast();
  const options = useResource(
    manage ? "/doctors/options" : null,
    optionsSchema,
  );
  const doctors = options.data?.rows ?? [];
  const daily = view === "day";
  const { data, ...state } = useResource(
    "/appointments?" + query({ ...filters, date: daily ? date : "" }),
    visitsPage,
    filters.q ? 220 : 0,
  );
  function filter(values: Partial<typeof defaults>) {
    setFilters((prev) => ({ ...prev, page: 1, ...values }));
  }
  function chooseDate(value: string) {
    if (value && value >= "1900-01-01" && value <= "9999-12-30") {
      setDate(value);
      setParams(
        {
          date: value,
          ...(filters.doctorId ? { doctor: filters.doctorId } : {}),
        },
        { replace: true },
      );
      filter({});
    }
  }
  function clear() {
    filter(defaults);
    setParams({}, { replace: true });
    toast("Schedule filters cleared");
  }
  function close() {
    setBooking(false);
    if (patientId) setParams({}, { replace: true });
  }
  function saved(visit: Visit) {
    setBooking(false);
    filter(defaults);
    setView("day");
    const bookedDay = localStamp(new Date(visit.startsAt)).slice(0, 10);
    setDate(bookedDay);
    setParams({ date: bookedDay }, { replace: true });
    state.reload();
    setDetail(visit.id);
    toast("Appointment booked");
  }
  const content = (
    <Card>
      {daily && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <CalendarDays size={19} className="text-sea" />
            <h2 className="font-semibold">{dateText(date)}</h2>
            {data && (
              <span className="text-sm text-muted">
                · {data.total} {data.total === 1 ? "visit" : "visits"}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Previous day"
              disabled={date === "1900-01-01"}
              onClick={() => chooseDate(offset(date, -1))}
            >
              <ChevronLeft size={17} />
            </Button>
            <DateInput
              aria-label="Date"
              min="1900-01-01"
              max="9999-12-30"
              className="w-36"
              value={date}
              onChange={(e) => chooseDate(e.target.value)}
            />
            <Button
              size="icon"
              variant="ghost"
              aria-label="Next day"
              disabled={date === "9999-12-30"}
              onClick={() => chooseDate(offset(date, 1))}
            >
              <ChevronRight size={17} />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-sea"
              onClick={() => chooseDate(todayInHospital())}
            >
              Today
            </Button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 items-center gap-2 p-4 max-sm:[&>span:not(:last-of-type)]:col-span-2 sm:flex sm:flex-wrap sm:p-5">
        <div className="relative col-span-2 min-w-0 flex-[1_1_180px]">
          <Search size={16} className="absolute top-3 left-3 text-muted" />
          <Input
            aria-label="Search schedule"
            maxLength={120}
            type="search"
            autoComplete="off"
            placeholder="Patient or UHID"
            value={filters.q}
            className="pl-9"
            onChange={(e) => filter({ q: e.target.value })}
          />
        </div>
        {manage && (
          <>
            <Select
              aria-label="Filter by department"
              className="sm:max-w-44"
              value={filters.department}
              onChange={(e) =>
                filter({ department: e.target.value, doctorId: "" })
              }
            >
              <option value="">All departments</option>
              {options.data?.departments.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </Select>
            <Select
              aria-label="Filter by doctor"
              className="sm:max-w-60"
              value={filters.doctorId}
              onChange={(e) => filter({ doctorId: e.target.value })}
            >
              <option value="">All doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {!d.active ? " (inactive)" : ""}
                </option>
              ))}
            </Select>
          </>
        )}
        <Select
          aria-label="Filter by status"
          value={filters.status}
          onChange={(e) => filter({ status: e.target.value })}
        >
          <option value="">All statuses</option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {statusLabel[s]}
            </option>
          ))}
        </Select>
        <Button variant="ghost" onClick={clear}>
          Reset
        </Button>
      </div>
      {!data ? (
        <Pending {...state} />
      ) : (
        <>
          <DataTable
            label="Outpatient schedule"
            rows={data.rows}
            getKey={(v) => v.id}
            empty={
              <EmptyState
                icon={CalendarDays}
                title="No appointments found"
                description={
                  daily
                    ? "Try a different day or check all dates."
                    : "Try another patient or clear the filters."
                }
              >
                {daily ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setView("all");
                      filter({});
                    }}
                  >
                    See all dates
                  </Button>
                ) : (
                  <Button variant="outline" onClick={clear}>
                    Clear filters
                  </Button>
                )}
              </EmptyState>
            }
            columns={[
              {
                key: "time",
                title: "Time (IST)",
                className: "hidden sm:table-cell",
                cell: (v) => (
                  <div className="whitespace-nowrap">
                    <div className="font-semibold tabular-nums text-sea">
                      {time(v.startsAt)}–{time(v.endsAt)}
                    </div>
                    {!daily && (
                      <p className="mt-1 text-xs text-muted">
                        {dateText(v.startsAt)}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: "patient",
                title: "Patient",
                cell: (v) => (
                  <button
                    className="grid max-w-full gap-1 rounded text-left wrap-anywhere hover:text-sea"
                    onClick={() => setDetail(v.id)}
                  >
                    <span className="text-xs font-semibold text-sea sm:hidden">
                      {!daily && dateText(v.startsAt) + " · "}
                      {time(v.startsAt)}
                    </span>
                    <span className="font-semibold">{v.patient.fullName}</span>
                    <span className="font-mono text-xs text-muted">
                      {v.patient.uhid}
                    </span>
                    <span className="text-xs text-muted md:hidden">
                      {v.doctor.name}
                    </span>
                  </button>
                ),
              },
              {
                key: "doctor",
                title: "Doctor",
                className: "hidden md:table-cell wrap-anywhere",
                cell: (v) => (
                  <>
                    <p className="font-medium">{v.doctor.name}</p>
                    <p className="mt-1 text-xs text-muted">{v.department}</p>
                  </>
                ),
              },
              {
                key: "status",
                title: "Status",
                cell: (v) => <VisitStatus value={v.status} />,
              },
              {
                key: "open",
                title: "Details",
                hiddenTitle: true,
                className: "hidden w-14 sm:table-cell",
                cell: (v) => (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={
                      "View " + v.patient.fullName + " at " + time(v.startsAt)
                    }
                    onClick={() => setDetail(v.id)}
                  >
                    <ChevronRight size={17} />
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
  return (
    <>
      <PageHeader
        title={manage ? "Appointments" : "My appointments"}
        description={
          manage
            ? "Manage outpatient visits and bookings. All times are in IST."
            : "Only visits assigned to you are shown. All times are in IST."
        }
        actions={
          manage && (
            <Button disabled={!options.data} onClick={() => setBooking(true)}>
              <CalendarPlus size={17} />
              Book appointment
            </Button>
          )
        }
      />
      {options.error && <Pending {...options} />}
      <Tabs
        label="Schedule view"
        value={view}
        onChange={(v) => {
          setView(v);
          filter({});
        }}
        items={[
          { value: "day", label: "Day schedule", content },
          { value: "all", label: "All dates", content },
        ]}
      />
      {manage && booking && options.data && (
        <Booking
          options={options.data}
          patientId={patientId}
          doctorId={filters.doctorId}
          initialDate={daily ? date : todayInHospital()}
          close={close}
          saved={saved}
        />
      )}
      {detail && (
        <VisitDetail
          id={detail}
          manage={manage}
          close={() => setDetail("")}
          changed={state.reload}
        />
      )}
    </>
  );
}

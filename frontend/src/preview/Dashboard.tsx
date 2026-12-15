import { useState } from "react";
import { canVisit, useSession, labels } from "../auth";
import { modules } from "../navigation";
import { Link } from "react-router";
import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  CalendarCheck,
  DoorOpen,
  Stethoscope,
  FlaskConical,
} from "lucide-react";
import { Badge, Button, Card, Select } from "../components/ui";
import { visits, wards, totals } from "./fixtures";
import { Schedule } from "./Schedule";
import hospital from "./hospital.svg";

function BedOccupancy() {
  const [ward, setWard] = useState(totals.name);
  const options = [totals, ...wards];
  const { occupied, available, cleaning } =
    options.find((item) => item.name === ward) ?? totals;
  const capacity = occupied + available + cleaning;
  const percent = Math.round((100 * occupied) / capacity);
  const parts = [
    { name: "Occupied", value: occupied, color: "#0c968d" },
    { name: "Available", value: available, color: "#82d8cf" },
    { name: "Cleaning", value: cleaning, color: "#f5b958" },
  ];
  let degrees = 0;
  const segments = parts
    .filter((part) => part.value > 0)
    .map((part) => {
      const start = degrees;
      degrees += (360 * part.value) / capacity;
      return `${part.color} ${start}deg ${degrees - 1}deg, white 0 ${degrees}deg`;
    });
  return (
    <Card className="flex flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold tracking-tight">
          Bed occupancy
        </h2>
        <Select
          className="min-h-9 max-w-[130px] text-[13px]"
          aria-label="Select ward"
          value={ward}
          onChange={(e) => setWard(e.target.value)}
        >
          {options.map((w) => (
            <option key={w.name}>{w.name}</option>
          ))}
        </Select>
      </div>
      <div className="my-6 grid flex-1 place-items-center">
        <div
          className="relative grid size-44 place-items-center rounded-full"
          role="img"
          aria-label={percent + "% occupied"}
          style={{
            background: `conic-gradient(${segments.join(", ")})`,
          }}
        >
          <div className="grid size-[136px] content-center rounded-full bg-white text-center">
            <strong className="text-[32px] leading-tight font-bold tracking-tight">
              {percent}%
            </strong>
            <span className="text-[13px] text-muted">Occupied</span>
          </div>
        </div>
      </div>
      <dl className="space-y-3.5">
        {parts.map((part) => (
          <div
            className="flex items-center justify-between text-sm"
            key={part.name}
          >
            <dt className="flex items-center gap-2.5 text-muted">
              <span
                className="size-2.5 rounded-[3px]"
                style={{ background: part.color }}
              />
              {part.name}
            </dt>
            <dd className="font-semibold">{part.value}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-line pt-3.5 text-sm font-semibold">
          <dt>Total beds</dt>
          <dd>{capacity}</dd>
        </div>
      </dl>
    </Card>
  );
}
export function Dashboard() {
  const session = useSession();
  const { user } = session;
  const workspace = modules.filter(
    (page) => page.path !== "/dashboard" && canVisit(session, page.path),
  );
  const preview = user.role === "ADMIN" || user.role === "RECEPTION";
  const today = new Date();
  const greeting =
    today.getHours() < 12
      ? "morning"
      : today.getHours() < 17
        ? "afternoon"
        : "evening";
  const metrics = [
    {
      label: "Appointments",
      value: visits.length,
      icon: CalendarCheck,
      color: "bg-[#daf5ef] text-[#067b70]",
    },
    {
      label: "Doctors",
      value: new Set(visits.map((v) => v.doctor)).size,
      icon: Stethoscope,
      color: "bg-[#e6efff] text-[#376ace]",
    },
    {
      label: "Inpatients",
      value: totals.occupied,
      icon: BedDouble,
      color: "bg-[#efeaff] text-[#7650c1]",
    },
    {
      label: "Available beds",
      value: totals.available,
      icon: DoorOpen,
      color: "bg-[#fff0d9] text-[#a65a07]",
    },
  ];
  return (
    <div className="space-y-5 xl:space-y-6">
      <section className="relative isolate overflow-hidden rounded-2xl border border-[#c7e9e6] bg-linear-to-r from-[#e2f7f3] to-[#cef0eb] px-5 py-6 sm:px-8 sm:py-7">
        <img
          src={hospital}
          alt=""
          className="absolute right-0 bottom-0 -z-10 hidden h-full w-[46%] object-contain object-right-bottom min-[360px]:block sm:w-[54%]"
        />
        <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#36645f]">
          <CalendarDays size={16} />
          {today.toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </div>
        <h1 className="mt-2 wrap-anywhere sm:max-w-[55%] text-[23px] leading-tight min-[390px]:text-[25px] font-bold tracking-[-0.035em] sm:text-[29px] xl:text-[32px]">
          Good {greeting}, {user.name.replace(/^Dr\.\s+/i, "").split(" ")[0]}
        </h1>
        {canVisit(session, "/appointments") && (
          <Button asChild className="mt-5">
            <Link to="/appointments">
              View schedule
              <ArrowRight size={16} />
            </Link>
          </Button>
        )}
      </section>
      {!preview ? (
        <Card className="p-6">
          <h2 className="text-xl font-semibold">
            {labels[user.role]} workspace
          </h2>
          {workspace.length ? (
            <div className="mt-4 flex flex-wrap gap-3">
              {workspace.map((page) => (
                <Button asChild key={page.path} variant="outline">
                  <Link to={page.path}>
                    <page.icon size={18} />
                    {page.title}
                  </Link>
                </Button>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">
              Lab records are unavailable. You can manage your password in the
              user menu.
            </p>
          )}
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
              Hospital overview
            </h2>
            <Badge tone="teal" className="border border-teal-100 bg-teal-50">
              <FlaskConical size={13} />
              Fictional demo data
            </Badge>
          </div>
          <div className="-mt-1 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {metrics.map(({ label, value, icon: Icon, color }) => (
              <Card
                key={label}
                className="flex flex-col items-start gap-2 p-3.5 min-[540px]:flex-row min-[540px]:items-center sm:gap-3 sm:p-5 lg:gap-2 lg:p-3 lg:max-xl:flex-col lg:max-xl:items-start xl:gap-3 xl:p-4 2xl:p-5"
              >
                <span
                  className={
                    "grid size-10 shrink-0 place-items-center rounded-xl sm:size-12 lg:size-9 xl:size-11 2xl:size-12 " +
                    color
                  }
                >
                  <Icon size={23} strokeWidth={1.9} />
                </span>
                <div>
                  <h3 className="text-xs leading-5 font-medium xl:text-[13px] text-muted">
                    {label}
                  </h3>
                  <p className="mt-0.5 text-[26px] leading-8 font-bold tracking-tight">
                    {value}
                  </p>
                </div>
              </Card>
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(330px,1fr)] xl:gap-6">
            <Schedule />
            <BedOccupancy />
          </div>
        </>
      )}
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router";
import {
  CalendarDays,
  Clock3,
  Phone,
  Search,
  Stethoscope,
  UserRoundPlus,
} from "lucide-react";
import { doctorSchema, type Doctor } from "../../../shared/opd";
import { errorMessage, useAuth, useSession } from "../auth";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Pagination,
  Select,
} from "../components/ui";
import { PageHeader } from "../components/patterns";
import { ConfirmDialog, Drawer, useToast } from "../components/overlays";
import { Pending, useResource } from "../components/resource";
import { doctorsPage, hoursText, optionsSchema, query } from "./common";
import { DoctorForm } from "./DoctorForm";

function State({ doctor }: { doctor: Doctor }) {
  return (
    <Badge tone={doctor.active ? "teal" : "gray"}>
      {doctor.active ? "Active" : "Inactive"}
    </Badge>
  );
}
function DoctorDetail({
  id,
  close,
  edit,
  changed,
  admin,
}: {
  id: string;
  close: () => void;
  edit: (d: Doctor) => void;
  changed: () => void;
  admin: boolean;
}) {
  const { data: d, ...state } = useResource("/doctors/" + id, doctorSchema);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const { send } = useAuth(),
    toast = useToast();
  const action = d?.active ? "Deactivate" : "Reactivate";
  async function toggle() {
    if (!d || busy) return;
    setBusy(true);
    try {
      await send("/doctors/" + id + "/active", { active: !d.active }, "PATCH");
      toast(d.active ? "Doctor deactivated" : "Doctor reactivated");
      changed();
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer open title="Doctor profile" onClose={close}>
      {!d ? (
        <Pending {...state} />
      ) : (
        <div className="mt-6 grid gap-5 text-sm wrap-anywhere">
          <div className="rounded-xl bg-slate-50 p-4">
            <State doctor={d} />
            <h2 className="mt-3 text-xl font-bold">{d.name}</h2>
            <p className="mt-1 text-muted">{d.specialty}</p>
          </div>
          <dl className="grid gap-4">
            {[
              ["Department", d.department],
              ["Phone", d.phone],
              ["Email", d.email],
              ["Availability", hoursText(d.availability)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="mb-1 text-xs text-muted">{label}</dt>
                <dd className="font-medium leading-6">
                  {value || "Not provided"}
                </dd>
              </div>
            ))}
          </dl>
          <Button asChild>
            <Link to={"/appointments?doctor=" + id}>
              <CalendarDays size={16} />
              View schedule
            </Link>
          </Button>
          {admin && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-5">
              <Button disabled={busy} variant="outline" onClick={() => edit(d)}>
                Edit doctor
              </Button>
              <Button
                disabled={busy}
                variant="ghost"
                onClick={() => setConfirm(true)}
              >
                {action}
              </Button>
            </div>
          )}
          {failure && <Alert error>{failure}</Alert>}
          <ConfirmDialog
            open={confirm}
            title={action + " doctor?"}
            description={
              d.name +
              (d.active
                ? " will no longer accept bookings. Existing records will be preserved."
                : " will be available for new bookings during working hours.")
            }
            onClose={() => setConfirm(false)}
            onConfirm={() => void toggle()}
            confirmLabel={action + " doctor"}
          />
        </div>
      )}
    </Drawer>
  );
}
const defaults = { q: "", department: "", status: "active", page: 1 };
export default function Doctors() {
  const admin = useSession().permissions.includes("doctors.manage");
  const [filters, setFilters] = useState(defaults);
  const [view, setView] = useState("");
  const [form, setForm] = useState<Doctor | "new">();
  const options = useResource("/doctors/options", optionsSchema);
  const { data, ...state } = useResource(
    "/doctors?" + query({ ...filters, size: 9 }),
    doctorsPage,
    filters.q ? 220 : 0,
  );
  function filter(values: Partial<typeof defaults>) {
    setFilters((prev) => ({ ...prev, page: 1, ...values }));
  }
  function changed() {
    setView("");
    setForm(undefined);
    state.reload();
    options.reload();
    filter(defaults);
  }
  return (
    <>
      <PageHeader
        title="Doctors"
        description="Browse specialties, working hours and outpatient schedules."
        actions={
          admin && (
            <Button onClick={() => setForm("new")}>
              <UserRoundPlus size={17} />
              Add doctor
            </Button>
          )
        }
      />
      <Card className="mb-5 grid grid-cols-2 items-center gap-3 p-4 max-sm:[&>span:first-of-type]:col-span-2 sm:flex">
        <div className="relative col-span-2 min-w-0 flex-1">
          <Search size={16} className="absolute top-3 left-3 text-muted" />
          <Input
            type="search"
            aria-label="Search doctors"
            placeholder="Doctor, specialty or phone"
            className="pl-9"
            maxLength={120}
            value={filters.q}
            onChange={(e) => filter({ q: e.target.value })}
          />
        </div>
        <Select
          aria-label="Filter by department"
          value={filters.department}
          onChange={(e) => filter({ department: e.target.value })}
          className="sm:max-w-52"
        >
          <option value="">All departments</option>
          {[...new Set(options.data?.rows.map((d) => d.department))].map(
            (v) => (
              <option key={v}>{v}</option>
            ),
          )}
        </Select>
        <Select
          aria-label="Doctor status"
          value={filters.status}
          onChange={(e) => filter({ status: e.target.value })}
        >
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="all">All statuses</option>
        </Select>
        <Button variant="ghost" onClick={() => filter(defaults)}>
          Reset
        </Button>
      </Card>
      {options.error && <Pending {...options} />}
      {!data ? (
        <Pending {...state} />
      ) : !data.rows.length ? (
        <Card>
          <EmptyState
            icon={Stethoscope}
            title="No doctors found"
            description="Try a different name, department or status."
          >
            <Button variant="outline" onClick={() => filter(defaults)}>
              Clear filters
            </Button>
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.rows.map((d) => (
              <Card
                key={d.id}
                className="flex flex-col gap-4 p-5 wrap-anywhere"
              >
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-xl bg-teal-50 text-sea">
                    <Stethoscope size={22} />
                  </span>
                  <State doctor={d} />
                </div>
                <div>
                  <h2 className="text-lg font-bold">{d.name}</h2>
                  <p className="mt-1 text-sm text-muted">
                    {d.specialty} · {d.department}
                  </p>
                </div>
                <div className="grid gap-3 text-[13px]">
                  <div className="flex items-center gap-2">
                    <Phone size={15} className="shrink-0 text-muted" />
                    {d.phone || "No phone listed"}
                  </div>
                  <div className="flex items-start gap-2 leading-5">
                    <Clock3 size={15} className="mt-0.5 shrink-0 text-muted" />
                    {hoursText(d.availability)}
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setView(d.id)}
                  >
                    View profile
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-sea"
                    asChild
                  >
                    <Link to={"/appointments?doctor=" + d.id}>
                      <CalendarDays size={15} />
                      Schedule
                    </Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
          {data.total > data.size && (
            <Pagination {...data} onPage={(page) => filter({ page })} />
          )}
        </>
      )}
      {view && (
        <DoctorDetail
          id={view}
          close={() => setView("")}
          edit={(d) => {
            setView("");
            setForm(d);
          }}
          changed={changed}
          admin={admin}
        />
      )}
      {form && (
        <DoctorForm
          doctor={form === "new" ? undefined : form}
          close={() => setForm(undefined)}
          saved={changed}
        />
      )}
    </>
  );
}

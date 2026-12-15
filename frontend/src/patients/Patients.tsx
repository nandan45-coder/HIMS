import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { z } from "zod";
import { ChevronRight, Search, UserRoundPlus, UsersRound } from "lucide-react";
import { genderOptions, rowSchema } from "../../../shared/patients";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Pagination,
  Select,
} from "../components/ui";
import { DataTable, FilterBar, PageHeader } from "../components/patterns";
import { age, Avatar, date, Pending, Status, usePatientData } from "./common";
import { PatientForm } from "./PatientForm";
import { Profile } from "./Profile";

const pageSchema = z.object({
  rows: z.array(rowSchema),
  total: z.number(),
  size: z.number(),
  page: z.number(),
});
const defaults = {
  q: "",
  gender: "",
  status: "active",
  sort: "newest",
  page: 1,
};
export default function Patients() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(defaults);
  const [register, setRegister] = useState(false);
  const id = params.get("patient");
  function filter(change: Partial<typeof defaults>) {
    setFilters((prev) => ({ ...prev, page: 1, ...change }));
  }
  if (id && !z.uuid().safeParse(id).success)
    return (
      <EmptyState
        icon={UsersRound}
        title="Invalid patient link"
        description="Find the record in your hospital’s directory."
      >
        <Button asChild>
          <Link to="/patients">Back to patients</Link>
        </Button>
      </EmptyState>
    );
  if (id) return <Profile key={id} id={id} />;
  return (
    <>
      <PageHeader
        title="Patients"
        description="Search existing records or register a patient. Use fictional data only."
        actions={
          <Button onClick={() => setRegister(true)}>
            <UserRoundPlus size={17} />
            Register patient
          </Button>
        }
      />
      <Card>
        <FilterBar className="p-4 sm:p-5">
          <div className="relative min-w-0 flex-[1_1_260px]">
            <Search size={17} className="absolute top-3 left-3 text-muted" />
            <Input
              type="search"
              className="pl-10"
              aria-label="Search patients"
              placeholder="Name, UHID or phone"
              maxLength={120}
              autoComplete="off"
              value={filters.q}
              onChange={(e) => filter({ q: e.target.value })}
            />
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Select
              aria-label="Filter by gender"
              value={filters.gender}
              onChange={(e) => filter({ gender: e.target.value })}
            >
              <option value="">All genders</option>
              {genderOptions.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </Select>
            <Select
              aria-label="Patient status"
              value={filters.status}
              onChange={(e) => filter({ status: e.target.value })}
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All statuses</option>
            </Select>
            <Select
              aria-label="Sort patients"
              value={filters.sort}
              onChange={(e) => filter({ sort: e.target.value })}
            >
              <option value="newest">Newest first</option>
              <option value="name">Name A–Z</option>
            </Select>
            <Button variant="ghost" onClick={() => filter(defaults)}>
              Reset
            </Button>
          </div>
        </FilterBar>
        <Results filters={filters} filter={filter} />
      </Card>
      {register && (
        <PatientForm
          onClose={() => setRegister(false)}
          onSaved={(p) => {
            setRegister(false);
            filter(defaults);
            setParams({ patient: p.id });
          }}
        />
      )}
    </>
  );
}
function Results({
  filters,
  filter,
}: {
  filters: typeof defaults;
  filter: (change: Partial<typeof defaults>) => void;
}) {
  const { q, gender, status, sort, page } = filters;
  const query = new URLSearchParams({
    q: q.trim(),
    status,
    sort,
    page: String(page),
    ...(gender ? { gender } : {}),
  });
  const { data, error, reload } = usePatientData(
    "/patients?" + query,
    pageSchema,
    q ? 250 : 0,
  );
  if (!data) return <Pending error={error} reload={reload} />;
  return (
    <>
      <DataTable
        label="Patient directory"
        rows={data.rows}
        getKey={(p) => p.id}
        empty={
          <EmptyState
            icon={UsersRound}
            title="No patients found"
            description="Check the search and filters or register a new patient."
          >
            <Button variant="outline" onClick={() => filter(defaults)}>
              Clear filters
            </Button>
          </EmptyState>
        }
        columns={[
          {
            key: "patient",
            title: "Patient / UHID",
            cell: (p) => (
              <Link
                className="group flex items-center gap-3 rounded-md"
                to={"?patient=" + p.id}
              >
                <Avatar patient={p} />
                <div className="min-w-0">
                  <div className="font-semibold wrap-anywhere group-hover:text-sea group-hover:underline">
                    {p.fullName}
                  </div>
                  <div className="mt-1 font-mono text-xs text-muted">
                    {p.uhid}
                  </div>
                  <div className="mt-1 text-xs text-muted sm:hidden">
                    {p.phone}
                  </div>
                </div>
              </Link>
            ),
          },
          {
            key: "age",
            title: "Age / Gender",
            className: "hidden md:table-cell",
            cell: (p) => (
              <>
                {age(p.dateOfBirth)}
                <div className="mt-1 text-xs text-muted">{p.gender}</div>
              </>
            ),
          },
          {
            key: "phone",
            title: "Phone",
            className: "hidden sm:table-cell tabular-nums",
            cell: (p) => p.phone,
          },
          {
            key: "date",
            title: "Registered",
            className: "hidden xl:table-cell",
            cell: (p) => date(p.createdAt),
          },
          {
            key: "status",
            title: "Status",
            cell: (p) => <Status patient={p} />,
          },
          {
            key: "open",
            title: "Profile",
            hiddenTitle: true,
            className: "hidden w-14 sm:table-cell",
            cell: (p) => (
              <Button asChild variant="ghost" size="icon">
                <Link
                  aria-label={"Open profile for " + p.fullName}
                  to={"?patient=" + p.id}
                >
                  <ChevronRight size={17} />
                </Link>
              </Button>
            ),
          },
        ]}
      />
      {data.total > 0 && (
        <Pagination {...data} onPage={(page) => filter({ page })} />
      )}
    </>
  );
}

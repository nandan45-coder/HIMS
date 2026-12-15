import { useState } from "react";
import { Search } from "lucide-react";
import { z } from "zod";
import { rowSchema, type PatientRow } from "../../../shared/patients";
import { Field, Input } from "../components/ui";
import { Pending, useResource } from "../components/resource";
const matches = z.object({ rows: z.array(rowSchema), total: z.number() });
export function PatientPicker({ choose }: { choose: (p: PatientRow) => void }) {
  const [search, setSearch] = useState("");
  const { data, ...state } = useResource(
    "/patients?" + new URLSearchParams({ q: search.trim(), size: "5" }),
    matches,
    search ? 220 : 0,
  );
  return (
    <div>
      <Field label="Existing patient *">
        <span className="relative">
          <Search size={16} className="absolute top-3 left-3 text-muted" />
          <Input
            type="search"
            className="pl-9"
            data-initial-focus
            placeholder="Name, UHID or phone"
            maxLength={120}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </span>
      </Field>
      <div className="mt-2 max-h-44 divide-y divide-line overflow-auto rounded-lg border border-line text-sm">
        {!data ? (
          <Pending {...state} />
        ) : !data.rows.length ? (
          <p className="p-4 text-muted">
            No active patients found. Check the search or register the patient
            in Patients first.
          </p>
        ) : (
          data.rows.map((p) => (
            <button
              type="button"
              className="flex w-full flex-wrap items-center justify-between gap-1 px-3 py-2 text-left hover:bg-teal-50"
              key={p.id}
              onClick={() => choose(p)}
            >
              <span className="font-medium wrap-anywhere">{p.fullName}</span>
              <span className="text-xs text-muted">
                {p.uhid} · {p.phone}
              </span>
            </button>
          ))
        )}
      </div>
      {data && data.total > 5 && (
        <p className="mt-1 text-xs text-muted">
          Showing 5 of {data.total}. Refine your search to find another patient.
        </p>
      )}
    </div>
  );
}

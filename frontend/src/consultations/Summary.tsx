import { createPortal } from "react-dom";
import { Link } from "react-router";
import { Printer } from "lucide-react";
import {
  clinicalFields,
  type ConsultationVisit,
} from "../../../shared/consultations";
import { useSession } from "../auth";
import { Badge, Button, Card } from "../components/ui";
import { date } from "../patients/common";

export function Summary({
  visit: v,
  note: n,
}: {
  visit: ConsultationVisit;
  note: NonNullable<ConsultationVisit["consultation"]>;
}) {
  const canOpen = useSession().permissions.includes("patients.manage");
  const body = (
    <article className="grid gap-5 text-sm leading-6 wrap-anywhere">
      <header className="border-b-2 border-sea pb-4">
        <p className="font-semibold text-sea">{v.hospital.name}</p>
        <h1 className="my-1 text-2xl font-bold tracking-tight">
          Consultation summary
        </h1>
        <p className="text-xs text-muted">
          Fictional demo data · For evaluation only · All times in IST
        </p>
      </header>
      <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 print:grid-cols-2">
        <div>
          <h2 className="text-base font-semibold">{v.patient.fullName}</h2>
          <p>
            {v.patient.uhid} · {v.patient.gender}
          </p>
          <p>Born {date(v.patient.dateOfBirth)}</p>
        </div>
        <div>
          <h2 className="text-base font-semibold">{v.doctor.name}</h2>
          <p>{v.department}</p>
          <p>Appointment · {date(v.startsAt, true)}</p>
        </div>
      </div>
      {v.reason && (
        <section>
          <h2 className="font-semibold text-sea">Reason for visit</h2>
          <p className="whitespace-pre-wrap">{v.reason}</p>
        </section>
      )}
      {Object.entries(clinicalFields).map(([key, label]) => (
        <section key={key}>
          <h2 className="font-semibold text-sea">{label}</h2>
          <p className="whitespace-pre-wrap">
            {n[key as keyof typeof clinicalFields] || "Not recorded"}
          </p>
        </section>
      ))}
      <section>
        <h2 className="font-semibold text-sea">Prescription</h2>
        {n.prescription?.length ? (
          <ol className="mt-1 divide-y divide-line">
            {n.prescription.map((item, i) => (
              <li
                key={i}
                className="grid gap-1 py-2 sm:grid-cols-[1fr_2fr] print:grid-cols-[1fr_2fr]"
              >
                <span className="font-semibold">
                  {i + 1}. {item.name}
                </span>
                <span className="whitespace-pre-wrap">{item.instructions}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>No items recorded</p>
        )}
      </section>
      <footer className="border-t border-line pt-4 text-xs leading-6 text-muted">
        <p>
          Created by {n.author?.name ?? "Unknown author"} ·{" "}
          {date(n.createdAt, true)}
        </p>
        <p>
          Last saved by {n.editor?.name ?? "Unknown editor"} ·{" "}
          {date(n.updatedAt, true)}
        </p>
        <p>Completed · {date(n.completedAt ?? n.updatedAt, true)}</p>
      </footer>
    </article>
  );
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Badge tone="teal">Completed</Badge>
        {canOpen && (
          <Link
            className="text-sm font-medium text-sea underline"
            to={"/patients?patient=" + v.patient.id}
          >
            View patient profile
          </Link>
        )}
        <Button className="ml-auto" onClick={() => window.print()}>
          <Printer size={16} />
          Print summary
        </Button>
      </div>
      <Card className="p-5 sm:p-8">{body}</Card>
      {createPortal(
        <div className="consult-print hidden">{body}</div>,
        document.body,
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { z } from "zod";
import { errorMessage, useAuth } from "./auth";
import { Alert, Card, EmptyState, Skeleton } from "./components/ui";
import { PageHeader } from "./components/patterns";

const patient = z.object({ fullName: z.string(), uhid: z.string() });
const records = z.array(
  z.union([
    z.object({
      id: z.string(),
      patient,
      status: z.string(),
      startsAt: z.string(),
    }),
    z.object({
      id: z.string(),
      appointment: z.object({ patient }),
      createdAt: z.string(),
      notes: z.string(),
      diagnosis: z.string().nullable(),
    }),
  ]),
);
export function Assigned({ path }: { path: string }) {
  const { send } = useAuth();
  const [data, setData] = useState<z.infer<typeof records>>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    send("/assigned" + path)
      .then((value) => {
        if (active) setData(records.parse(value));
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [path, send]);
  return (
    <>
      <PageHeader
        title={
          path === "/appointments" ? "My appointments" : "My consultations"
        }
        description="Only records assigned to your doctor profile appear here."
      />
      <Card className="divide-y divide-line">
        {error ? (
          <Alert error>{error}</Alert>
        ) : !data ? (
          <Skeleton className="m-5 h-24" />
        ) : !data.length ? (
          <EmptyState
            title="No assigned records"
            icon={CalendarDays}
            description="Assigned visits will appear here when available."
          />
        ) : (
          data.map((row) => {
            const isVisit = "patient" in row;
            const person = isVisit ? row.patient : row.appointment.patient;
            return (
              <article className="space-y-2 p-5 wrap-anywhere" key={row.id}>
                <h2 className="font-semibold">
                  {person.fullName} · {person.uhid}
                </h2>
                <p className="text-sm text-muted">
                  {new Date(
                    isVisit ? row.startsAt : row.createdAt,
                  ).toLocaleString()}
                </p>
                {isVisit ? (
                  <p>{row.status}</p>
                ) : (
                  <>
                    <p>{row.diagnosis}</p>
                    <p>{row.notes}</p>
                  </>
                )}
              </article>
            );
          })
        )}
      </Card>
    </>
  );
}

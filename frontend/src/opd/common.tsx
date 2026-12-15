import { z } from "zod";
import {
  days,
  doctorSchema,
  localStamp,
  visitSchema,
  type Schedule,
  type Status,
  statusLabel,
} from "../../../shared/opd";
import { Badge } from "../components/ui";
export const optionsSchema = z.object({
  rows: z.array(
    doctorSchema.pick({
      id: true,
      name: true,
      department: true,
      specialty: true,
      active: true,
    }),
  ),
  departments: z.array(z.string()),
});
export type Options = z.infer<typeof optionsSchema>;
const pagination = z.object({
  total: z.number(),
  size: z.number(),
  page: z.number(),
});
export const doctorsPage = pagination.extend({ rows: z.array(doctorSchema) });
export const visitsPage = pagination.extend({ rows: z.array(visitSchema) });
export function hoursText(hours: Schedule | null) {
  return hours
    ? [...hours.days]
        .sort()
        .map((i) => days[i])
        .join(", ") +
        " · " +
        hours.start +
        "–" +
        hours.end +
        " IST · " +
        hours.duration +
        " min"
    : "No hours set";
}
export function time(value: string) {
  return localStamp(new Date(value)).slice(11);
}
export function dateText(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}
const tones = {
  BOOKED: "blue",
  CONFIRMED: "purple",
  CHECKED_IN: "amber",
  COMPLETED: "teal",
  CANCELLED: "gray",
} as const;
export function VisitStatus({ value }: { value: Status }) {
  return (
    <Badge tone={tones[value]}>
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabel[value]}
    </Badge>
  );
}
export function query(filters: Record<string, string | number>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value) params.set(key, String(value));
  return params.toString();
}

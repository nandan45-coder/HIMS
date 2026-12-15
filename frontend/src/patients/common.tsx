import { todayInHospital, type PatientRow } from "../../../shared/patients";
import { Badge } from "../components/ui";
export { useResource as usePatientData, Pending } from "../components/resource";
export function date(value: string, time = false) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    ...(time ? { timeStyle: "short" } : {}),
  }).format(new Date(value));
}
export function age(value: string) {
  const today = todayInHospital();
  const years =
    Number(today.slice(0, 4)) -
    Number(value.slice(0, 4)) -
    Number(today.slice(5) < value.slice(5, 10));
  return years < 1 ? "Under 1 year" : years === 1 ? "1 year" : years + " years";
}
export function Avatar({
  patient,
  large = false,
}: {
  patient: PatientRow;
  large?: boolean;
}) {
  const initials = patient.fullName
    .split(" ")
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
  const color = [
    "bg-teal-50 text-teal-800",
    "bg-indigo-50 text-indigo-800",
    "bg-sky-50 text-sky-800",
    "bg-violet-50 text-violet-800",
  ][patient.uhid.charCodeAt(patient.uhid.length - 1) % 4];
  return (
    <span
      aria-hidden
      className={
        "grid shrink-0 place-items-center rounded-full font-semibold " +
        color +
        (large ? " size-16 text-xl" : " size-10 text-sm")
      }
    >
      {initials}
    </span>
  );
}
export function Status({ patient }: { patient: PatientRow }) {
  return (
    <Badge tone={patient.archivedAt ? "gray" : "teal"}>
      <span className="size-1.5 rounded-full bg-current" />
      {patient.archivedAt ? "Archived" : "Active"}
    </Badge>
  );
}

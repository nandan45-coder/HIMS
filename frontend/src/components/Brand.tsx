import mark from "../mark.svg";
import { Link } from "react-router";
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/dashboard"
      aria-label="HIMS dashboard"
      className="inline-flex w-fit items-center gap-2.5 rounded-lg text-[25px] font-bold tracking-[-0.04em]"
    >
      <img alt="" src={mark} width={36} height={36} />
      {!compact && "HIMS"}
    </Link>
  );
}

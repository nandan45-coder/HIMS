import { useHealth } from "./useHealth";
import { Link } from "react-router";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Check,
  Database,
  Globe,
  Hospital,
  RefreshCw,
  Server,
  TriangleAlert,
  Monitor,
} from "lucide-react";

import campus from "./campus.svg";

export function StatusPage() {
  const { result, checking, refresh } = useHealth();
  const online = result?.state === "online";
  const apiDown = result?.state === "offline";
  const services = [
    {
      icon: Globe,
      name: "Web application",
      description: "React · Vite",
      status: "Operational",
    },
    {
      icon: Server,
      name: "Backend API",
      description: "Express · /api/v1",
      status: !result ? "Checking" : apiDown ? "Unavailable" : "Operational",
    },
    {
      icon: Database,
      name: "Database",
      description: "PostgreSQL · Prisma",
      status: !result
        ? "Checking"
        : online
          ? "Connected"
          : apiDown
            ? "Unknown"
            : "Unavailable",
    },
  ];
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-5 sm:px-10">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-sea text-white">
              <Activity strokeWidth={2.6} size={26} />
            </span>
            <Link
              to="/dashboard"
              aria-label="Return to dashboard"
              className="text-[23px] font-extrabold tracking-tight"
            >
              HIMS
            </Link>
            <span className="ml-2 hidden border-l border-slate-200 pl-5 text-sm font-medium text-muted md:block">
              Hospital Information Management System
            </span>
          </div>
          <a
            href="/api/v1/docs/"
            className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold hover:bg-slate-50 hover:text-sea"
          >
            <BookOpen size={17} />
            API docs
            <ArrowUpRight size={16} />
          </a>
        </div>
      </header>
      <motion.main
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.24 }}
        className="mx-auto max-w-5xl px-5 py-8 sm:px-10 sm:py-12"
      >
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight sm:text-[32px]">
            System status
          </h1>
          <button
            disabled={checking}
            onClick={() => void refresh()}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold shadow-xs transition-colors hover:border-teal-600 hover:text-sea disabled:cursor-wait"
          >
            <RefreshCw className={checking ? "animate-spin" : ""} size={16} />
            Refresh
          </button>
        </div>
        <section className="relative isolate overflow-hidden rounded-2xl bg-[#102f4c] px-6 py-8 text-white sm:px-9 sm:py-10">
          <img
            className="absolute right-0 bottom-0 -z-10 hidden h-full w-[44%] object-cover object-left-bottom md:block"
            src={campus}
            alt=""
          />
          <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.12em] text-teal-200 uppercase">
            <Monitor size={16} />
            Local environment
          </div>
          <h2
            role="status"
            className="mt-5 flex items-center gap-3 text-[22px] leading-tight font-semibold tracking-tight sm:text-[28px]"
          >
            <span
              className={`ml-1 size-3 shrink-0 rounded-full ring-5 ${!result ? "bg-slate-300 ring-slate-200/15" : online ? "bg-teal-300 ring-teal-300/15" : "bg-amber-300 ring-amber-300/15"}`}
            />
            {!result
              ? "Checking services…"
              : online
                ? "All systems operational"
                : apiDown
                  ? "API unavailable"
                  : "Database check failed"}
          </h2>
          <p className="mt-3 flex max-w-md items-center gap-2 text-sm text-slate-200">
            {online && <Hospital size={16} />}
            {result?.hospital ??
              (!result
                ? "Connecting to the demo hospital…"
                : apiDown
                  ? "Check the backend service and refresh."
                  : "Check PostgreSQL and the demo seed, then refresh.")}
          </p>
        </section>
        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-5 sm:px-8">
            <h2 className="text-lg font-semibold tracking-tight">Services</h2>
            <span className="text-xs text-muted sm:text-sm">
              {checking
                ? "Checking now…"
                : "Last checked " + result?.checkedAt.toLocaleTimeString()}
            </span>
          </div>
          <ul className="divide-y divide-slate-100 px-5 sm:px-8">
            {services.map(({ icon: Icon, name, description, status }) => {
              const ok = status === "Operational" || status === "Connected";
              const error = status === "Unavailable";
              return (
                <li
                  key={name}
                  className="flex items-center gap-3 py-5 sm:gap-4"
                >
                  <span className="hidden size-11 place-items-center rounded-xl bg-slate-100 text-ink sm:grid">
                    <Icon size={21} />
                  </span>
                  <div className="flex-1">
                    <h3 className="text-[15px] font-semibold">{name}</h3>
                    <p className="mt-1 text-xs text-muted sm:text-[13px]">
                      {description}
                    </p>
                  </div>
                  <span
                    className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${ok ? "bg-teal-50 text-teal-800" : error ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-muted"}`}
                  >
                    {ok ? (
                      <Check size={14} strokeWidth={2.5} />
                    ) : error ? (
                      <TriangleAlert size={14} />
                    ) : null}
                    {status}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <footer className="mt-5 flex flex-wrap justify-between gap-2 text-xs leading-5 text-muted sm:text-[13px]">
          <span>Fictional demo data only · Not for clinical use</span>
          <span>Checks every 60 seconds</span>
        </footer>
      </motion.main>
    </>
  );
}

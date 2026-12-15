import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router";
import { z } from "zod";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "./components/Brand";
import {
  Alert,
  Badge,
  Button,
  Field,
  FormLayout,
  Input,
} from "./components/ui";
import { errorMessage, useAuth } from "./auth";
import campus from "./preview/hospital.svg";

export function StaffAccess({ change = false }: { change?: boolean }) {
  const { session, login, logout, send } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  if (session && !change)
    return (
      <Navigate
        to={session.user.mustChangePassword ? "/change-password" : "/dashboard"}
        replace
      />
    );
  const mandatory = session?.user.mustChangePassword;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    const email = String(data.get("email") ?? "").trim();
    const newPassword = String(data.get("newPassword") ?? "");
    if (!change && !z.email().max(254).safeParse(email).success)
      return setError("Enter a valid work email.");
    if (!password || password.length > 128)
      return setError("Enter your password.");
    if (
      change &&
      (newPassword.trim().length < 12 ||
        newPassword.length > 128 ||
        password === newPassword)
    )
      return setError("Choose a different password with 12–128 characters.");
    if (change && data.get("confirm") !== newPassword)
      return setError("The new passwords do not match.");
    setBusy(true);
    setError("");
    try {
      if (change)
        await send("/auth/change-password", {
          currentPassword: password,
          newPassword,
        });
      else await login(email, password);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh md:grid-cols-2">
      <div className="relative isolate flex flex-col overflow-hidden bg-navy p-6 text-white sm:p-10 lg:p-14">
        <Brand />
        <div className="my-auto hidden pb-44 md:block xl:pb-64">
          <h2 className="max-w-xl text-3xl leading-tight font-semibold tracking-tight lg:text-[40px]">
            Hospital Information Management System
          </h2>
          <p className="mt-4 text-base text-teal-100">
            Willowbrook Demo Hospital
          </p>
        </div>
        <img
          alt=""
          src={campus}
          className="absolute right-0 bottom-0 -z-10 hidden max-h-[38%] w-full object-contain object-right-bottom md:block"
        />
      </div>
      <div className="flex items-center justify-center bg-white px-6 py-12 sm:px-10">
        <div className="w-full max-w-[390px]">
          <Badge tone="teal">
            <LockKeyhole size={13} />
            Staff portal
          </Badge>
          <h1 className="mt-4 text-3xl font-bold tracking-tight">
            {change ? "Change password" : "Staff sign in"}
          </h1>
          <p className="mt-2 mb-7 text-sm leading-6 text-muted">
            {change
              ? (mandatory
                  ? "Replace your temporary password before continuing. "
                  : "") +
                "Use 12–128 characters. You’ll sign in again on all devices."
              : "Sign in to your Willowbrook Demo Hospital workspace."}
          </p>
          <FormLayout onSubmit={submit} noValidate aria-busy={busy}>
            {!change && (
              <Field label="Work email">
                <Input
                  className="min-h-11"
                  name="email"
                  type="email"
                  placeholder="name@hospital.org"
                  autoComplete="username"
                  required
                />
              </Field>
            )}
            <div className="relative">
              <Field label={change ? "Current password" : "Password"}>
                <Input
                  className="min-h-11 pr-12"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  placeholder="Enter your password"
                />
              </Field>
              <Button
                variant="ghost"
                size="icon"
                className="absolute right-1 bottom-0.5"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </Button>
            </div>
            {change && (
              <>
                <Field label="New password">
                  <Input
                    name="newPassword"
                    autoComplete="new-password"
                    type="password"
                    required
                  />
                </Field>
                <Field label="Confirm new password">
                  <Input
                    name="confirm"
                    autoComplete="new-password"
                    type="password"
                    required
                  />
                </Field>
              </>
            )}
            {error && <Alert error>{error}</Alert>}
            <Button type="submit" disabled={busy} className="min-h-11">
              {busy ? "Please wait…" : change ? "Change password" : "Sign in"}
              <ArrowRight size={17} />
            </Button>
          </FormLayout>
          {change ? (
            mandatory ? (
              <Button
                variant="ghost"
                className="mt-3 w-full"
                onClick={() => logout().catch((e) => setError(errorMessage(e)))}
              >
                Sign out
              </Button>
            ) : (
              <Button asChild variant="ghost" className="mt-3 w-full">
                <Link to="/dashboard">Cancel</Link>
              </Button>
            )
          ) : (
            <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted">
              <ShieldCheck size={15} />
              Authorized staff only · Demo environment
            </p>
          )}
        </div>
      </div>
    </main>
  );
}

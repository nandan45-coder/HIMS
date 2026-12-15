import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { z } from "zod";
import { Alert, Button, Skeleton } from "./components/ui";

export const labels = {
  ADMIN: "Administrator",
  RECEPTION: "Reception",
  DOCTOR: "Doctor",
  NURSE: "Nurse",
  BILLING: "Billing",
  LAB: "Lab",
};
export const staffSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: z.enum(Object.keys(labels) as (keyof typeof labels)[]),
  active: z.boolean(),
  mustChangePassword: z.boolean(),
  hospitalId: z.uuid(),
});
export type Staff = z.infer<typeof staffSchema>;
const sessionSchema = z.object({
  user: staffSchema,
  csrf: z.string(),
  permissions: z.array(z.string()),
  expiresAt: z.string(),
});
type Session = z.infer<typeof sessionSchema>;
export function canVisit(session: Session, path: string) {
  if (
    path === "/dashboard" ||
    path === "/status" ||
    path === "/change-password"
  )
    return true;
  if (path === "/login") return false;
  return session.permissions.some((p) => p.split(".")[0] === path.slice(1));
}
export class ApiError extends Error {
  status: number;
  existingId?: string;
  constructor(status: number, message: string, existingId?: string) {
    super(message);
    this.status = status;
    this.existingId = existingId;
  }
}
async function request(
  path: string,
  body?: unknown,
  csrf?: string,
  method = body ? "POST" : "GET",
) {
  const response = await fetch("/api/v1" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body
      ? {
          "Content-Type": "application/json",
          "X-HIMS-Request": "1",
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        }
      : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  if (!response.ok)
    throw new ApiError(
      response.status,
      payload.error?.message ?? "The request failed.",
      payload.error?.existingId,
    );
  return payload.data as unknown;
}
export function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Unable to reach the service. Please try again.";
}
type Auth = {
  session: Session | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  send: (path: string, body?: unknown, method?: string) => Promise<unknown>;
};
const Context = createContext<Auth | null>(null);
export const useAuth = () => useContext(Context)!;
export const useSession = () => useAuth().session!;
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>();
  const [unavailable, setUnavailable] = useState(false);
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const check = ++version.current;
    try {
      const next = sessionSchema.parse(await request("/auth/me"));
      if (version.current === check) {
        setSession(next);
        setUnavailable(false);
      }
    } catch (error) {
      if (version.current !== check) return;
      setSession(null);
      setUnavailable(!(error instanceof ApiError && error.status === 401));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!session) return;
    const timeout = setTimeout(
      () => void refresh(),
      Math.max(1000, Date.parse(session.expiresAt) - Date.now()),
    );
    const interval = setInterval(() => void refresh(), 60000);
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
      window.removeEventListener("focus", focus);
    };
  }, [refresh, session]);
  function update(value: Session | null) {
    version.current++;
    setSession(value);
    setUnavailable(false);
  }
  async function login(email: string, password: string) {
    update(
      sessionSchema.parse(await request("/auth/login", { email, password })),
    );
  }
  const send = useCallback(
    async (path: string, body?: unknown, method?: string) => {
      try {
        const data = await request(path, body, session?.csrf, method);
        if (path === "/auth/logout" || path === "/auth/change-password")
          update(null);
        return data;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) update(null);
        throw error;
      }
    },
    [session?.csrf],
  );
  async function logout() {
    await send("/auth/logout", {});
  }
  if (unavailable)
    return (
      <main className="mx-auto mt-20 max-w-md space-y-4 p-5">
        <Alert error>
          Unable to check your session. Check the API connection and retry.
        </Alert>
        <Button onClick={() => void refresh()}>Retry</Button>
      </main>
    );
  if (session === undefined)
    return (
      <div
        className="mx-auto max-w-md p-10"
        role="status"
        aria-label="Checking session"
      >
        <Skeleton className="h-20" />
      </div>
    );
  return (
    <Context.Provider value={{ session, login, logout, send }}>
      {children}
    </Context.Provider>
  );
}
export function Protected() {
  const { session } = useAuth();
  const { pathname } = useLocation();
  if (!session) return <Navigate replace to="/login" />;
  if (session.user.mustChangePassword && pathname !== "/change-password")
    return <Navigate replace to="/change-password" />;
  if (pathname !== "/change-password" && !canVisit(session, pathname))
    return <Navigate replace to="/dashboard" />;
  return <Outlet key={session.user.id + session.user.role} />;
}

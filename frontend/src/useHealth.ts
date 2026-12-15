import { useState, useCallback, useEffect, useRef } from "react";
import { z } from "zod";
const ready = z.object({
  data: z.object({
    status: z.literal("ok"),
    database: z.literal("connected"),
    hospital: z.string().min(1),
  }),
});
const unavailable = z.object({
  error: z.object({ code: z.literal("DATABASE_UNAVAILABLE") }),
});
type CheckResult = {
  state: "online" | "database-error" | "offline";
  hospital?: string;
  checkedAt: Date;
};
async function readHealth(signal: AbortSignal): Promise<CheckResult> {
  try {
    const response = await fetch("/api/v1/health", {
      signal,
      cache: "no-store",
    });
    const json: unknown = await response.json();
    if (response.ok)
      return {
        state: "online",
        hospital: ready.parse(json).data.hospital,
        checkedAt: new Date(),
      };
    if (response.status === 503 && unavailable.safeParse(json).success)
      return { state: "database-error", checkedAt: new Date() };
  } catch {
    /* The proxy may return HTML or disconnect when the API is down. */
  }
  return { state: "offline", checkedAt: new Date() };
}

export function useHealth() {
  const [result, setResult] = useState<CheckResult>();
  const [checking, setChecking] = useState(true);
  const current = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setChecking(true);
    const next = await readHealth(
      AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
    );
    if (controller.signal.aborted) return;
    setResult(next);
    setChecking(false);
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    return () => {
      clearInterval(timer);
      current.current?.abort();
    };
  }, [refresh]);
  return { result, checking, refresh };
}

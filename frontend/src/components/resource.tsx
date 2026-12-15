import { useEffect, useState } from "react";
import type { z } from "zod";
import { useAuth, errorMessage } from "../auth";
import { Alert, Button, Skeleton } from "../components/ui";

export function useResource<T>(
  path: string | null,
  schema: z.ZodType<T>,
  delay = 0,
) {
  const { send } = useAuth();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    path: string;
    revision: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!path) return;
    let current = true;
    const timer = setTimeout(() => {
      send(path)
        .then((value) => schema.parse(value))
        .then((data) => {
          if (current) setResult({ path, revision, data });
        })
        .catch((error) => {
          if (current)
            setResult({ path, revision, error: errorMessage(error) });
        });
    }, delay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [path, schema, send, revision, delay]);
  const match =
    result?.path === path && result.revision === revision ? result : undefined;
  return {
    data: match?.data,
    error: match?.error,
    reload: () => setRevision((v) => v + 1),
  };
}
export function Pending({
  error,
  reload,
}: {
  error?: string;
  reload: () => void;
}) {
  return error ? (
    <div className="p-5">
      <Alert error>
        {error}{" "}
        <Button variant="outline" size="sm" onClick={reload}>
          Retry
        </Button>
      </Alert>
    </div>
  ) : (
    <div className="grid gap-4 p-5" role="status" aria-label="Loading records">
      {[1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-12" />
      ))}
    </div>
  );
}

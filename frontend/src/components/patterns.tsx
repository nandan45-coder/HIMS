import type { ComponentProps, ReactNode } from "react";
import { cn } from "./ui";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">
          {title}
        </h1>
        {description && (
          <div className="mt-1.5 text-sm leading-6 text-muted">
            {description}
          </div>
        )}
      </div>
      {actions}
    </div>
  );
}
export function FilterBar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      role="group"
      aria-label="Filters"
      {...props}
      className={cn("flex flex-wrap items-end gap-3", className)}
    />
  );
}

type Column<T> = {
  key: string;
  title: string;
  cell: (row: T) => ReactNode;
  className?: string;
  hiddenTitle?: boolean;
};
export function DataTable<T>({
  label,
  rows,
  columns,
  getKey,
  empty,
}: {
  label: string;
  rows: T[];
  columns: Column<T>[];
  getKey: (row: T) => string;
  empty: ReactNode;
}) {
  if (!rows.length) return empty;
  return (
    <div className="overflow-x-auto">
      <table
        aria-label={label}
        className="w-full border-collapse text-left text-[13px]"
      >
        <thead className="border-y border-line bg-slate-50 text-xs text-muted">
          <tr>
            {columns.map((column) => (
              <th
                scope="col"
                className={cn(
                  "px-2 py-3 font-medium first:pl-5 last:pr-5",
                  column.className,
                )}
                key={column.key}
              >
                <span className={column.hiddenTitle ? "sr-only" : undefined}>
                  {column.title}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr
              key={getKey(row)}
              className="transition-colors hover:bg-slate-50/80"
            >
              {columns.map((col) => (
                <td
                  className={cn(
                    "px-2 py-3.5 first:pl-5 last:pr-5",
                    col.className,
                  )}
                  key={col.key}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

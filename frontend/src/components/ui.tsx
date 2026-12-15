import type { ComponentProps, ReactNode } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { motion } from "framer-motion";
import * as RadixTabs from "@radix-ui/react-tabs";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  type LucideIcon,
} from "lucide-react";

export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));

// shadcn-style primitives keep native props, refs and link semantics.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-sea text-white shadow-xs hover:bg-teal-800",
        outline:
          "border border-line bg-white text-ink shadow-xs hover:bg-slate-50",
        ghost: "text-muted hover:bg-slate-100 hover:text-ink",
        danger: "bg-red-700 text-white hover:bg-red-800",
      },
      size: {
        default: "min-h-10 px-4 text-sm",
        sm: "min-h-9 px-3 text-[13px]",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);
export function Button({
  variant,
  size,
  className,
  asChild = false,
  type = "button",
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Element = asChild ? Slot : "button";
  return (
    <Element
      {...props}
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
    />
  );
}
const control =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 min-h-10 text-sm text-ink placeholder:text-slate-500 shadow-xs disabled:bg-slate-100 disabled:cursor-not-allowed";
export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}
export const DateInput = (props: ComponentProps<"input">) => (
  <Input {...props} type="date" />
);
export const TimeInput = (props: ComponentProps<"input">) => (
  <Input {...props} type="time" />
);
export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative block min-w-0">
      <select
        {...props}
        className={cn(
          control,
          "cursor-pointer appearance-none pr-9",
          className,
        )}
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted"
        size={15}
      />
    </span>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}
export function FormLayout({ className, ...props }: ComponentProps<"form">) {
  return <form className={cn("grid min-w-0 gap-5", className)} {...props} />;
}
export function Card({
  className,
  ...props
}: ComponentProps<typeof motion.section>) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "min-w-0 rounded-2xl border border-line bg-white shadow-card",
        className,
      )}
      {...props}
    />
  );
}
const tones = {
  teal: "bg-teal-50 text-teal-800",
  blue: "bg-blue-50 text-blue-800",
  amber: "bg-amber-50 text-amber-900",
  gray: "bg-slate-100 text-slate-700",
  purple: "bg-violet-50 text-violet-800",
  red: "bg-red-50 text-red-800",
};
export function Badge({
  tone = "gray",
  className,
  children,
}: {
  tone?: keyof typeof tones;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
export function Alert({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      role={error ? "alert" : "note"}
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm leading-6",
        error ? tones.red : tones.blue,
      )}
    >
      <Info size={17} className="mt-1 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "block h-4 animate-pulse rounded-md bg-slate-200",
        className,
      )}
    />
  );
}
export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-teal-50 text-sea">
        <Icon size={27} />
      </span>
      <h2 className="mt-1 text-lg font-semibold">{title}</h2>
      <p className="max-w-sm text-sm leading-6 text-muted">{description}</p>
      {children}
    </div>
  );
}
export function Tabs({
  items,
  label,
  value,
  onChange,
}: {
  items: { label: string; value: string; content: ReactNode }[];
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <RadixTabs.Root value={value} onValueChange={onChange}>
      <RadixTabs.List
        aria-label={label}
        className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl bg-slate-100 p-1"
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            className="min-h-9 rounded-lg px-3 text-sm font-medium text-muted data-[state=active]:bg-white data-[state=active]:text-ink data-[state=active]:shadow-xs"
            key={item.value}
            value={item.value}
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.value} value={item.value} className="mt-4">
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
export function Pagination({
  page,
  size,
  total,
  onPage,
}: {
  page: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-[13px] text-muted"
    >
      <span aria-live="polite">
        {total ? (page - 1) * size + 1 : 0}–{Math.min(page * size, total)} of{" "}
        {total}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="icon"
          className="size-9"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft size={16} />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="size-9"
          aria-label="Next page"
          disabled={page * size >= total}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight size={16} />
        </Button>
      </div>
    </nav>
  );
}

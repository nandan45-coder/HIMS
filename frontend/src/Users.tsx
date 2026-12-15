import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Search,
  UserPlus,
  UsersRound,
  UserCog,
} from "lucide-react";
import { z } from "zod";
import {
  labels,
  useSession,
  useAuth,
  errorMessage,
  staffSchema,
  type Staff,
} from "./auth";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  FormLayout,
  Input,
  Select,
  Skeleton,
} from "./components/ui";
import { PageHeader, FilterBar, DataTable } from "./components/patterns";
import { Dialog, useToast } from "./components/overlays";
type Editor =
  | { kind: "create" }
  | { kind: "edit" | "reset" | "toggle"; user: Staff }
  | { kind: "password"; email: string; password: string };
const titles = {
  create: "Add staff member",
  edit: "Manage staff member",
  reset: "Reset password",
  toggle: "Change account status",
  password: "Temporary password",
};
const roles = Object.entries(labels).map(([value, label]) => (
  <option key={value} value={value}>
    {label}
  </option>
));
const formSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  role: staffSchema.shape.role,
});
export function Users() {
  const { send } = useAuth();
  const { user: actor } = useSession();
  const toast = useToast();
  const [staff, setStaff] = useState<Staff[]>();
  const [failure, setFailure] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [choice, setChoice] = useState("");
  const load = useCallback(async () => {
    setFailure("");
    try {
      setStaff(staffSchema.array().parse(await send("/users")));
    } catch (err) {
      setFailure(errorMessage(err));
    }
  }, [send]);
  useEffect(() => {
    void load();
  }, [load]);
  function open(next?: Editor) {
    setEditor(next);
    setError("");
    setCopied(false);
    setChoice(next?.kind === "edit" ? next.user.role : "");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !editor || editor.kind === "password") return;
    const form = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (editor.kind === "create" || editor.kind === "reset") {
        const input =
          editor.kind === "create"
            ? formSchema.safeParse({
                name: form.get("name"),
                email: String(form.get("email")).trim(),
                role: form.get("role"),
              })
            : null;
        if (input && !input.success) {
          setError("Enter a full name, valid work email and role.");
          return;
        }
        const response =
          editor.kind === "create"
            ? await send("/users", input!.data)
            : await send("/users/" + editor.user.id + "/reset-password", {
                adminPassword: form.get("adminPassword"),
              });
        const result = z
          .object({ user: staffSchema, temporaryPassword: z.string() })
          .parse(response);
        open({
          kind: "password",
          email: result.user.email,
          password: result.temporaryPassword,
        });
      } else {
        await send(
          "/users/" + editor.user.id,
          editor.kind === "edit"
            ? { role: choice }
            : { active: !editor.user.active },
          "PATCH",
        );
        toast(
          editor.kind === "edit"
            ? "Role updated"
            : editor.user.active
              ? "Account deactivated"
              : "Account reactivated",
        );
        open();
      }
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const rows =
    staff?.filter(
      (u) =>
        (!role || u.role === role) &&
        (u.email + " " + u.name)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    ) ?? [];
  return (
    <>
      <PageHeader
        title="Users"
        description="Manage staff access for this hospital."
        actions={
          <Button onClick={() => open({ kind: "create" })}>
            <UserPlus size={17} />
            Add user
          </Button>
        }
      />
      <Card className="overflow-hidden">
        <FilterBar className="p-5">
          <div className="relative min-w-0 flex-1 basis-52 sm:max-w-sm">
            <Search size={17} className="absolute top-3 left-3 text-muted" />
            <Input
              type="search"
              aria-label="Search staff"
              placeholder="Search name or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select
            aria-label="Filter roles"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="">All roles</option>
            {roles}
          </Select>
          <span
            aria-live="polite"
            className="self-center text-sm text-muted sm:ml-auto"
          >
            {staff && rows.length + " staff"}
          </span>
        </FilterBar>
        {failure ? (
          <Alert error>
            {failure}{" "}
            <Button onClick={load} variant="outline">
              Retry
            </Button>
          </Alert>
        ) : !staff ? (
          <Skeleton className="m-5 h-36" />
        ) : (
          <DataTable
            label="Hospital staff"
            rows={rows}
            getKey={(u) => u.id}
            empty={
              <EmptyState
                icon={UsersRound}
                title="No staff found"
                description="Try a different name or role."
              />
            }
            columns={[
              {
                key: "name",
                title: "Staff member",
                className: "pl-3! sm:pl-5!",
                cell: (u) => (
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="hidden size-9 shrink-0 place-items-center rounded-full bg-teal-50 text-xs font-bold text-sea sm:grid"
                    >
                      {u.name
                        .split(" ")
                        .slice(0, 2)
                        .map((n) => n[0])
                        .join("")
                        .toUpperCase()}
                    </span>
                    <div className="[overflow-wrap:anywhere]">
                      <div className="font-semibold">{u.name}</div>
                      <div className="mt-1 text-xs text-muted">{u.email}</div>
                      <div className="mt-1 text-xs text-muted lg:hidden">
                        {labels[u.role]}
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                key: "role",
                title: "Role",
                className: "hidden lg:table-cell",
                cell: (u) => labels[u.role],
              },
              {
                key: "active",
                title: "Status",
                className: "px-1!",
                cell: (u) => (
                  <Badge
                    tone={
                      !u.active
                        ? "gray"
                        : u.mustChangePassword
                          ? "amber"
                          : "teal"
                    }
                  >
                    {!u.active
                      ? "Inactive"
                      : u.mustChangePassword
                        ? "Temporary"
                        : "Active"}
                  </Badge>
                ),
              },
              {
                key: "actions",
                title: "Actions",
                hiddenTitle: true,
                className: "text-right pr-2! sm:pr-5!",
                cell: (u) =>
                  u.id === actor.id ? (
                    <span className="mr-2 text-xs text-muted">You</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={"Manage " + u.name}
                      onClick={() => open({ kind: "edit", user: u })}
                    >
                      <UserCog size={16} />
                      <span className="hidden sm:inline">Manage</span>
                    </Button>
                  ),
              },
            ]}
          />
        )}
      </Card>
      <Dialog
        title={editor ? titles[editor.kind] : "Staff"}
        open={!!editor}
        onClose={() => {
          if (!busy) open();
        }}
      >
        {editor && (
          <FormLayout className="mt-5" onSubmit={submit}>
            {"user" in editor && (
              <div className="rounded-xl bg-slate-50 p-4 [overflow-wrap:anywhere]">
                <strong>{editor.user.name}</strong>
                <div className="text-sm text-muted">{editor.user.email}</div>
              </div>
            )}
            {editor.kind === "create" && (
              <>
                <Field label="Full name">
                  <Input
                    name="name"
                    minLength={2}
                    maxLength={100}
                    autoComplete="off"
                    required
                  />
                </Field>
                <Field label="Work email">
                  <Input
                    type="email"
                    name="email"
                    maxLength={254}
                    autoComplete="off"
                    required
                  />
                </Field>
              </>
            )}
            {(editor.kind === "edit" || editor.kind === "create") && (
              <>
                <Field label="Role">
                  <Select
                    name="role"
                    value={choice}
                    onChange={(e) => setChoice(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Choose role
                    </option>
                    {roles}
                  </Select>
                </Field>
                {editor.kind === "edit" && (
                  <p className="text-sm text-muted">
                    Changing a role signs this user out on all devices.
                  </p>
                )}
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !choice ||
                    (editor.kind === "edit" && choice === editor.user.role)
                  }
                >
                  {busy
                    ? "Saving…"
                    : editor.kind === "edit"
                      ? "Save role"
                      : "Create user"}
                </Button>
                {editor.kind === "edit" && (
                  <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                    {editor.user.active && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          open({ kind: "reset", user: editor.user })
                        }
                      >
                        <KeyRound size={15} />
                        Reset password
                      </Button>
                    )}
                    <Button
                      variant={editor.user.active ? "danger" : "outline"}
                      disabled={busy}
                      onClick={() =>
                        open({ kind: "toggle", user: editor.user })
                      }
                    >
                      {editor.user.active ? "Deactivate" : "Reactivate"}
                    </Button>
                  </div>
                )}
              </>
            )}
            {editor.kind === "toggle" && (
              <>
                <Alert>
                  {editor.user.active
                    ? "This user will be signed out immediately and cannot sign in again until reactivated."
                    : "This user will be able to sign in again with their current role."}
                </Alert>
                <Button
                  type="submit"
                  variant={editor.user.active ? "danger" : "primary"}
                  disabled={busy}
                >
                  {editor.user.active
                    ? "Confirm deactivation"
                    : "Confirm reactivation"}
                </Button>
              </>
            )}
            {editor.kind === "reset" && (
              <>
                <Alert>
                  This will revoke all active sessions and issue a temporary
                  password.
                </Alert>
                <Field label="Your administrator password">
                  <Input
                    name="adminPassword"
                    autoComplete="current-password"
                    type="password"
                    required
                  />
                </Field>
                <Button type="submit" disabled={busy}>
                  Confirm password reset
                </Button>
              </>
            )}
            {editor.kind === "password" && (
              <>
                <p className="text-sm leading-6 [overflow-wrap:anywhere]">
                  Share privately with <strong>{editor.email}</strong>. This
                  password is displayed once and must be changed at sign-in.
                </p>
                <code className="select-all rounded-lg bg-slate-100 p-3 break-all">
                  {editor.password}
                </code>
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(editor.password);
                      setCopied(true);
                    } catch {
                      setError("Select the password and copy it manually.");
                    }
                  }}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  {copied ? "Copied" : "Copy password"}
                </Button>
                <Button disabled={busy} onClick={() => open()}>
                  Done
                </Button>
              </>
            )}
            {error && <Alert error>{error}</Alert>}
          </FormLayout>
        )}
      </Dialog>
    </>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { motion } from "framer-motion";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowRight,
  Bell,
  BellOff,
  Building2,
  ChevronDown,
  ChevronRight,
  HeartPulse,
  LogOut,
  KeyRound,
  Menu as MenuIcon,
  PanelLeft,
  Search,
  SearchX,
  Settings,
} from "lucide-react";
import { Brand } from "./components/Brand";
import { Button, cn, EmptyState, Input, Skeleton } from "./components/ui";
import { canVisit, labels, useAuth, useSession, errorMessage } from "./auth";
import { Dialog, Drawer, ToastProvider, useToast } from "./components/overlays";
import { destinations, groups } from "./navigation";
import { useHealth } from "./useHealth";

function Sidebar({
  compact,
  online,
  onNavigate,
}: {
  compact: boolean;
  online?: boolean;
  onNavigate?: () => void;
}) {
  const session = useSession();
  return (
    <div className="flex h-full flex-col bg-navy text-white">
      <div
        className={cn(
          "flex min-h-[76px] items-center px-6",
          compact && "justify-center px-0",
        )}
        onClick={onNavigate}
      >
        <Brand compact={compact} />
      </div>
      <nav
        aria-label="Main navigation"
        className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3 [scrollbar-width:thin] [scrollbar-color:#32506b_transparent]"
      >
        {groups
          .map((group) => ({
            ...group,
            links: group.links.filter((link) => canVisit(session, link.path)),
          }))
          .filter((group) => group.links.length)
          .map(({ title, links }) => (
            <div
              key={title}
              className={cn(
                "mt-6 first:mt-3",
                compact &&
                  "mt-3 border-t border-white/10 pt-3 first:mt-0 first:border-t-0 first:pt-0",
              )}
            >
              <h2
                className={
                  compact
                    ? "sr-only"
                    : "mb-2 px-3 text-[10px] font-semibold tracking-[0.14em] text-[#91a8be] uppercase"
                }
              >
                {title}
              </h2>
              <div className="space-y-1">
                {links.map(({ title, path, icon: Icon }) => (
                  <NavLink
                    to={path}
                    key={path}
                    onClick={onNavigate}
                    aria-label={title}
                    title={compact ? title : undefined}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-[#cfdae6] transition-colors hover:bg-white/8 hover:text-white",
                        isActive &&
                          "bg-[#087f79] text-white hover:bg-[#087f79]",
                        compact && "justify-center px-0",
                      )
                    }
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    {!compact && title}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
      </nav>
      <div className="mx-3.5 border-t border-white/10 py-3">
        <Link
          to="/status"
          onClick={onNavigate}
          title="System status"
          aria-label="System status"
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-slate-200 hover:bg-white/10",
            compact && "justify-center px-0",
          )}
        >
          <HeartPulse size={19} />
          {!compact && (
            <>
              System status
              <span
                className={cn(
                  "ml-auto size-2 rounded-full",
                  online === undefined
                    ? "bg-slate-400"
                    : online
                      ? "bg-teal-300"
                      : "bg-amber-400",
                )}
              />
            </>
          )}
        </Link>
      </div>
    </div>
  );
}

function SearchDialog({
  close,
  trigger,
}: {
  close: () => void;
  trigger: HTMLElement | null;
}) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const session = useSession();
  const results = destinations.filter(
    (item) =>
      canVisit(session, item.path) &&
      item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const [index, setIndex] = useState(0);
  return (
    <Dialog
      open
      title="Search pages"
      onClose={close}
      returnFocus={trigger}
      className="max-h-[80dvh] sm:w-[525px]"
    >
      <div className="relative mt-5">
        <Search className="absolute top-3 left-3 text-muted" size={18} />
        <Input
          data-initial-focus
          role="combobox"
          aria-expanded
          aria-controls="matches"
          aria-autocomplete="list"
          aria-activedescendant={results.length ? "page-" + index : undefined}
          aria-label="Search pages"
          className="min-h-11 pl-10"
          placeholder="Find a page…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
            document.getElementById("matches")?.scrollTo(0, 0);
          }}
          onKeyDown={(e) => {
            if (!results.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const next =
                (index + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                results.length;
              setIndex(next);
              document
                .getElementById("page-" + next)
                ?.scrollIntoView({ block: "nearest" });
            }
            if (e.key === "Enter" && results[index]) {
              e.preventDefault();
              close();
              navigate(results[index].path);
            }
          }}
        />
      </div>
      <div
        role="listbox"
        aria-label="Pages"
        id="matches"
        className="mt-3 max-h-[45vh] overflow-y-auto"
      >
        {results.map(({ path, title, icon: Icon }, i) => (
          <button
            key={path}
            id={"page-" + i}
            role="option"
            aria-selected={index === i}
            tabIndex={-1}
            onMouseMove={() => setIndex(i)}
            onClick={() => {
              close();
              navigate(path);
            }}
            className={cn(
              "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium",
              index === i && "bg-teal-50 text-sea",
            )}
          >
            <Icon size={18} />
            {title}
            <ArrowRight size={16} className="ml-auto" />
          </button>
        ))}
      </div>
      {!results.length && (
        <EmptyState
          icon={SearchX}
          title="No matching pages"
          description="Try a different module name."
        />
      )}
    </Dialog>
  );
}
const menuItem =
  "flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium outline-none data-[highlighted]:bg-teal-50 data-[highlighted]:text-sea";
function UserMenu() {
  const session = useSession();
  const { user } = session;
  const { logout } = useAuth();
  const toast = useToast();
  const initials = user.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
  return (
    <Menu.Root>
      <Menu.Trigger className="flex items-center gap-2.5 rounded-lg p-1 text-left hover:bg-slate-50">
        <span className="sr-only">User menu</span>
        <span className="grid size-9 place-items-center rounded-full bg-[#cff1ed] text-[13px] font-bold text-[#11655e]">
          {initials}
        </span>
        <span className="hidden max-w-36 truncate xl:block">
          <span className="block truncate text-sm leading-5 font-semibold">
            {user.name}
          </span>
          <span className="block text-xs text-muted">{labels[user.role]}</span>
        </span>
        <ChevronDown size={16} className="hidden text-muted sm:block" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={10}
          className="popup z-30 w-60 rounded-xl border border-line bg-white p-1.5 shadow-lg"
        >
          <Menu.Label className="px-3 py-2.5 text-sm font-semibold">
            {user.name}
            <span className="mt-1 block text-xs font-normal text-muted">
              {labels[user.role]}
            </span>
          </Menu.Label>
          <Menu.Separator className="my-1 h-px bg-line" />
          {canVisit(session, "/settings") && (
            <Menu.Item asChild>
              <Link to="/settings" className={menuItem}>
                <Settings size={16} />
                Hospital settings
              </Link>
            </Menu.Item>
          )}
          <Menu.Item asChild>
            <Link to="/status" className={menuItem}>
              <HeartPulse size={16} />
              System status
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link to="/change-password" className={menuItem}>
              <KeyRound size={16} />
              Change password
            </Link>
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item
            className={cn(menuItem, "cursor-pointer text-red-700")}
            onSelect={() => void logout().catch((e) => toast(errorMessage(e)))}
          >
            <LogOut size={16} />
            Sign out
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
export function Shell() {
  const [compact, setCompact] = useState(
    () => localStorage.getItem("hims.sidebar") === "compact",
  );
  const [panel, setPanel] = useState<
    "navigation" | "search" | "notifications" | null
  >(null);
  const trigger = useRef<HTMLElement | null>(null);
  const main = useRef<HTMLElement | null>(null);
  const { pathname } = useLocation();
  const { result } = useHealth();
  const title =
    destinations.find((d) => d.path === pathname)?.title ?? "Page not found";
  const close = () => setPanel(null);
  const open = useCallback((name: NonNullable<typeof panel>) => {
    trigger.current = document.activeElement as HTMLElement | null;
    setPanel(name);
  }, []);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector('[role="dialog"],[role="menu"]'))
          open("search");
      }
    };
    const desktop = matchMedia("(min-width: 1024px)");
    const onResize = () =>
      setPanel((value) => (value === "navigation" ? null : value));
    desktop.addEventListener("change", onResize);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("keydown", shortcut);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);
  useEffect(() => {
    close();
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <ToastProvider>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:p-3"
        href="#content"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh">
        <aside
          className={cn(
            "sticky top-0 hidden h-dvh shrink-0 transition-[width] duration-200 lg:block",
            compact ? "w-[76px]" : "w-[244px]",
          )}
        >
          <Sidebar
            compact={compact}
            online={result && result.state === "online"}
          />
        </aside>
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex min-h-16 items-center gap-0.5 min-[380px]:gap-2 border-b border-line bg-white px-3 sm:min-h-[72px] sm:gap-3 sm:px-6 lg:px-7">
            <Button
              className="lg:hidden"
              variant="ghost"
              size="icon"
              aria-label="Open navigation"
              onClick={() => open("navigation")}
            >
              <MenuIcon size={21} />
            </Button>
            <Button
              className="hidden lg:inline-flex"
              variant="ghost"
              size="icon"
              aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!compact}
              onClick={() => {
                setCompact(!compact);
                localStorage.setItem(
                  "hims.sidebar",
                  compact ? "full" : "compact",
                );
              }}
            >
              <PanelLeft size={20} />
            </Button>
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 flex-1 items-center gap-2.5 text-sm"
            >
              <div className="hidden min-w-0 items-center gap-2 text-muted md:flex">
                <Building2 className="shrink-0" size={17} />
                {result ? (
                  <span className="truncate">
                    {result.hospital ?? "Demo workspace"}
                  </span>
                ) : (
                  <Skeleton className="w-32" />
                )}
                <ChevronRight className="shrink-0" size={15} />
              </div>
              <span
                aria-current="page"
                className="truncate font-semibold md:shrink-0"
              >
                {title}
              </span>
            </nav>
            <Button
              variant="ghost"
              aria-keyshortcuts="Control+k Meta+k"
              onClick={() => open("search")}
              className="size-10 p-0 font-normal sm:h-10 sm:w-44 sm:justify-start sm:border sm:border-line sm:bg-slate-50 sm:px-3 xl:w-60"
            >
              <Search size={18} />
              <span className="sr-only sm:not-sr-only sm:text-[13px]">
                Search pages
              </span>
              <kbd className="ml-auto hidden rounded border border-line bg-white px-1.5 py-0.5 font-sans text-[11px] xl:block">
                Ctrl K
              </kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              onClick={() => open("notifications")}
            >
              <Bell size={20} />
            </Button>
            <div className="hidden h-7 w-px bg-line sm:block" />
            <UserMenu />
          </header>
          <main
            id="content"
            ref={main}
            tabIndex={-1}
            className="mx-auto max-w-[1580px] px-4 py-5 focus:outline-none sm:p-6 xl:p-8"
          >
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
            >
              <Outlet />
            </motion.div>
          </main>
        </div>
      </div>
      <Drawer
        title="Navigation"
        hideTitle
        className="w-[min(86vw,280px)] bg-navy p-0"
        open={panel === "navigation"}
        side="left"
        onClose={close}
        returnFocus={trigger.current}
      >
        <Sidebar
          compact={false}
          online={result && result.state === "online"}
          onNavigate={close}
        />
      </Drawer>
      {panel === "search" && (
        <SearchDialog close={close} trigger={trigger.current} />
      )}
      <Dialog
        open={panel === "notifications"}
        title="Notifications"
        onClose={close}
        returnFocus={trigger.current}
      >
        <EmptyState
          icon={BellOff}
          title="No notifications"
          description="Staff alerts are unavailable in this preview."
        />
      </Dialog>
    </ToastProvider>
  );
}

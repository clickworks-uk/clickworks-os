"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  PanelLeftClose,
  PanelLeft,
  Menu,
  X,
  LogOut,
  LayoutDashboard,
  Users,
  CalendarDays,
  Receipt,
  Send,
  Workflow,
  Sparkles,
  BookOpen,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { clsx } from "@/lib/clsx";
import { Wordmark, Mark } from "@/components/Wordmark";
import { isActive, type IconName, type NavGroup } from "@/lib/nav";

/*
  The app shell: a rail down the left, the work in the middle.

  Two separate pieces of state, because they are two different problems. On
  a wide screen the rail is always there and `collapsed` only decides
  whether it shows labels — a preference, so it is remembered. On a narrow
  one there is no room for a rail, so it becomes a drawer and `open` decides
  whether it is showing. That is deliberately not remembered: nobody wants
  to arrive at a page with a menu already covering it.
*/

const ICONS: Record<IconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  contacts: Users,
  bookings: CalendarDays,
  invoices: Receipt,
  outbox: Send,
  automations: Workflow,
  assistant: Sparkles,
  knowledge: BookOpen,
  settings: Settings,
};

const STORAGE_KEY = "clickworks-os-rail";

export function Sidebar({
  groups,
  business,
  isDemo,
  email,
  name,
  pendingApprovals,
  signOut,
}: {
  groups: NavGroup[];
  business: string;
  isDemo: boolean;
  email: string;
  name: string;
  /** Drafts waiting for a person. Shown on the Outbox item. */
  pendingApprovals: number;
  signOut: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);

  // Read the preference after mount: the server has no localStorage, and
  // rendering a different width there would be a hydration mismatch.
  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(STORAGE_KEY) === "collapsed");
    } catch {
      // Private window or blocked site data. The default is fine.
    }
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function toggleCollapsed() {
    setCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "collapsed" : "open");
      } catch {
        // Not remembering it is no reason not to do it.
      }
      return next;
    });
  }

  return (
    <>
      <div className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-line bg-paper px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          className="rounded-lg p-2 text-ink transition-colors hover:bg-paper-soft"
        >
          <Menu className="size-5" />
        </button>
        <Link href="/" aria-label="ClickWorks OS" className="flex items-center gap-2">
          <span className="text-[22px] leading-none">
            <Wordmark alt="" />
          </span>
          <span className="font-retro text-[13px] tracking-tight text-ink-muted">
            OS
          </span>
        </Link>
        {isDemo ? <DemoChip /> : null}
      </div>

      {open ? (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-ink/30 lg:hidden"
        />
      ) : null}

      <nav
        aria-label="ClickWorks OS"
        className={clsx(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-line bg-paper transition-[translate,width] duration-200 ease-(--ease-out-soft)",
          "lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
          collapsed ? "w-[68px]" : "w-[248px]",
        )}
      >
        <div
          className={clsx(
            "flex h-14 shrink-0 items-center border-b border-line",
            collapsed ? "justify-center px-2" : "gap-2 px-4",
          )}
        >
          <Link
            href="/"
            aria-label="ClickWorks OS dashboard"
            className="flex min-w-0 items-center gap-2 rounded-lg"
          >
            {collapsed ? (
              <Mark className="h-[22px]" />
            ) : (
              <>
                <span className="text-[24px] leading-none">
                  <Wordmark alt="" />
                </span>
                <span className="font-retro text-[13px] tracking-tight text-ink-muted">
                  OS
                </span>
              </>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="ml-auto rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-paper-soft lg:hidden"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* The business this rail belongs to, and whether it is demo data. */}
        {!collapsed ? (
          <div className="shrink-0 border-b border-line px-4 py-3">
            <p className="truncate text-[13px] font-medium text-ink">{business}</p>
            {isDemo ? <DemoChip className="mt-1.5" /> : null}
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto px-2.5 py-4">
          {groups.map((group, index) => (
            <div key={group.heading ?? index} className={index > 0 ? "mt-6" : undefined}>
              {group.heading && !collapsed ? (
                <h2 className="px-2.5 pb-1.5 font-retro text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                  {group.heading}
                </h2>
              ) : null}
              {group.heading && collapsed ? (
                <div className="mx-2.5 mb-2 border-t border-line" />
              ) : null}

              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const current = isActive(pathname, item);
                  const Icon = ICONS[item.icon];
                  const badge =
                    item.icon === "outbox" && pendingApprovals > 0
                      ? pendingApprovals
                      : 0;

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={current ? "page" : undefined}
                        title={collapsed ? item.label : undefined}
                        className={clsx(
                          "relative flex items-center rounded-lg text-[14px] transition-colors",
                          collapsed ? "justify-center p-2.5" : "gap-2.5 px-2.5 py-2",
                          current
                            ? "bg-ink text-white"
                            : "text-ink-muted hover:bg-paper-soft hover:text-ink",
                        )}
                      >
                        <Icon className="size-[18px] shrink-0" />
                        {!collapsed ? (
                          <span className="truncate font-retro text-[15px]">
                            {item.label}
                          </span>
                        ) : null}
                        {badge ? (
                          <span
                            className={clsx(
                              "rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white",
                              collapsed
                                ? "absolute -right-0.5 -top-0.5"
                                : "ml-auto",
                            )}
                          >
                            {badge}
                            <span className="sr-only"> waiting for approval</span>
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="shrink-0 border-t border-line p-2.5">
          <Link
            href="/settings/account"
            className={clsx(
              "flex items-center rounded-lg transition-colors hover:bg-paper-soft",
              collapsed ? "justify-center p-2" : "gap-2.5 p-2",
            )}
            title={collapsed ? email : undefined}
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-paper-soft text-[11px] font-semibold text-ink">
              {initialsOf(name || email)}
            </span>
            {!collapsed ? (
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate text-[13px] font-medium text-ink">{name}</span>
                <span className="truncate text-[11px] text-ink-muted">{email}</span>
              </span>
            ) : null}
          </Link>

          <div className={clsx("mt-1 flex", collapsed ? "flex-col gap-1" : "gap-1")}>
            <form action={signOut} className={collapsed ? undefined : "flex-1"}>
              <button
                type="submit"
                title="Sign out"
                className={clsx(
                  "flex w-full items-center rounded-lg text-[13px] text-ink-muted transition-colors hover:bg-paper-soft hover:text-ink",
                  collapsed ? "justify-center p-2" : "gap-2.5 px-2.5 py-2",
                )}
              >
                <LogOut className="size-[18px] shrink-0" />
                {!collapsed ? <span>Sign out</span> : null}
              </button>
            </form>

            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden rounded-lg p-2 text-ink-muted transition-colors hover:bg-paper-soft hover:text-ink lg:block"
            >
              {collapsed ? (
                <PanelLeft className="size-[18px]" />
              ) : (
                <PanelLeftClose className="size-[18px]" />
              )}
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}

/** Demo tenants are badged from the data, not from a line of copy. */
function DemoChip({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn",
        className,
      )}
    >
      Demo data
    </span>
  );
}

function initialsOf(value: string): string {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return value.slice(0, 2).toUpperCase();
}

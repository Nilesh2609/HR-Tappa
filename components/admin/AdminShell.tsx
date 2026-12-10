"use client";

import { useQuery } from "convex/react";
import { BrandMark } from "@/components/BrandMark";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { SignOutButton } from "@clerk/nextjs";
import { LogOut, Menu, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { BrandBar } from "@/components/BrandBar";
import { NotificationBell } from "@/components/NotificationBell";
import { useT, type T } from "@/components/LanguageProvider";
import { cn } from "@/lib/utils";

// Frame for every admin and manager page. Desktop-first (they mostly work at a computer):
// from 1024px a fixed left sidebar with the menu and the content using the rest of the
// width. Smaller screens have the brand bar with a menu button that opens the same menu.
// The current page is a solid maroon block (fill + bold + aria-current), not just colour.
// Admins (the owner) see everything; managers only plan the schedule for now.
type NavLink = { href: string; label: string };
const adminLinks = (t: T): NavLink[] => [
  { href: "/admin", label: t("Dashboard") },
  { href: "/schedule", label: t("Schedule") },
  { href: "/timesheet", label: t("Timesheet") },
  { href: "/admin/employees", label: t("Staff") },
];
const adminSetup = (t: T): NavLink[] => [
  { href: "/admin/sticker", label: t("Places & stickers") },
];
const managerLinks = (t: T): NavLink[] => [
  { href: "/schedule", label: t("Schedule") },
  // Their own hours (the server only ever returns their own shifts).
  { href: "/timesheet", label: t("Timesheet") },
];
// Admins and managers often work shifts too (tap in/out like everyone): their own hours and
// calendar are on the worker page /me.
const myHours = (t: T): NavLink => ({ href: "/me", label: t("My shifts") });
const settingsLink = (t: T): NavLink => ({
  href: "/settings",
  label: t("Settings"),
});

// True inside the shell, so shared pages (My hours, Settings) can leave out their own top bar.
const InAdminShell = createContext(false);
export const useInAdminShell = () => useContext(InAdminShell);

export function AdminShell({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const me = useQuery(api.employees.me);
  const asManager = me?.role === "manager";
  const links = asManager ? managerLinks(t) : adminLinks(t);
  const setup = asManager ? [] : adminSetup(t);
  const roleLabel = {
    admin: t("Admin"),
    manager: t("Manager"),
    worker: t("Worker"),
  };
  const home = asManager ? "/schedule" : "/admin";

  return (
    // data-density: compact sizes on a desk (see the compact block in app/globals.css).
    <InAdminShell.Provider value={true}>
    <div data-density="compact" className="flex min-h-dvh flex-1 flex-col">
      <div className="flex flex-1">
        {/* Desktop: sidebar. */}
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-foreground bg-card lg:flex">
          <div aria-hidden className="h-1.5 bg-brand" />
          <Link
            href={home}
            className="flex min-h-11 items-center gap-2 border-b border-foreground px-3 py-4"
          >
            {/* Sized so the name and "Shift management" each sit on one line in the ~196px
                sidebar (they broke over four lines; Hallmark audit 2026-11-21). */}
            <BrandMark className="size-9" />
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-base font-bold whitespace-nowrap">
                Hotel Muster
              </span>
              <span className="label-mono truncate text-[0.6875rem] whitespace-nowrap text-muted-foreground">
                {t("Shift management")}
              </span>
            </span>
          </Link>
          <nav aria-label="Main" className="flex flex-1 flex-col gap-6 p-3">
            <SideLinks links={links} pathname={pathname} />
            <div className="flex flex-col gap-1">
              <span className="label-mono px-3 text-xs text-muted-foreground">
                {t("You")}
              </span>
              <SideLinks
                links={[myHours(t), settingsLink(t)]}
                pathname={pathname}
              />
            </div>
            {/* Setup sits at the bottom of the menu, just above the name. */}
            {setup.length > 0 && (
              <div className="mt-auto flex flex-col gap-1">
                <span className="label-mono px-3 text-xs text-muted-foreground">
                  {t("Setup")}
                </span>
                <SideLinks links={setup} pathname={pathname} />
              </div>
            )}
          </nav>
          {/* Name and role, with the bell and a sign-out icon on the same line (always visible).
              The bell's list opens to the right, over the page. */}
          <div className="flex items-center gap-1 border-t border-foreground py-3 pr-2 pl-4">
            <div className="flex min-w-0 flex-1 flex-col">
              {me && (
                <>
                  <span className="truncate text-base font-bold">
                    {me.name}
                  </span>
                  <span className="label-mono text-xs text-muted-foreground">
                    {roleLabel[me.role]}
                  </span>
                </>
              )}
            </div>
            <NotificationBell side="right" />
            <SignOutButton>
              <button
                type="button"
                aria-label={t("Sign out")}
                title={t("Sign out")}
                className="inline-flex size-11 shrink-0 items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <LogOut aria-hidden className="size-5" />
              </button>
            </SignOutButton>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Phones and tablets: brand bar + one menu button (hamburger) that opens every
              page, Setup and Sign out (Nilesh 2026-11-17; replaces the boxed tabs). */}
          <PhoneMenu
            home={home}
            links={links}
            setup={setup}
            pathname={pathname}
            name={me?.name}
            role={me ? roleLabel[me.role] : undefined}
          />
          {children}
        </div>
      </div>
    </div>
    </InAdminShell.Provider>
  );
}

function SideLinks({
  links,
  pathname,
}: {
  links: NavLink[];
  pathname: string;
}) {
  return (
    <ul className="flex flex-col">
      {links.map((l) => {
        const current = pathname === l.href;
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex h-11 items-center px-3 text-base hover:bg-muted",
                current &&
                  "bg-brand font-bold text-brand-foreground hover:bg-brand",
              )}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Content area of an admin page: uses the full width, with comfortable side padding that
 * grows on big screens. Long text inside stays readable via `max-w-prose` where needed.
 */
export function AdminPage({ children }: { children: ReactNode }) {
  return (
    <main className="flex w-full flex-1 flex-col gap-8 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      {children}
    </main>
  );
}

/**
 * Below 1024px: the brand bar with one menu button. It opens a panel under the bar (over the
 * page, so nothing jumps) with the same groups as the sidebar: the main pages, "You" (My shifts,
 * Settings), "Setup" (Places & stickers), then the name, role and Sign out. Closes on a link,
 * Escape, a tap outside, or the button again.
 */
function PhoneMenu({
  home,
  links,
  setup,
  pathname,
  name,
  role,
}: {
  home: string;
  links: NavLink[];
  setup: NavLink[];
  pathname: string;
  name?: string;
  role?: string;
}) {
  const t = useT();
  // Open only on the page it was opened on, so going to a new page closes it by itself.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (next: boolean | ((o: boolean) => boolean)) =>
    setOpenOn((typeof next === "function" ? next(open) : next) ? pathname : null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenOn(null);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="relative z-40 lg:hidden">
      <BrandBar href={home} wide>
        {/* The bell sits just left of the menu button (Nilesh 2026-11-23). */}
        <NotificationBell />
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls="phone-menu"
          aria-label={open ? t("Close menu") : t("Menu")}
          title={open ? t("Close menu") : t("Menu")}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "inline-flex size-11 shrink-0 items-center justify-center border border-foreground focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
            open ? "bg-foreground text-background" : "hover:bg-muted",
          )}
        >
          {open ? (
            <X aria-hidden className="size-6" />
          ) : (
            <Menu aria-hidden className="size-6" />
          )}
        </button>
      </BrandBar>
      {open && (
        <>
          {/* Tap outside closes; a light veil shows the page is behind the menu. */}
          <div
            aria-hidden
            onClick={() => setOpen(false)}
            className="absolute inset-x-0 top-full h-dvh bg-foreground/30"
          />
          <div
            ref={panel}
            id="phone-menu"
            className="absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-foreground bg-card"
          >
            <nav aria-label="Main" className="flex flex-col gap-5 px-4 py-4 sm:px-6">
              <MenuLinks links={links} pathname={pathname} onPick={() => setOpen(false)} />
              <div className="flex flex-col gap-1">
                <span className="label-mono px-3 text-xs text-muted-foreground">
                  {t("You")}
                </span>
                <MenuLinks
                  links={[myHours(t), settingsLink(t)]}
                  pathname={pathname}
                  onPick={() => setOpen(false)}
                />
              </div>
              {setup.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className="label-mono px-3 text-xs text-muted-foreground">
                    {t("Setup")}
                  </span>
                  <MenuLinks links={setup} pathname={pathname} onPick={() => setOpen(false)} />
                </div>
              )}
            </nav>
            <div className="flex items-center gap-2 border-t border-foreground px-4 py-3 sm:px-6">
              <div className="flex min-w-0 flex-1 flex-col pl-3">
                {name && <span className="truncate text-base font-bold">{name}</span>}
                {role && (
                  <span className="label-mono text-xs text-muted-foreground">{role}</span>
                )}
              </div>
              <SignOutButton>
                <button
                  type="button"
                  className="inline-flex h-11 shrink-0 items-center gap-2 border border-foreground px-4 text-base hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <LogOut aria-hidden className="size-5" />
                  {t("Sign out")}
                </button>
              </SignOutButton>
            </div>
          </div>
        </>
      )}
    </header>
  );
}

/** Rows of the phone menu: 48px tall, the current page a maroon block (like the sidebar). */
function MenuLinks({
  links,
  pathname,
  onPick,
}: {
  links: NavLink[];
  pathname: string;
  onPick: () => void;
}) {
  return (
    <ul className="flex flex-col">
      {links.map((l) => {
        const current = pathname === l.href;
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              onClick={onPick}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-12 items-center px-3 text-lg focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                current
                  ? "bg-brand font-bold text-brand-foreground"
                  : "hover:bg-muted",
              )}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

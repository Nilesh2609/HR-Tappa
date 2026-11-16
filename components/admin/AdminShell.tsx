"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { SignOutButton } from "@clerk/nextjs";
import { Clock, LogOut, Settings } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { BrandBar } from "@/components/BrandBar";
import { useT, type T } from "@/components/LanguageProvider";
import { cn } from "@/lib/utils";

// Frame for every admin and manager page. Desktop-first (they mostly work at a computer):
// from 1024px a fixed left sidebar with the menu and the content using the rest of the
// width. Smaller screens keep the brand bar with boxed tabs on top.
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
            className="flex min-h-11 items-center gap-3 border-b border-foreground px-4 py-4"
          >
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center bg-brand text-lg font-bold text-brand-foreground"
            >
              HR
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-lg font-bold">Hotel Rennschuh</span>
              <span className="label-mono text-xs text-muted-foreground">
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
          {/* Name and role, with a sign-out icon on the same line (always visible). */}
          <div className="flex items-center gap-2 border-t border-foreground py-3 pr-2 pl-4">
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
          {/* Phones and tablets: brand bar + boxed tabs. */}
          <header className="lg:hidden">
            <BrandBar href={home} wide>
              {/* Not a 5th tab: 4 tabs is what fits a 360px phone. */}
              <Link
                href={myHours(t).href}
                className="label-mono inline-flex h-11 min-w-11 items-center justify-center px-1 text-xs whitespace-nowrap hover:text-brand min-[480px]:px-2 min-[480px]:text-sm min-[480px]:underline min-[480px]:underline-offset-4"
              >
                <Clock aria-hidden className="size-5 min-[480px]:hidden" />
                <span className="max-[479px]:sr-only">{myHours(t).label}</span>
              </Link>
              <Link
                href="/settings"
                aria-label={t("Settings")}
                title={t("Settings")}
                className="inline-flex size-11 shrink-0 items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Settings aria-hidden className="size-5" />
              </Link>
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
            </BrandBar>
            <nav aria-label="Main" className="border-b border-foreground">
              {/* Below 640px the tabs share the width evenly and long words wrap with a
                  hyphen ("Stunden-zettel"), so German labels never get cut off at 360px. */}
              <ul
                className="grid w-full px-4 py-3 sm:flex sm:overflow-x-auto sm:px-6"
                style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}
              >
                {/* Main pages only, so 4 tabs fit a 360px phone (tighter padding below 400px since "Hours" became "Timesheet"); Places & stickers is on the dashboard. */}
                {links.map((l) => {
                  const current = pathname === l.href;
                  return (
                    <li key={l.href} className="-ml-px flex min-w-0 shrink-0 first:ml-0">
                      <Link
                        href={l.href}
                        aria-current={current ? "page" : undefined}
                        className={cn(
                          "relative inline-flex min-h-11 w-full items-center justify-center border border-foreground px-1 py-1 text-center text-sm leading-tight hyphens-auto [overflow-wrap:anywhere] hover:bg-muted focus-visible:z-10 sm:h-11 sm:w-auto sm:px-4 sm:py-0 sm:text-base sm:leading-normal sm:whitespace-nowrap",
                          current &&
                            "border-brand bg-brand font-bold text-brand-foreground hover:bg-brand",
                        )}
                      >
                        {l.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </header>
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

"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SignOutButton } from "@clerk/nextjs";
import { LogOut } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { BrandBar } from "@/components/BrandBar";
import { DemoBar } from "@/components/DemoBar";
import { setDemoView, useDemoView } from "@/lib/demoView";
import { cn } from "@/lib/utils";

// Frame for every admin and manager page. Desktop-first (they mostly work at a computer):
// from 1024px a fixed left sidebar with the menu and the content using the rest of the
// width. Smaller screens keep the brand bar with boxed tabs on top.
// The current page is a solid maroon block (fill + bold + aria-current), not just colour.
// Admins (the owner) see everything; managers only plan the schedule for now.
type NavLink = { href: string; label: string };
const ADMIN_LINKS: NavLink[] = [
  { href: "/admin", label: "Dashboard" },
  { href: "/schedule", label: "Schedule" },
  { href: "/admin/hours", label: "Hours" },
  { href: "/admin/employees", label: "Staff" },
];
const ADMIN_SETUP: NavLink[] = [
  { href: "/admin/sticker", label: "Sticker links" },
];
const MANAGER_LINKS: NavLink[] = [{ href: "/schedule", label: "Schedule" }];
// Admins and managers often work shifts too (tap in/out like everyone): their own hours and
// calendar are on the worker page /me.
const MY_HOURS: NavLink = { href: "/me", label: "My hours" };

const ROLE_LABEL = { admin: "Admin", manager: "Manager", worker: "Worker" };

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const me = useQuery(api.employees.me);
  const demo = useQuery(api.demo.enabled);
  const demoView = useDemoView();
  // In the demo "Manager" view the admin sees exactly the manager's menu.
  const asManager =
    me?.role === "manager" ||
    (demo === true && demoView === "manager" && pathname === "/schedule");
  const links = asManager ? MANAGER_LINKS : ADMIN_LINKS;
  const setup = asManager ? [] : ADMIN_SETUP;
  const home = asManager ? "/schedule" : "/admin";
  // Using the admin menu means leaving the demo "Manager" view.
  const onNavigate = () => !asManager && setDemoView("admin");

  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <div className="flex flex-1">
        {/* Desktop: sidebar. */}
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-foreground bg-card lg:flex">
          <div aria-hidden className="h-1.5 bg-brand" />
          <Link
            href={home}
            onClick={onNavigate}
            className="flex min-h-11 items-center gap-3 border-b border-foreground px-4 py-4"
          >
            <span
              aria-hidden
              className="flex size-10 items-center justify-center bg-brand text-lg font-bold text-brand-foreground"
            >
              HR
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-lg font-bold">HR-Tappa</span>
              <span className="label-mono text-xs text-muted-foreground">
                Hotel Rennschuh
              </span>
            </span>
          </Link>
          <nav aria-label="Main" className="flex flex-1 flex-col gap-6 p-3">
            <SideLinks
              links={links}
              pathname={pathname}
              onNavigate={onNavigate}
            />
            <div className="flex flex-col gap-1">
              <span className="label-mono px-3 text-xs text-muted-foreground">
                You
              </span>
              <SideLinks
                links={[MY_HOURS]}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            </div>
            {/* Setup sits at the bottom of the menu, just above the name. */}
            {setup.length > 0 && (
              <div className="mt-auto flex flex-col gap-1">
                <span className="label-mono px-3 text-xs text-muted-foreground">
                  Setup
                </span>
                <SideLinks
                  links={setup}
                  pathname={pathname}
                  onNavigate={onNavigate}
                />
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
                    {ROLE_LABEL[me.role]}
                  </span>
                </>
              )}
            </div>
            <SignOutButton>
              <button
                type="button"
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex size-11 shrink-0 items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <LogOut aria-hidden className="size-5" />
              </button>
            </SignOutButton>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Test site only. Above the page, not the sidebar, so the sidebar always fits the screen. */}
          <DemoBar />
          {/* Phones and tablets: brand bar + boxed tabs. */}
          <header className="lg:hidden">
            <BrandBar href={home} wide>
              {/* Not a 5th tab: 4 tabs is what fits a 360px phone. */}
              <Link
                href={MY_HOURS.href}
                onClick={onNavigate}
                className="label-mono inline-flex h-11 items-center px-2 text-sm whitespace-nowrap underline underline-offset-4 hover:text-brand"
              >
                {MY_HOURS.label}
              </Link>
              <SignOutButton>
                <button
                  type="button"
                  aria-label="Sign out"
                  title="Sign out"
                  className="inline-flex size-11 shrink-0 items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <LogOut aria-hidden className="size-5" />
                </button>
              </SignOutButton>
            </BrandBar>
            <nav aria-label="Main" className="border-b border-foreground">
              <ul className="flex w-full overflow-x-auto px-4 py-3 sm:px-6">
                {/* Main pages only, so 4 tabs fit a 360px phone; Sticker links is on the dashboard. */}
                {links.map((l) => {
                  const current = pathname === l.href;
                  return (
                    <li key={l.href} className="-ml-px shrink-0 first:ml-0">
                      <Link
                        href={l.href}
                        onClick={onNavigate}
                        aria-current={current ? "page" : undefined}
                        className={cn(
                          "relative inline-flex h-11 items-center border border-foreground px-3 text-base whitespace-nowrap hover:bg-muted focus-visible:z-10 sm:px-4",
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
  );
}

function SideLinks({
  links,
  pathname,
  onNavigate,
}: {
  links: NavLink[];
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <ul className="flex flex-col">
      {links.map((l) => {
        const current = pathname === l.href;
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              onClick={onNavigate}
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

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { cn } from "@/lib/utils";

// Top nav for manager pages.
const LINKS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/hours", label: "Hours" },
  { href: "/admin/employees", label: "Employees" },
];

const linkClass =
  "inline-flex h-11 shrink-0 items-center rounded-lg px-2 whitespace-nowrap sm:px-3 text-base font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

export function AdminNav() {
  const pathname = usePathname();
  return (
    <header className="border-b">
      <nav
        aria-label="Manager"
        className="mx-auto flex w-full max-w-4xl items-center gap-0.5 overflow-x-auto px-1 py-2 sm:gap-1 sm:px-4"
      >
        <span className="mr-1 hidden shrink-0 px-2 text-lg font-bold whitespace-nowrap sm:inline">
          HR-Tappa
        </span>
        {LINKS.map((l) => {
          const current = pathname === l.href;
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={current ? "page" : undefined}
              // Underline as well as colour marks the current page.
              className={cn(
                linkClass,
                current && "bg-muted underline underline-offset-4",
              )}
            >
              {l.label}
            </Link>
          );
        })}
        <SignOutButton>
          <button
            type="button"
            className={cn(linkClass, "ml-auto text-muted-foreground")}
          >
            Sign out
          </button>
        </SignOutButton>
      </nav>
    </header>
  );
}

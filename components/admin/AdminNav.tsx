"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { BrandBar } from "@/components/BrandBar";
import { cn } from "@/lib/utils";

// Top of every manager page: brand row, then boxed tabs. The current tab is a solid maroon
// block (a change of fill and weight, plus aria-current), not just a colour.
const LINKS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/hours", label: "Hours" },
  { href: "/admin/employees", label: "Employees" },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <header>
      <BrandBar href="/admin">
        <SignOutButton>
          <button
            type="button"
            className="inline-flex h-11 items-center px-2 label-mono text-sm underline underline-offset-4 hover:text-brand"
          >
            Sign out
          </button>
        </SignOutButton>
      </BrandBar>
      <nav aria-label="Manager" className="border-b border-foreground">
        <ul className="mx-auto flex w-full max-w-4xl px-4 py-3">
          {LINKS.map((l) => {
            const current = pathname === l.href;
            return (
              <li key={l.href} className="-ml-px first:ml-0">
                <Link
                  href={l.href}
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
  );
}

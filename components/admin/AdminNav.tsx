"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import { BrandBar } from "@/components/BrandBar";
import { DemoBar } from "@/components/DemoBar";
import { setDemoView, useDemoView } from "@/lib/demoView";
import { cn } from "@/lib/utils";

// Top of every admin and manager page: (demo strip), brand row, then boxed tabs. The current
// tab is a solid maroon block (a change of fill and weight, plus aria-current), not just colour.
// Admins (the owner) see everything; managers only plan the rota for now.
const ADMIN_LINKS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/rota", label: "Rota" },
  { href: "/admin/hours", label: "Hours" },
  { href: "/admin/employees", label: "Staff" },
];
const MANAGER_LINKS = [{ href: "/rota", label: "Rota" }];

export function AdminNav() {
  const pathname = usePathname();
  const me = useQuery(api.employees.me);
  const demo = useQuery(api.demo.enabled);
  const demoView = useDemoView();
  // In the demo "Manager" view the admin sees exactly the manager's menu.
  const asManager =
    me?.role === "manager" ||
    (demo === true && demoView === "manager" && pathname === "/rota");
  const links = asManager ? MANAGER_LINKS : ADMIN_LINKS;
  const home = asManager ? "/rota" : "/admin";

  return (
    <header>
      <DemoBar />
      <BrandBar href={home}>
        <SignOutButton>
          <button
            type="button"
            className="inline-flex h-11 items-center px-2 label-mono text-sm underline underline-offset-4 hover:text-brand"
          >
            Sign out
          </button>
        </SignOutButton>
      </BrandBar>
      <nav aria-label="Main" className="border-b border-foreground">
        <ul className="mx-auto flex w-full max-w-4xl px-4 py-3">
          {links.map((l) => {
            const current = pathname === l.href;
            return (
              <li key={l.href} className="-ml-px first:ml-0">
                <Link
                  href={l.href}
                  // Using the admin menu means leaving the demo "Manager" view.
                  onClick={() => !asManager && setDemoView("admin")}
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

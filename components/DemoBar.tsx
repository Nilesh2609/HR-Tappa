"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { setDemoView, useDemoView, type DemoView } from "@/lib/demoView";
import { cn } from "@/lib/utils";

const TABS: { view: DemoView; label: string; href: string }[] = [
  { view: "admin", label: "Admin", href: "/admin" },
  { view: "manager", label: "Manager", href: "/schedule" },
  { view: "worker", label: "Workers", href: "/demo/worker" },
];

/**
 * TEMPORARY demo strip (test site only): lets the admin look at the app as an admin,
 * a manager or a worker. Hidden on the live site: the database decides (`demo.enabled`).
 */
export function DemoBar() {
  const enabled = useQuery(api.demo.enabled);
  const stored = useDemoView();
  const pathname = usePathname();
  // Admin pages are always the admin view; /schedule is shared, so it follows the chosen tab.
  const view: DemoView = pathname.startsWith("/demo/worker")
    ? "worker"
    : pathname.startsWith("/admin")
      ? "admin"
      : stored === "manager"
        ? "manager"
        : "admin";
  if (!enabled) return null;
  return (
    <nav
      aria-label="Demo views"
      className="border-b border-foreground bg-foreground text-background"
    >
      <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 sm:px-6 lg:px-10">
        <span className="label-mono text-xs">Demo · view as</span>
        <ul className="flex">
          {TABS.map((t) => {
            const on = view === t.view;
            return (
              <li key={t.view} className="-ml-px first:ml-0">
                <Link
                  href={t.href}
                  onClick={() => setDemoView(t.view)}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "relative inline-flex h-11 items-center border border-background px-3 text-base focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-background/50 focus-visible:outline-none",
                    on
                      ? "bg-background font-bold text-foreground"
                      : "hover:bg-background/15",
                  )}
                >
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

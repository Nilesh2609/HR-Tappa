"use client";

import { useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";

// Client-side redirect for pages meant for one role. This is for a smooth UI only:
// the real protection is requireEmployee / requireManager inside each Convex function.
export function RoleGate({
  role,
  children,
}: {
  role: "manager" | "employee";
  children: ReactNode;
}) {
  const me = useQuery(api.employees.me);
  const router = useRouter();

  const allowed =
    me != null && me.active && (role === "employee" || me.role === "manager");

  useEffect(() => {
    if (me === undefined || allowed) return; // still loading, or fine
    // Not linked or deactivated → "/" works out where to go. Worker on a manager page → their own page.
    router.replace(me !== null && me.active ? "/me" : "/");
  }, [me, allowed, router]);

  if (!allowed) {
    return (
      <p role="status" className="p-6 text-center text-xl">
        Loading…
      </p>
    );
  }
  return <>{children}</>;
}

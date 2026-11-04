"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";

// Client-side guard for pages meant for one role. This is for a smooth UI only:
// the real protection is requireEmployee / requireManager inside each Convex function.
//
// If the signed-in person isn't linked to an employee yet (first sign-in that started on
// a deep link, not on "/"), it links them here, so they stay on the page they asked for.
export function RoleGate({
  role,
  children,
}: {
  role: "manager" | "employee";
  children: ReactNode;
}) {
  const me = useQuery(api.employees.me);
  const linkMe = useMutation(api.employees.linkMe);
  const router = useRouter();
  const linking = useRef(false);

  const allowed =
    me != null && me.active && (role === "employee" || me.role === "manager");

  useEffect(() => {
    if (me === undefined || allowed) return; // still loading, or fine

    if (me === null) {
      // Not linked yet: link now. On success `me` updates by itself and the page shows.
      if (linking.current) return;
      linking.current = true;
      linkMe()
        .then((r) => {
          if (r.status === "deactivated") router.replace("/not-registered?reason=deactivated");
          else if (r.status === "not_registered") router.replace("/not-registered");
        })
        .catch(() => router.replace("/"));
      return;
    }

    // Linked but deactivated, or a worker on a manager page.
    router.replace(me.active ? "/me" : "/not-registered?reason=deactivated");
  }, [me, allowed, linkMe, router]);

  if (!allowed) {
    return (
      <p role="status" className="p-6 text-center text-xl">
        Loading…
      </p>
    );
  }
  return <>{children}</>;
}

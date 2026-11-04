"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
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
  // Wait until Convex has the sign-in token. Before that, `me` would wrongly come back null
  // (it runs as signed-out) and we'd try to link or redirect too early.
  const { isLoading: authLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.employees.me, isAuthenticated ? {} : "skip");
  const linkMe = useMutation(api.employees.linkMe);
  const router = useRouter();
  const linking = useRef(false);

  const allowed =
    me != null && me.active && (role === "employee" || me.role === "manager");

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      // Signed in with Clerk (proxy.ts checked) but Convex rejected the token. "/" shows the error.
      router.replace("/");
      return;
    }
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
  }, [authLoading, isAuthenticated, me, allowed, linkMe, router]);

  if (!allowed) {
    return (
      <p role="status" className="p-6 text-center text-xl">
        Loading…
      </p>
    );
  }
  return <>{children}</>;
}

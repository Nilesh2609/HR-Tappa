"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { useT } from "@/components/LanguageProvider";

// Client-side guard for pages meant for one role. This is for a smooth UI only:
// the real protection is requireEmployee / requirePlanner / requireAdmin in each Convex function.
//
// role: "admin" = owner pages, "planner" = schedule (managers and admins), "employee" = anyone.
//
// If the signed-in person isn't linked to an employee yet (first sign-in that started on
// a deep link, not on "/"), it links them here, so they stay on the page they asked for.
export function RoleGate({
  role,
  loading,
  children,
}: {
  role: "admin" | "planner" | "employee";
  loading?: ReactNode; // shown while checking (default: a plain "Loading…")
  children: ReactNode;
}) {
  // Wait until Convex has the sign-in token. Before that, `me` would wrongly come back null
  // (it runs as signed-out) and we'd try to link or redirect too early.
  const t = useT();
  const { isLoading: authLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.employees.me, isAuthenticated ? {} : "skip");
  const linkMe = useMutation(api.employees.linkMe);
  const router = useRouter();
  const linking = useRef(false);

  const allowed =
    me != null &&
    me.active &&
    (role === "employee" ||
      me.role === "admin" ||
      (role === "planner" && me.role === "manager"));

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
      // Keep the page they asked for (e.g. the sticker link /tap?t=…), so "Sign in with a
      // different email" on /not-registered can bring them straight back to it.
      const next = encodeURIComponent(
        window.location.pathname + window.location.search,
      );
      linkMe()
        .then((r) => {
          if (r.status === "deactivated")
            router.replace(`/not-registered?reason=deactivated&next=${next}`);
          else if (r.status === "not_registered")
            router.replace(`/not-registered?next=${next}`);
        })
        .catch(() => router.replace("/"));
      return;
    }

    // Linked but deactivated, or on a page for another role: go to their own start page.
    router.replace(
      !me.active
        ? "/not-registered?reason=deactivated"
        : me.role === "manager"
          ? "/schedule"
          : "/me",
    );
  }, [authLoading, isAuthenticated, me, allowed, linkMe, router]);

  if (!allowed) {
    if (loading !== undefined) return <>{loading}</>;
    return (
      <p role="status" className="p-6 text-center text-xl">
        {t("Loading…")}
      </p>
    );
  }
  return <>{children}</>;
}

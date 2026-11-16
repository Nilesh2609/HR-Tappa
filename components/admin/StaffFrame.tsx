"use client";

import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { AdminShell } from "@/components/admin/AdminShell";
import { LoadingBlocks } from "@/components/LoadingBlocks";

/**
 * For pages everyone uses (My hours, Settings): admins and managers see them inside their
 * usual frame, with the sidebar (or the brand bar and tabs on a phone), so the menu never
 * disappears. Workers keep the plain worker screen.
 */
export function StaffFrame({ children }: { children: ReactNode }) {
  const me = useQuery(api.employees.me);
  // Wait for the answer, so the page doesn't appear without the frame and then jump into it.
  if (me === undefined) return <LoadingBlocks rows={3} />;
  if (me !== null && me.active && (me.role === "admin" || me.role === "manager"))
    return <AdminShell>{children}</AdminShell>;
  return <>{children}</>;
}

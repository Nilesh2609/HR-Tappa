import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { RoleGate } from "@/components/RoleGate";

export const metadata: Metadata = { title: "Schedule" };

// The schedule is for planners: managers and admins.
export default function ScheduleLayout({ children }: LayoutProps<"/schedule">) {
  return (
    <RoleGate role="planner">
      <AdminShell>{children}</AdminShell>
    </RoleGate>
  );
}

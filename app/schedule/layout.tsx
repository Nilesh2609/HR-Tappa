import type { Metadata } from "next";
import { getServerT } from "@/lib/i18n/server";
import { AdminShell } from "@/components/admin/AdminShell";
import { RoleGate } from "@/components/RoleGate";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: t("Schedule") };
}

// The schedule is for planners: managers and admins.
export default function ScheduleLayout({ children }: LayoutProps<"/schedule">) {
  return (
    <RoleGate role="planner">
      <AdminShell>{children}</AdminShell>
    </RoleGate>
  );
}

import { AdminShell } from "@/components/admin/AdminShell";
import { RoleGate } from "@/components/RoleGate";

// The rota is for planners: managers and admins.
export default function RotaLayout({ children }: LayoutProps<"/rota">) {
  return (
    <RoleGate role="planner">
      <AdminShell>{children}</AdminShell>
    </RoleGate>
  );
}

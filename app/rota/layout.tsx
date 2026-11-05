import { AdminNav } from "@/components/admin/AdminNav";
import { RoleGate } from "@/components/RoleGate";

// The rota is for planners: managers and admins.
export default function RotaLayout({ children }: LayoutProps<"/rota">) {
  return (
    <RoleGate role="planner">
      <AdminNav />
      {children}
    </RoleGate>
  );
}

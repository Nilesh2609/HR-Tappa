import { AdminShell } from "@/components/admin/AdminShell";
import { RoleGate } from "@/components/RoleGate";

// Every /admin page is for admins (the owner) only, inside the shared admin frame (sidebar on desktop).
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <RoleGate role="admin">
      <AdminShell>{children}</AdminShell>
    </RoleGate>
  );
}

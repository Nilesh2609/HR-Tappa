import { AdminNav } from "@/components/admin/AdminNav";
import { RoleGate } from "@/components/RoleGate";

// Every /admin page is for admins (the owner) only, with the shared nav on top.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <RoleGate role="admin">
      <AdminNav />
      {children}
    </RoleGate>
  );
}

import { AdminNav } from "@/components/admin/AdminNav";
import { RoleGate } from "@/components/RoleGate";

// Every /admin page is for managers only, with the shared nav on top.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <RoleGate role="manager">
      <AdminNav />
      {children}
    </RoleGate>
  );
}

import { RoleGate } from "@/components/RoleGate";

// Every /admin page is for managers only. The Dashboard / Hours / Employees nav comes in a later step.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <RoleGate role="manager">{children}</RoleGate>;
}

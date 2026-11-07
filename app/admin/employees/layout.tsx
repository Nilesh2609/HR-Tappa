import type { Metadata } from "next";

// Browser tab title for this page (the page itself is a client component).
export const metadata: Metadata = { title: "Staff" };

export default function Layout({ children }: LayoutProps<"/admin/employees">) {
  return children;
}

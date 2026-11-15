import type { Metadata } from "next";

// Browser tab title for this page (the page itself is a client component).
export const metadata: Metadata = { title: "Timesheet" };

export default function Layout({ children }: LayoutProps<"/admin/timesheet">) {
  return children;
}

import type { Metadata } from "next";

// Browser tab title for this page (the page itself is a client component).
export const metadata: Metadata = { title: "Hours" };

export default function Layout({ children }: LayoutProps<"/admin/hours">) {
  return children;
}

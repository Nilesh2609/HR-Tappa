import type { Metadata } from "next";

// Browser tab title for this page (the page itself is a client component).
export const metadata: Metadata = { title: "My hours" };

export default function Layout({ children }: LayoutProps<"/me">) {
  return children;
}

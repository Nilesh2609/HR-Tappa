import type { Metadata } from "next";

// Browser tab title for this page (the page itself is a client component).
export const metadata: Metadata = { title: "Places & stickers" };

export default function Layout({ children }: LayoutProps<"/admin/sticker">) {
  return children;
}

import type { Metadata } from "next";
import { getServerT } from "@/lib/i18n/server";

// Browser tab title for this page (the page itself is a client component).
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: t("Places & stickers") };
}

export default function Layout({ children }: LayoutProps<"/admin/sticker">) {
  return children;
}

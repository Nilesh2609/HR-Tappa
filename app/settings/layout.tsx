import type { Metadata } from "next";
import { getServerT } from "@/lib/i18n/server";
import { StaffFrame } from "@/components/admin/StaffFrame";

// Browser tab title for this page (the page itself is a client component), in the reader's language.
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: t("Settings") };
}

export default function Layout({ children }: LayoutProps<"/settings">) {
  return <StaffFrame>{children}</StaffFrame>;
}

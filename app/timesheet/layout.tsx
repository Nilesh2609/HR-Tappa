import type { Metadata } from "next";
import { getServerT } from "@/lib/i18n/server";
import { StaffFrame } from "@/components/admin/StaffFrame";

// Browser tab title for this page (the page itself is a client component), in the reader's language.
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: t("My timesheet") };
}

// Admins and managers keep their frame (sidebar); workers get the plain worker screen.
export default function Layout({ children }: LayoutProps<"/timesheet">) {
  return <StaffFrame>{children}</StaffFrame>;
}

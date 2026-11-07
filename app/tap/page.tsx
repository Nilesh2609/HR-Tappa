import type { Metadata } from "next";
import { RoleGate } from "@/components/RoleGate";
import { TapScreen, TapWaiting } from "@/components/TapScreen";

export const metadata: Metadata = { title: "Clock in or out" };

// The NFC sticker opens https://<domain>/tap?t=<tagToken> (CLAUDE.md §3).
// proxy.ts makes signed-out visitors sign in first and returns them here with the same ?t=.
// RoleGate links a first-time user's account, so the tap still counts on their very first visit.
export default async function TapPage({ searchParams }: PageProps<"/tap">) {
  const { t } = await searchParams;
  const token = typeof t === "string" && t.length > 0 ? t : null;
  return (
    // Same "One moment…" screen while the sign-in is checked as while the tap is sent.
    <RoleGate role="employee" loading={<TapWaiting />}>
      <TapScreen token={token} />
    </RoleGate>
  );
}

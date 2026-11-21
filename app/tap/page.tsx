import type { Metadata } from "next";
import { RoleGate } from "@/components/RoleGate";
import { TapScreen, TapWaiting } from "@/components/TapScreen";
import { getServerT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: t("Clock in or out") };
}

// The NFC sticker opens https://<domain>/tap?t=<tagToken> (CLAUDE.md §3).
// proxy.ts makes signed-out visitors sign in first and returns them here with the same ?t=.
// RoleGate links a first-time user's account, so the tap still counts on their very first visit.
// TapScreen reads ?t= from the address bar itself (not from this page's props) and clears it
// before sending, so a page restored by Back or a reload can never send the same tap again.
export default function TapPage() {
  return (
    // Same "One moment…" screen while the sign-in is checked as while the tap is sent.
    // data-density="large": the tap screen keeps full size on phones (see app/globals.css).
    <div data-density="large" className="contents">
      <RoleGate role="employee" loading={<TapWaiting />}>
        <TapScreen />
      </RoleGate>
    </div>
  );
}

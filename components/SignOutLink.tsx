"use client";

import { SignOutButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/LanguageProvider";

// Big, thumb-friendly sign-out button (min 44px tall), shared by worker and manager screens.
// redirectUrl: where to go after signing out (default: the sign-in page).
export function SignOutLink({
  label,
  redirectUrl,
}: {
  label?: string; // already translated; default "Sign out"
  redirectUrl?: string;
}) {
  const t = useT();
  return (
    <SignOutButton redirectUrl={redirectUrl}>
      <Button variant="outline" className="h-12 px-6 text-base">
        {label ?? t("Sign out")}
      </Button>
    </SignOutButton>
  );
}

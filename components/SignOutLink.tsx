"use client";

import { SignOutButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";

// Big, thumb-friendly sign-out button (min 44px tall), shared by worker and manager screens.
// redirectUrl: where to go after signing out (default: the sign-in page).
export function SignOutLink({
  label = "Sign out",
  redirectUrl,
}: {
  label?: string;
  redirectUrl?: string;
}) {
  return (
    <SignOutButton redirectUrl={redirectUrl}>
      <Button variant="outline" className="h-12 px-6 text-base">
        {label}
      </Button>
    </SignOutButton>
  );
}

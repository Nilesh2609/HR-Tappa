"use client";

import { SignOutButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";

// Big, thumb-friendly sign-out button (min 44px tall), shared by worker and manager screens.
export function SignOutLink({ label = "Sign out" }: { label?: string }) {
  return (
    <SignOutButton>
      <Button variant="outline" className="h-12 px-6 text-base">
        {label}
      </Button>
    </SignOutButton>
  );
}

"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { RoleGate } from "@/components/RoleGate";
import { SignOutLink } from "@/components/SignOutLink";

// Placeholder until step 6 (My hours). Shows who's signed in, to test sign-in and routing.
export default function MePage() {
  return (
    <RoleGate role="employee">
      <MeContent />
    </RoleGate>
  );
}

function MeContent() {
  const me = useQuery(api.employees.me);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-3xl font-bold">Hi {me?.name}</h1>
      <p className="text-lg">Your hours will show here soon.</p>
      <SignOutLink />
    </main>
  );
}

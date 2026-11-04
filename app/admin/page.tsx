"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { SignOutLink } from "@/components/SignOutLink";

// Placeholder until step 7 (who's in now). Shows who's signed in, to test sign-in and routing.
export default function AdminPage() {
  const me = useQuery(api.employees.me);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-3xl font-bold">Manager: {me?.name}</h1>
      <p className="text-lg">The dashboard will show here soon.</p>
      <SignOutLink />
    </main>
  );
}

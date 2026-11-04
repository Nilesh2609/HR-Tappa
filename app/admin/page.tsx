"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

// Placeholder until step 7 (who's in now).
export default function AdminPage() {
  const me = useQuery(api.employees.me);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-bold">Manager: {me?.name}</h1>
      <p className="text-lg">The dashboard will show here soon.</p>
      <Link href="/admin/employees" className="text-lg underline underline-offset-4">
        Manage employees
      </Link>
    </main>
  );
}

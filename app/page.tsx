"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

export default function Home() {
  const ping = useQuery(api.health.ping);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-5xl font-bold tracking-tight">HR-Tappa</h1>
      <p role="status" className="text-xl">
        Convex: {ping ?? "loading…"}
      </p>
    </main>
  );
}

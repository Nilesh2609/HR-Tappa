"use client";

import { useT } from "@/components/LanguageProvider";

// Grey placeholder boxes while data loads. Screen readers hear "Loading…";
// the pulse stops when the device asks for reduced motion (globals.css).
export function LoadingBlocks({ rows = 3 }: { rows?: number }) {
  const t = useT();
  return (
    <div
      role="status"
      className="flex w-full flex-col gap-4 px-4 py-6 sm:px-6 lg:px-10"
    >
      <span className="sr-only">{t("Loading…")}</span>
      <div aria-hidden className="h-9 w-48 animate-pulse bg-muted" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="h-16 animate-pulse bg-muted" />
      ))}
    </div>
  );
}

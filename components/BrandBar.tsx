"use client";

import { useT } from "@/components/LanguageProvider";
import Link from "next/link";
import type { ReactNode } from "react";

// Shared top of every screen: the maroon band, the "HR" block and the hotel's name.
// `children` sit on the right of the same row (e.g. Sign out).
// `wide`: full width (admin pages on smaller screens); otherwise centred like the worker pages.
export function BrandBar({
  href = "/",
  wide = false,
  children,
}: {
  href?: string;
  wide?: boolean;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="border-b border-foreground">
      <div aria-hidden className="h-1.5 bg-brand" />
      <div
        className={`mx-auto flex w-full items-center gap-3 px-4 py-2 ${wide ? "sm:px-6" : "max-w-5xl"}`}
      >
        <Link
          href={href}
          className="flex min-h-11 items-center gap-3 outline-none"
        >
          <span
            aria-hidden
            className="flex size-10 items-center justify-center bg-brand text-lg font-bold text-brand-foreground"
          >
            HR
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-lg font-bold">Hotel Rennschuh</span>
            <span className="label-mono text-xs text-muted-foreground">
              {t("Shift management")}
            </span>
          </span>
        </Link>
        {children && (
          <div className="ml-auto flex items-center">{children}</div>
        )}
      </div>
    </div>
  );
}

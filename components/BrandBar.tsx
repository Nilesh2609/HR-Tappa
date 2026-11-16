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
        className={`mx-auto flex w-full items-center gap-2 px-4 py-2 min-[400px]:gap-3 ${wide ? "sm:px-6" : "max-w-5xl"}`}
      >
        <Link
          href={href}
          className="flex min-h-11 min-w-0 items-center gap-2 outline-none min-[400px]:gap-3"
        >
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center bg-brand text-lg font-bold text-brand-foreground"
          >
            HR
          </span>
          <span className="flex min-w-0 flex-col overflow-hidden leading-tight">
            <span className="text-base font-bold truncate min-[400px]:text-lg">
              Hotel Rennschuh
            </span>
            <span className="label-mono text-[11px] truncate text-muted-foreground min-[400px]:text-xs">
              {t("Shift management")}
            </span>
          </span>
        </Link>
        {children && (
          <div className="ml-auto flex shrink-0 items-center">{children}</div>
        )}
      </div>
    </div>
  );
}

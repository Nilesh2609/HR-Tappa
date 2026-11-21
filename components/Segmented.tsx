"use client";

import { segGroup, segItem } from "@/components/DateNav";
import { cn } from "@/lib/utils";

/**
 * Boxed segmented choice for a calendar toolbar (Week | Month on the Schedule,
 * Week | Month | Custom on the Timesheet): 44px boxes in the DateNav style, the chosen one
 * filled ink and marked with aria-pressed (not colour only).
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  even = false,
}: {
  even?: boolean; // full width, equal parts (dialog fields); otherwise each fits its word
  label: string; // accessible name of the group, e.g. "View"
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className={cn(segGroup, even ? "w-full" : "w-fit shrink-0")}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            segItem,
            "px-2.5 text-sm",
            even && "flex-1",
            value === o.value &&
              "bg-foreground font-bold text-background hover:bg-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

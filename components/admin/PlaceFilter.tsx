"use client";

import { useId } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import { placeColor } from "@/components/admin/StaffStatus";
import { cn } from "@/lib/utils";

export const ALL_PLACES = "all";

/** "all" (no place chosen) or a place id. */
export type PlaceChoice = string;

/**
 * Boxed one-tap choice of place (Gasthaus / Hotel), in the same style as the manager tabs.
 * Tap a place to show only that place; tap it again to show all. The chosen one is filled
 * black and marked with aria-pressed, not colour only.
 *
 * `look="tags"` (Timesheet, 2026-11-15): each place in its own colour tag, like the Plan
 * dialog's Place picker; the chosen one gets an ink outline (inside, so nothing moves) and a
 * tick in a fixed slot.
 */
export function PlaceFilter({
  places,
  value,
  onChange,
  label = "Place",
  allowAll = true,
  look = "boxed",
}: {
  places: { _id: Id<"locations">; name: string }[];
  value: PlaceChoice;
  onChange: (value: PlaceChoice) => void;
  label?: string;
  allowAll?: boolean; // false = always one place (the schedule): tapping the chosen one keeps it
  look?: "boxed" | "tags";
}) {
  const labelId = useId();
  const options = places.map((p) => ({
    value: p._id as string,
    label: p.name,
  }));
  return (
    <div className="grid gap-1">
      <span id={labelId} className="label-mono text-xs">
        {label}
        {allowAll && value !== ALL_PLACES && (
          <span className="text-muted-foreground"> · tap again for all</span>
        )}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        className={cn("flex flex-wrap", look === "tags" && "gap-2")}
      >
        {options.map((o) => {
          const on = value === o.value;
          const toggle = () => onChange(on && allowAll ? ALL_PLACES : o.value);
          if (look === "tags")
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={toggle}
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 border pr-3 pl-2 text-base font-medium whitespace-nowrap focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                  placeColor(o.label),
                  on && "outline-2 outline-offset-[-2px] outline-foreground",
                )}
              >
                <span aria-hidden className="w-4 shrink-0 text-center">
                  {on ? "✓" : ""}
                </span>
                {o.label}
              </button>
            );
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={toggle}
              className={cn(
                "relative -ml-px inline-flex h-11 items-center border border-foreground px-3 text-base whitespace-nowrap first:ml-0 hover:bg-muted focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                on &&
                  "bg-foreground font-bold text-background hover:bg-foreground",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

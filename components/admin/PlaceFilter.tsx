"use client";

import { useId } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";

export const ALL_PLACES = "all";
export const NO_PLACE = "none";

/** "all", "none" (place not set) or a place id. */
export type PlaceChoice = string;

/**
 * Boxed one-tap choice between places (All / Gasthaus / Hotel), in the same style as the
 * manager tabs. The chosen one is filled black and marked with aria-pressed, not colour only.
 */
export function PlaceFilter({
  places,
  value,
  onChange,
  showNotSet = false,
  label = "Place",
}: {
  places: { _id: Id<"locations">; name: string }[];
  value: PlaceChoice;
  onChange: (value: PlaceChoice) => void;
  showNotSet?: boolean;
  label?: string;
}) {
  const labelId = useId();
  const options = [
    { value: ALL_PLACES, label: "All places" },
    ...places.map((p) => ({ value: p._id as string, label: p.name })),
    ...(showNotSet ? [{ value: NO_PLACE, label: "Not set" }] : []),
  ];
  return (
    <div className="grid gap-1">
      <span id={labelId} className="label-mono text-xs">
        {label}
      </span>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o.value)}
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

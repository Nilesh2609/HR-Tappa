"use client";

import { useT } from "@/components/LanguageProvider";
import { useId } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import { placeColor } from "@/components/admin/StaffStatus";
import { segGroup, segItem } from "@/components/DateNav";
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
 *
 * `hideLabel` (calendar toolbars, 2026-11-15): the label is for screen readers only, so the
 * Timesheet and Schedule toolbars fit one row; the "tap again for all" hint moves to the
 * chosen button's tooltip. Tags are tighter there and show the tick only when chosen.
 */
export function PlaceFilter({
  places,
  value,
  onChange,
  label,
  allowAll = true,
  look = "boxed",
  hideLabel = false,
}: {
  places: { _id: Id<"locations">; name: string }[];
  value: PlaceChoice;
  onChange: (value: PlaceChoice) => void;
  label?: string;
  allowAll?: boolean; // false = always one place (the schedule): tapping the chosen one keeps it
  look?: "boxed" | "tags";
  hideLabel?: boolean; // label for screen readers only (compact toolbars)
}) {
  const t = useT();
  const labelId = useId();
  const options = places.map((p) => ({
    value: p._id as string,
    label: p.name,
  }));
  return (
    <div className="grid gap-1">
      <span
        id={labelId}
        className={cn("label-mono text-xs", hideLabel && "sr-only")}
      >
        {label ?? t("Place")}
        {allowAll && value !== ALL_PLACES && (
          <span className="text-muted-foreground">
            {" "}
            · {t("tap again for all")}
          </span>
        )}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        className={cn(
          look === "tags"
            ? cn("flex flex-wrap", hideLabel ? "gap-1.5" : "gap-2")
            : cn(segGroup, "w-fit"),
        )}
      >
        {options.map((o) => {
          const on = value === o.value;
          const toggle = () => onChange(on && allowAll ? ALL_PLACES : o.value);
          const tip =
            hideLabel && on && allowAll ? t("Tap again to show all places") : undefined;
          if (look === "tags")
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                title={tip}
                onClick={toggle}
                className={cn(
                  "inline-flex h-11 items-center border text-base font-medium whitespace-nowrap focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                  hideLabel ? "gap-1 px-2 text-sm" : "gap-1.5 pr-3 pl-2",
                  placeColor(o.label),
                  on && "outline-2 outline-offset-[-2px] outline-foreground",
                )}
              >
                {hideLabel ? (
                  on && (
                    <span aria-hidden className="shrink-0">
                      ✓
                    </span>
                  )
                ) : (
                  <span aria-hidden className="w-4 shrink-0 text-center">
                    {on ? "✓" : ""}
                  </span>
                )}
                {o.label}
              </button>
            );
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              title={tip}
              onClick={toggle}
              className={cn(
                segItem,
                "whitespace-nowrap",
                hideLabel ? "px-2.5 text-sm" : "px-3 text-base",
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

"use client";

import { placeColor } from "@/components/admin/StaffStatus";

/**
 * Choose a place in a dialog (Plan a shift, Add worked shift): an even segmented pair of the
 * places' colour tags. Equal columns, same padding and weight; the tick has its own fixed slot,
 * so choosing a place never moves the word. Selected = ink outline (inside, so no size change)
 * + tick, never colour alone.
 */
export function PlacePicker<T extends string>({
  label,
  places,
  value,
  onChange,
}: {
  label: string;
  places: { _id: T; name: string }[];
  value: T | "";
  onChange: (id: T) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="label-mono mb-2 text-xs">{label}</legend>
      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns: `repeat(${Math.min(places.length, 3)}, minmax(0, 1fr))`,
        }}
      >
        {places.map((x) => {
          const on = x._id === value;
          return (
            <button
              key={x._id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(x._id)}
              className={`inline-flex h-11 min-w-0 items-center gap-2 border px-3 text-base font-medium focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none ${placeColor(x.name)} ${on ? "outline-2 outline-offset-[-2px] outline-foreground" : ""}`}
            >
              <span aria-hidden className="w-4 shrink-0 text-center">
                {on ? "✓" : ""}
              </span>
              <span className="truncate">{x.name}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

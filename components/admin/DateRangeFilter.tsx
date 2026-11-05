"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, monthRange, weekDateKeys } from "@/lib/time";

export type DateRange = { from: string; to: string }; // Berlin date keys "YYYY-MM-DD"

/** Quick ranges relative to today's Berlin date. */
export function presetRanges(
  today: string,
): { label: string; range: DateRange }[] {
  const week = weekDateKeys(today);
  const thisMonth = monthRange(today);
  return [
    { label: "This week", range: { from: week[0], to: week[6] } },
    {
      label: "Last week",
      range: { from: addDays(week[0], -7), to: addDays(week[0], -1) },
    },
    { label: "This month", range: thisMonth },
    { label: "Last month", range: monthRange(addDays(thisMonth.from, -1)) },
  ];
}

/**
 * Quick-pick buttons, plus From / To dates behind "Custom dates" so the filters don't fill
 * a phone screen. Weeks run Monday–Sunday.
 */
export function DateRangeFilter({
  today,
  value,
  onChange,
}: {
  today: string;
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const presets = presetRanges(today);
  const [customOpen, setCustomOpen] = useState(false);
  const isPreset = presets.some(
    (p) => p.range.from === value.from && p.range.to === value.to,
  );
  // A range that isn't one of the quick ones always shows its dates, so it's never hidden.
  const showDates = customOpen || !isPreset;

  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Date range"
      >
        {presets.map((p) => {
          const selected =
            !customOpen &&
            p.range.from === value.from &&
            p.range.to === value.to;
          return (
            <Button
              key={p.label}
              variant={selected ? "default" : "outline"}
              aria-pressed={selected}
              className="h-11 px-4 text-base"
              onClick={() => {
                setCustomOpen(false);
                onChange(p.range);
              }}
            >
              {p.label}
            </Button>
          );
        })}
        <Button
          variant={showDates ? "default" : "outline"}
          aria-pressed={showDates}
          aria-expanded={showDates}
          aria-controls="custom-dates"
          className="h-11 px-4 text-base"
          onClick={() => setCustomOpen(!showDates)}
        >
          Custom dates
        </Button>
      </div>
      {showDates && (
        <div id="custom-dates" className="flex flex-wrap gap-3">
          <div className="grid gap-1">
            <Label htmlFor="range-from">From</Label>
            <Input
              id="range-from"
              type="date"
              className="h-11 w-44 text-base"
              value={value.from}
              max={value.to}
              onChange={(e) =>
                e.target.value && onChange({ ...value, from: e.target.value })
              }
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="range-to">To</Label>
            <Input
              id="range-to"
              type="date"
              className="h-11 w-44 text-base"
              value={value.to}
              min={value.from}
              onChange={(e) =>
                e.target.value && onChange({ ...value, to: e.target.value })
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}

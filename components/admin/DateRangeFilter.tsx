"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

const CUSTOM = "custom";

/**
 * "Period" dropdown (This week, Last week, This month, Last month, Custom dates), like the
 * Employee picker. With "Custom dates", From / To appear right next to it. Renders its parts
 * straight into the parent's row (`contents`), so all filters can sit on one line.
 * Weeks run Monday–Sunday.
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
  const match = presets.find(
    (p) => p.range.from === value.from && p.range.to === value.to,
  );
  // A range that isn't one of the quick ones always shows its dates, so it's never hidden.
  const showDates = customOpen || !match;
  const selected = showDates ? CUSTOM : match!.label;
  const items: Record<string, string> = Object.fromEntries([
    ...presets.map((p) => [p.label, p.label]),
    [CUSTOM, "Custom dates"],
  ]);

  return (
    <div className="contents">
      <div className="grid gap-1">
        <Label htmlFor="range-period" className="label-mono text-xs">
          Period
        </Label>
        <Select
          items={items}
          value={selected}
          onValueChange={(v) => {
            if (v === CUSTOM) return setCustomOpen(true);
            const p = presets.find((x) => x.label === v);
            if (p) {
              setCustomOpen(false);
              onChange(p.range);
            }
          }}
        >
          <SelectTrigger id="range-period" className="h-11 w-44 text-base">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p.label} value={p.label}>
                {p.label}
              </SelectItem>
            ))}
            <SelectItem value={CUSTOM}>Custom dates</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {showDates && (
        <>
          <div className="grid gap-1">
            <Label htmlFor="range-from" className="label-mono text-xs">
              From
            </Label>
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
            <Label htmlFor="range-to" className="label-mono text-xs">
              To
            </Label>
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
        </>
      )}
    </div>
  );
}

"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useT } from "@/components/LanguageProvider";
import {
  addDays,
  formatDateRange,
  formatMonth,
  formatWeekday,
  berlinToUtc,
  monthRange,
  weekDateKeys,
} from "@/lib/time";
import { cn } from "@/lib/utils";

export type DayRange = { from: string; to: string };

/**
 * One range in one control (no dependency): a month grid where you click the first day, then
 * the last day. The chosen range is shown as one line above it ("14 – 20 Nov 2026"). Days in
 * between are filled. Clicking an earlier day second swaps the ends.
 */
export function RangeCalendar({
  value,
  onChange,
}: {
  value: DayRange;
  onChange: (range: DayRange) => void;
}) {
  const t = useT();
  const [monthStart, setMonthStart] = useState(monthRange(value.to).from);
  // After the first click we wait for the last day.
  const [picking, setPicking] = useState(false);
  const month = monthRange(monthStart);
  const days: string[] = [];
  for (let d = weekDateKeys(month.from)[0]; d <= weekDateKeys(month.to)[6]; d = addDays(d, 1)) days.push(d);
  const heads = [t("Mon"), t("Tue"), t("Wed"), t("Thu"), t("Fri"), t("Sat"), t("Sun")];
  const step = (dir: -1 | 1) =>
    setMonthStart(monthRange(dir === -1 ? addDays(month.from, -1) : addDays(month.to, 1)).from);

  function pick(d: string) {
    if (!picking) {
      onChange({ from: d, to: d });
      setPicking(true);
    } else {
      onChange(d < value.from ? { from: d, to: value.from } : { from: value.from, to: d });
      setPicking(false);
    }
  }

  return (
    <div className="grid gap-2">
      <p
        aria-live="polite"
        className="flex min-h-11 items-center border border-foreground px-3 text-base font-semibold tabular-nums"
      >
        {formatDateRange(value.from, value.to, t.locale)}
      </p>
      <p className="text-sm text-muted-foreground">
        {picking ? t("Now choose the last day.") : t("Choose the first day, then the last day.")}
      </p>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label={t("Previous month")}
          className="inline-flex size-10 items-center justify-center border border-border hover:bg-muted"
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
        <span className="text-base font-bold">{formatMonth(month.from, t.locale)}</span>
        <button
          type="button"
          onClick={() => step(1)}
          aria-label={t("Next month")}
          className="inline-flex size-10 items-center justify-center border border-border hover:bg-muted"
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      </div>
      <div>
        <div aria-hidden className="grid grid-cols-7">
          {heads.map((h) => (
            <span key={h} className="thead-band py-1 text-center text-xs">
              {h}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 border-l border-t border-border">
          {days.map((d) => {
            const inMonth = d >= month.from && d <= month.to;
            const edge = d === value.from || d === value.to;
            const inside = d > value.from && d < value.to;
            return (
              <button
                key={d}
                type="button"
                onClick={() => pick(d)}
                aria-pressed={edge}
                aria-label={`${formatWeekday(berlinToUtc(d, "12:00") ?? 0, t.locale)} ${d.slice(8)}.${d.slice(5, 7)}.${d.slice(0, 4)}`}
                className={cn(
                  "h-10 border-r border-b border-border text-sm tabular-nums focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                  !inMonth && "text-muted-foreground/50",
                  inside && "bg-muted",
                  edge ? "bg-foreground font-bold text-background" : "hover:bg-muted",
                )}
              >
                {Number(d.slice(8))}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

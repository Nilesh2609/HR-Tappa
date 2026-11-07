"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import {
  addDays,
  berlinToUtc,
  formatDateKey,
  formatTime,
  formatWeekday,
  monthRange,
  weekDateKeys,
} from "@/lib/time";
import { cn } from "@/lib/utils";

const DAY_HEADS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHOWN_PER_DAY = 5; // more than this → "+3 more"
const dayName = (key: string) => formatWeekday(berlinToUtc(key, "12:00") ?? 0);

/**
 * Month calendar of the schedule for one place: who is planned each day, with start times.
 * Read-only overview; click a day to open its week, where shifts are planned and changed.
 * Phones show how many people are planned per day; names from 768px.
 * With `employeeId`, only that person's shifts here, shown as times instead of names.
 */
export function MonthView({
  monthStart,
  locationId,
  employeeId,
  today,
  onOpenWeek,
}: {
  monthStart: string; // any date in the month
  locationId: Id<"locations">;
  employeeId?: Id<"employees">; // one person only
  today: string;
  onOpenWeek: (date: string) => void;
}) {
  const month = monthRange(monthStart);
  const from = weekDateKeys(month.from)[0];
  const to = weekDateKeys(month.to)[6];
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const all = useQuery(api.rota.month, { from, to, locationId });

  if (all === undefined) return <LoadingBlocks />;
  const plans = employeeId
    ? all.filter((p) => p.employeeId === employeeId)
    : all;

  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden className="grid grid-cols-7">
        {DAY_HEADS.map((h) => (
          <span
            key={h}
            className="label-mono py-1 text-center text-xs text-muted-foreground md:text-left md:pl-1"
          >
            {h}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 border-t border-l border-border">
        {days.map((d) => {
          const inMonth = d >= month.from && d <= month.to;
          const dayPlans = plans.filter((p) => p.date === d);
          const isToday = d === today;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onOpenWeek(d)}
              aria-label={`${dayName(d)} ${formatDateKey(d)}${isToday ? ", today" : ""}: ${dayPlans.length} ${employeeId ? (dayPlans.length === 1 ? "shift" : "shifts") : "planned"}. Open this week`}
              className={cn(
                "flex min-h-16 min-w-0 flex-col items-stretch gap-0.5 border-r border-b border-border p-1 text-left hover:bg-muted focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none md:min-h-32",
                !inMonth && "bg-muted/40 text-muted-foreground",
                isToday && "outline-2 -outline-offset-2 outline-foreground",
              )}
            >
              <span className="flex items-baseline justify-between gap-1">
                <span
                  className={cn("text-sm tabular-nums", isToday && "font-bold")}
                >
                  {Number(d.slice(8))}
                  {isToday && (
                    <span className="label-mono hidden text-xs text-brand md:inline">
                      {" "}
                      Today
                    </span>
                  )}
                </span>
                {dayPlans.length > 0 && (
                  <span className="label-mono text-xs text-muted-foreground">
                    {dayPlans.length}
                  </span>
                )}
              </span>
              {/* Names + start times from tablets on. */}
              <span className="hidden flex-col gap-px md:flex">
                {dayPlans.slice(0, SHOWN_PER_DAY).map((p) => (
                  <span
                    key={p._id}
                    className="truncate text-xs leading-4"
                    title={`${p.name} ${formatTime(p.start)}–${formatTime(p.end)}${p.jobName ? ` · ${p.jobName}` : ""}`}
                  >
                    <span className="tabular-nums text-muted-foreground">
                      {formatTime(p.start)}
                      {employeeId && `–${formatTime(p.end)}`}
                    </span>{" "}
                    {employeeId ? p.jobName : p.name}
                  </span>
                ))}
                {dayPlans.length > SHOWN_PER_DAY && (
                  <span className="label-mono text-xs text-muted-foreground">
                    +{dayPlans.length - SHOWN_PER_DAY} more
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">
        {employeeId
          ? "The number is how many shifts they have that day. Click a day to open its week and plan or change shifts."
          : "The number is how many people are planned that day. Click a day to open its week and plan or change shifts."}
      </p>
    </div>
  );
}

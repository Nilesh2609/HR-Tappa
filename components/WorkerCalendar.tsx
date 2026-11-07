"use client";

import { useQuery } from "convex/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { placeColor } from "@/components/admin/StaffStatus";
import {
  addDays,
  berlinDateKey,
  berlinToUtc,
  formatDate,
  formatDateKey,
  formatDuration,
  formatMonth,
  formatTime,
  formatWeekday,
  monthRange,
  weekDateKeys,
} from "@/lib/time";
import { cn } from "@/lib/utils";

const DAY_HEADS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STALE_OPEN_MS = 12 * 60 * 60 * 1000; // same "forgot to clock out" rule as elsewhere

const dayName = (key: string) => formatWeekday(berlinToUtc(key, "12:00") ?? 0);
const range = (a: number, b: number) => `${formatTime(a)}–${formatTime(b)}`;

/**
 * Month calendar for one worker: planned shifts (from the Schedule) and worked shifts (taps),
 * past and future, plus their next shift. Tap a day for the details. Phone first: the grid is
 * 7 narrow columns with small marks; the details list below says everything in words.
 * `employeeId` = an admin looking at someone (demo "Workers" view); otherwise it's your own.
 */
export function WorkerCalendar({
  now,
  employeeId,
}: {
  now: number;
  employeeId?: Id<"employees">;
}) {
  const today = berlinDateKey(now);
  const [monthStart, setMonthStart] = useState(monthRange(today).from);
  const [selected, setSelected] = useState(today);

  const month = monthRange(monthStart);
  const from = weekDateKeys(month.from)[0];
  const to = weekDateKeys(month.to)[6];
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);

  const mine = useQuery(
    api.rota.myCalendar,
    employeeId ? "skip" : { from, to },
  );
  const theirs = useQuery(
    api.rota.calendarOf,
    employeeId ? { employeeId, from, to } : "skip",
  );
  const data = employeeId ? theirs : mine;

  const goMonth = (step: -1 | 1) => {
    const next = monthRange(
      step === -1 ? addDays(month.from, -1) : addDays(month.to, 1),
    ).from;
    setMonthStart(next);
    setSelected(
      next === monthRange(today).from ? today : next, // keep today selected in this month
    );
  };

  const plannedOn = (d: string) =>
    (data?.planned ?? []).filter((p) => p.date === d);
  const workedOn = (d: string) =>
    (data?.worked ?? []).filter((w) => w.date === d);
  const dayPlans = plannedOn(selected);
  const dayWorked = workedOn(selected);

  return (
    <section
      aria-labelledby="calendar-heading"
      className="flex min-w-0 flex-col gap-3"
    >
      <h2 id="calendar-heading" className="text-xl font-bold">
        My shifts
      </h2>

      {/* The next planned shift, in words. */}
      {data?.next ? (
        <p className="border-l-4 border-foreground bg-card p-3 text-base">
          <span className="label-mono block text-xs text-muted-foreground">
            Next shift
          </span>
          <span className="font-bold">
            {formatWeekday(data.next.start)} {formatDate(data.next.start)} ·{" "}
            {range(data.next.start, data.next.end)}
          </span>
          {(data.next.locationName || data.next.jobName) && (
            <span className="block text-muted-foreground">
              {[data.next.locationName, data.next.jobName]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </p>
      ) : data ? (
        <p className="text-base text-muted-foreground">
          No shifts planned yet. Your manager adds them on the schedule.
        </p>
      ) : null}

      {/* Month navigation */}
      <div className="flex items-center justify-between gap-2 border-t border-foreground pt-2">
        <Button
          variant="outline"
          className="size-11 p-0"
          aria-label="Previous month"
          onClick={() => goMonth(-1)}
        >
          <ChevronLeft aria-hidden className="size-5" />
        </Button>
        <span className="label-mono text-base" aria-live="polite">
          {formatMonth(month.from)}
        </span>
        <Button
          variant="outline"
          className="size-11 p-0"
          aria-label="Next month"
          onClick={() => goMonth(1)}
        >
          <ChevronRight aria-hidden className="size-5" />
        </Button>
      </div>

      {/* The grid: 7 columns, Monday first. */}
      <div>
        <div aria-hidden className="grid grid-cols-7">
          {DAY_HEADS.map((h) => (
            <span
              key={h}
              className="label-mono py-1 text-center text-xs text-muted-foreground"
            >
              {h}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 border-t border-l border-border">
          {days.map((d) => {
            const inMonth = d >= month.from && d <= month.to;
            const plans = plannedOn(d);
            const worked = workedOn(d);
            const isToday = d === today;
            const isSelected = d === selected;
            const label = [
              `${dayName(d)} ${formatDateKey(d)}`,
              isToday ? "today" : null,
              plans.length
                ? `planned ${plans.map((p) => range(p.start, p.end)).join(", ")}`
                : null,
              worked.length ? "worked" : null,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <button
                key={d}
                type="button"
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => setSelected(d)}
                className={cn(
                  "relative flex min-h-14 flex-col items-start gap-0.5 border-r border-b border-border p-1 text-left focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none md:min-h-20",
                  !inMonth && "text-muted-foreground/60",
                  isSelected
                    ? "bg-foreground text-background"
                    : "hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "text-sm tabular-nums",
                    isToday && "font-bold underline underline-offset-4",
                  )}
                >
                  {Number(d.slice(8))}
                </span>
                {/* Planned: a tinted block in the place's colour (start time from tablets on). */}
                {plans.map((p) => (
                  <span
                    key={p._id}
                    aria-hidden
                    className={cn(
                      "label-mono block w-full truncate border px-0.5 text-[0.6rem] leading-4",
                      placeColor(p.locationName ?? ""),
                    )}
                  >
                    <span className="hidden md:inline">
                      {formatTime(p.start)}
                    </span>
                    <span className="md:hidden">&nbsp;</span>
                  </span>
                ))}
                {/* Worked: a solid square. */}
                {worked.length > 0 && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-1.5 right-1 size-2",
                      isSelected ? "bg-background" : "bg-foreground",
                    )}
                  />
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block h-2 w-4 border border-[#C9A35A] bg-[#F3E4C8]"
            />
            Planned (colour = place)
          </span>
          <span className="flex items-center gap-1">
            <span aria-hidden className="inline-block size-2 bg-foreground" />
            Worked
          </span>
        </p>
      </div>

      {/* Details of the chosen day, in words. */}
      <div aria-live="polite" className="border-t border-foreground pt-2">
        <h3 className="label-mono text-sm">
          {dayName(selected)} {formatDateKey(selected)}
          {selected === today && " · Today"}
        </h3>
        {data === undefined ? (
          <p className="py-2 text-base text-muted-foreground">Loading…</p>
        ) : dayPlans.length === 0 && dayWorked.length === 0 ? (
          <p className="py-2 text-base text-muted-foreground">
            {selected < today ? "No shift." : "Nothing planned."}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {/* In time order, so a split day reads naturally: planned 08:00, worked 08:04,
                planned 18:00, worked 18:04. */}
            {[
              ...dayPlans.map((p) => ({
                kind: "plan" as const,
                at: p.start,
                p,
              })),
              ...dayWorked.map((w) => ({
                kind: "work" as const,
                at: w.clockIn,
                w,
              })),
            ]
              .sort((a, b) => a.at - b.at || (a.kind === "plan" ? -1 : 1))
              .map((item) => {
                if (item.kind === "plan") {
                  const p = item.p;
                  return (
                    <li key={p._id} className="flex flex-col py-2">
                      <span className="label-mono text-xs text-muted-foreground">
                        Planned
                      </span>
                      <span className="text-lg font-semibold tabular-nums">
                        {range(p.start, p.end)}
                      </span>
                      {(p.locationName || p.jobName) && (
                        <span className="text-base text-muted-foreground">
                          {[p.locationName, p.jobName]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </li>
                  );
                }
                const w = item.w;
                const open = w.clockOut === undefined;
                const stale = open && now - w.clockIn > STALE_OPEN_MS;
                return (
                  <li key={w._id} className="flex flex-col py-2">
                    <span className="label-mono text-xs text-muted-foreground">
                      Worked
                    </span>
                    <span className="text-lg font-semibold tabular-nums">
                      {formatTime(w.clockIn)} –{" "}
                      {open
                        ? stale
                          ? "not clocked out"
                          : "now"
                        : formatTime(w.clockOut!)}
                      {!open && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · {formatDuration(w.clockOut! - w.clockIn)}
                        </span>
                      )}
                    </span>
                    {w.locationName && (
                      <span className="text-base text-muted-foreground">
                        {w.locationName}
                      </span>
                    )}
                  </li>
                );
              })}
          </ul>
        )}
      </div>
    </section>
  );
}

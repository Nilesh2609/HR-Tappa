"use client";

import { useT, type T } from "@/components/LanguageProvider";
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
import { planBreak, planRange } from "@/lib/plan";
import { useNow } from "@/lib/useNow";
import { planOutcome, unplannedWork, type PlanOutcome } from "@/lib/scheduleStatus";
import { cn } from "@/lib/utils";
import {
  PLAN_OK,
  PLAN_DONE,
  PLAN_MISSED,
  WORKED_UNPLANNED,
  PLAN_REPLAN,
  planFlagText,
  replanLabel,
  shiftFlag,
  type PlanFlag,
} from "@/components/admin/StaffStatus";

const dayHeads = (t: T) => [
  t("Mon"),
  t("Tue"),
  t("Wed"),
  t("Thu"),
  t("Fri"),
  t("Sat"),
  t("Sun"),
];
const SHOWN_PER_DAY = 5; // more than this → "+3 more"
const dayName = (key: string, t: T) =>
  formatWeekday(berlinToUtc(key, "12:00") ?? 0, t.locale);

/**
 * Month calendar of the schedule for one place: who is planned each day, with start times.
 * Read-only overview; click a day to open its week, where shifts are planned and changed.
 * Phones show how many people are planned per day; names from 768px.
 * With `employeeId`, only that person's shifts here, shown as times instead of names.
 * With `employeeIds` (several people ticked), only theirs, shown with names as for everyone.
 */
export function MonthView({
  monthStart,
  locationId,
  employeeId,
  employeeIds,
  today,
  onOpenWeek,
}: {
  monthStart: string; // any date in the month
  locationId: Id<"locations">;
  employeeId?: Id<"employees">; // one person only
  employeeIds?: Id<"employees">[]; // several people (names stay)
  today: string;
  onOpenWeek: (date: string) => void;
}) {
  const t = useT();
  const month = monthRange(monthStart);
  const from = weekDateKeys(month.from)[0];
  const to = weekDateKeys(month.to)[6];
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const data = useQuery(api.rota.month, { from, to, locationId });
  const now = useNow();

  if (data === undefined) return <LoadingBlocks />;
  const keep = (id: Id<"employees">) =>
    employeeId !== undefined
      ? id === employeeId
      : employeeIds === undefined || employeeIds.includes(id);
  const plans = data.plans.filter((p) => keep(p.employeeId));
  // What became of each plan (worked / missed / still ahead), and worked shifts nobody planned.
  const outcomeOf = (p: (typeof plans)[number]): PlanOutcome =>
    now === null
      ? "upcoming"
      : planOutcome(
          p,
          data.worked.filter((w) => w.employeeId === p.employeeId),
          data.plans.filter((q) => q.employeeId === p.employeeId),
          now,
        );
  const unplanned = unplannedWork(data.worked, data.plans).filter(
    (w) => keep(w.employeeId),
  );

  return (
    <div className="flex flex-col gap-2">
      {/* Weekday band + grid in one block, so the band sits right on the grid. */}
      <div>
        <div
          aria-hidden
          className="grid grid-cols-7 border-b border-foreground"
        >
          {dayHeads(t).map((h) => (
            <span
              key={h}
              className="thead-band py-1 text-center text-xs md:text-left md:pl-1"
            >
              {h}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 border-l border-border">
          {days.map((d) => {
            const inMonth = d >= month.from && d <= month.to;
            const dayPlans = plans.filter((p) => p.date === d);
            // Everyone: how many people (a split day is one person). One person: their shifts.
            const count = employeeId
              ? dayPlans.length
              : new Set(dayPlans.map((p) => p.employeeId)).size;
            // Status has no dates, so only today and later are flagged (sick, on vacation…).
            // "Not coming" (marked on the dashboard) shows on any day.
            const flagOf = (p: (typeof dayPlans)[number]): PlanFlag | null => {
              if (p.absenceReason)
                return { label: t("Not coming"), reason: p.absenceReason };
              const label = d >= today ? shiftFlag(p.status, t) : null;
              return label ? { label } : null;
            };
            const flagged = dayPlans.filter((p) => flagOf(p) !== null).length;
            const dayUnplanned = unplanned.filter((w) => w.date === d);
            // One style per plan: orange re-plan, dashed red missed, solid green worked, mint planned.
            const styleOf = (p: (typeof dayPlans)[number], flag: PlanFlag | null) =>
              flag
                ? PLAN_REPLAN
                : outcomeOf(p) === "missed"
                  ? `border-2 ${PLAN_MISSED}`
                  : outcomeOf(p) === "worked"
                    ? PLAN_DONE
                    : PLAN_OK;
            const isToday = d === today;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onOpenWeek(d)}
                aria-label={t(
                  "{day}{today}: {count} {unit}{flagged}. Open this week",
                  {
                    day: `${dayName(d, t)} ${formatDateKey(d)}`,
                    today: isToday ? `, ${t("today")}` : "",
                    count,
                    unit: employeeId
                      ? t.plural(count, "shift", "shifts")
                      : t("staff on"),
                    flagged:
                      flagged > 0
                        ? `, ${t("{n} not available", { n: flagged })}`
                        : "",
                  },
                )}
                className={cn(
                  "flex min-h-16 min-w-0 flex-col items-stretch gap-0.5 border-r border-b border-border p-1 text-left hover:bg-muted focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none md:min-h-32",
                  !inMonth && "bg-muted/40 text-muted-foreground",
                  isToday && "outline-2 -outline-offset-2 outline-foreground",
                )}
              >
                <span className="flex items-baseline justify-between gap-1">
                  <span
                    className={cn(
                      "text-sm tabular-nums",
                      isToday && "font-bold",
                    )}
                  >
                    {Number(d.slice(8))}
                    {isToday && (
                      <span className="label-mono hidden text-xs text-brand md:inline">
                        {" "}
                        {t("Today")}
                      </span>
                    )}
                  </span>
                  {count > 0 && (
                    <span className="label-mono text-xs text-muted-foreground">
                      {count}
                    </span>
                  )}
                </span>
                {/* Phones: one small block per shift in its colour (names are on the week). */}
                <span className="flex flex-wrap gap-0.5 md:hidden">
                  {dayPlans.map((p) => (
                    <span
                      key={p._id}
                      aria-hidden
                      className={cn("block h-2 w-3 border", styleOf(p, flagOf(p)))}
                    />
                  ))}
                  {dayUnplanned.map((w) => (
                    <span key={w._id} aria-hidden className={cn("block h-2 w-3", WORKED_UNPLANNED)} />
                  ))}
                </span>
                {/* Names + start times from tablets on. */}
                <span className="hidden flex-col gap-0.5 md:flex">
                  {dayPlans.slice(0, SHOWN_PER_DAY).map((p) => {
                    const flag = flagOf(p);
                    return (
                      <span
                        key={p._id}
                        className={cn(
                          "flex min-w-0 flex-col border-l-4 px-1 text-xs leading-4",
                          styleOf(p, flag),
                        )}
                        title={`${p.name} ${planRange(p, t)}${planBreak(p, t)}${p.jobName ? ` · ${p.jobName}` : ""}${flag ? ` · ${planFlagText(flag, t)}` : ""}`}
                      >
                        <span className="truncate">
                          <span className="tabular-nums">
                            {formatTime(p.start)}
                            {/* With one person: the whole range; for everyone only the start, plus "–open"
                              when the end isn't fixed. */}
                            {employeeId
                              ? `–${p.openEnd ? t("open") : formatTime(p.end)}`
                              : p.openEnd && `–${t("open")}`}
                          </span>{" "}
                          {employeeId ? p.jobName : p.name}
                        </span>
                        {/* Own line, label first: "NOT COMING · SICK" vs "SICK" stay apart. */}
                        {flag && (
                          <span className="label-mono truncate font-bold">
                            {replanLabel(flag, t)}
                          </span>
                        )}
                        {!flag && outcomeOf(p) === "missed" && (
                          <span className="label-mono truncate font-bold">{t("Missed")}</span>
                        )}
                      </span>
                    );
                  })}
                  {dayUnplanned.map((w) => (
                    <span
                      key={w._id}
                      className={cn("flex min-w-0 flex-col px-1 text-xs leading-4", WORKED_UNPLANNED)}
                    >
                      <span className="truncate">
                        <span className="tabular-nums">{formatTime(w.clockIn)}</span> {w.name}
                      </span>
                      <span className="label-mono truncate font-bold">
                        <span className="sr-only">{t("Worked")} · </span>
                        {t("not planned")}
                      </span>
                    </span>
                  ))}
                  {dayPlans.length > SHOWN_PER_DAY && (
                    <span className="label-mono text-xs text-muted-foreground">
                      {t("+{n} more", { n: dayPlans.length - SHOWN_PER_DAY })}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {employeeId
          ? t(
              "The number is how many shifts they have that day. Click a day to open its week and plan or change shifts.",
            )
          : t(
              "The number is how many staff are on that day. Click a day to open its week and plan or change shifts.",
            )}{" "}
        {t(
          "Light green = planned. Solid green = worked. Dashed red = missed (nobody clocked in). Black outline = worked, not planned. Orange = needs re-planning: the person is sick, on vacation or otherwise not working right now, or the shift is marked “Not coming” (the word is on the shift).",
        )}
      </p>
    </div>
  );
}

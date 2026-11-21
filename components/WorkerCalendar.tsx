"use client";

import { dayBreakdown } from "@/lib/breaks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { DateNav } from "@/components/DateNav";
import { useT } from "@/components/LanguageProvider";
import { PlaceTags, placeColor } from "@/components/admin/StaffStatus";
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
import { nearDayWord, startsIn } from "@/lib/relative";
import type { Translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  calendarDayState,
  planOutcome,
  STALE_OPEN_MS,
  workedFor,
  type DayIssue,
  type PlanLite,
  type WorkedLite,
} from "@/lib/scheduleStatus";
import { Check } from "lucide-react";

const dayName = (key: string, t: Translate) =>
  formatWeekday(berlinToUtc(key, "12:00") ?? 0, t.locale ?? "en");
// "16:00–23:15", or "17:00–open" when the end isn't fixed.
const range = (
  p: { start: number; end: number; openEnd?: boolean },
  t: Translate,
) => `${formatTime(p.start)}–${p.openEnd ? t("open") : formatTime(p.end)}`;

/**
 * The dates the calendar loads for a month: whole weeks, Monday to Sunday. "My hours" asks
 * for the same range for "Next shift", so both share one live query.
 */
export function calendarRange(monthStartKey: string) {
  const month = monthRange(monthStartKey);
  return { from: weekDateKeys(month.from)[0], to: weekDateKeys(month.to)[6] };
}

type Upcoming = FunctionReturnType<typeof api.rota.myCalendar>["upcoming"];

/**
 * "Next shift" in words. Picked here with the page's own clock (refreshed every 30 s), so a
 * shift that has started drops off without waiting for the server.
 */
export function NextShift({
  upcoming,
  now,
}: {
  upcoming: Upcoming | undefined;
  now: number;
}) {
  const t = useT();
  if (upcoming === undefined) return null;
  const next = upcoming.find((p) => p.start > now);
  if (!next) {
    return (
      <p className="text-base text-muted-foreground">
        {t("No shifts planned yet. Your manager adds them on the schedule.")}
      </p>
    );
  }
  // The whole block takes the place's colour (Nilesh 2026-11-17: Hotel blue, Gasthaus purple) so
  // a worker sees at a glance where they work next. The place name is spelled out large, so it
  // never relies on colour alone; no place = the old ruled row on paper.
  const tint = next.locationName ? placeColor(next.locationName) : null;
  return (
    <p
      className={cn(
        "flex flex-col gap-1 text-base",
        // Text in ink (#141414), not the place's dark tint: easier to read (Nilesh 2026-11-17).
        tint ? cn("border-2 px-4 py-3", tint, "text-foreground") : "border-b border-foreground pb-3",
      )}
    >
      <span
        className={cn(
          "label-mono block text-xs",
          tint ? "text-foreground/75" : "text-muted-foreground",
        )}
      >
        {/* Personal words (Nilesh 2026-11-20): "Next shift · in 4h 10m", "Today · 18:00–22:00". */}
        {(() => {
          const soon = startsIn(next.start, now, t);
          return soon ? t("Next shift · {when}", { when: soon }) : t("Next shift");
        })()}
      </span>
      <span className="text-lg leading-tight font-bold tabular-nums">
        {nearDayWord(berlinDateKey(next.start), berlinDateKey(now), t) ??
          `${formatWeekday(next.start, t.locale)} ${formatDate(next.start)}`}{" "}
        · {range(next, t)}
      </span>
      {(next.locationName || next.jobName) && (
        <span className="flex flex-wrap items-baseline gap-x-2">
          {next.locationName && (
            <span className="label-mono text-sm font-bold">
              {next.locationName}
            </span>
          )}
          {next.jobName && (
            <span className={tint ? "" : "text-muted-foreground"}>
              {next.locationName ? "· " : ""}
              {next.jobName}
            </span>
          )}
        </span>
      )}
    </p>
  );
}

type CalendarData = FunctionReturnType<typeof api.rota.myCalendar>;

/** Previous / next month of a month start key. */
export function stepMonth(monthStart: string, step: -1 | 1) {
  const month = monthRange(monthStart);
  return monthRange(step === -1 ? addDays(month.from, -1) : addDays(month.to, 1)).from;
}

/**
 * Month calendar for one worker, one state per day: green ✓ (everything planned was worked),
 * red ! (a missed plan, no clock-out, an unchecked day over 10h), "In" while clocked in, and a
 * bar in the place's colour for a plan still ahead. The chosen day is explained in words below
 * (DayStatus).
 * Controlled: the page owns the month, the chosen day and the data.
 */
export function WorkerCalendar({
  now,
  monthStart,
  onMonthChange,
  selected,
  onSelect,
  data,
}: {
  now: number;
  monthStart: string;
  onMonthChange: (monthStart: string) => void;
  selected: string;
  onSelect: (day: string) => void;
  data: CalendarData | undefined;
}) {
  const t = useT();
  const dayHeads = [
    t("Mon"),
    t("Tue"),
    t("Wed"),
    t("Thu"),
    t("Fri"),
    t("Sat"),
    t("Sun"),
  ];
  const today = berlinDateKey(now);

  const month = monthRange(monthStart);
  const { from, to } = calendarRange(monthStart);
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);

  const goMonth = (step: -1 | 1) => {
    const next = stepMonth(monthStart, step);
    onMonthChange(next);
    onSelect(next === monthRange(today).from ? today : next); // keep today selected in this month
  };

  const plannedOn = (d: string) =>
    (data?.planned ?? []).filter((p) => p.date === d);
  const workedOn = (d: string) =>
    (data?.worked ?? []).filter((w) => w.date === d);
  // The places in this month's plans, for the legend (each with its own colour and name).
  const places = [
    ...new Set((data?.planned ?? []).map((p) => p.locationName ?? "")),
  ].filter(Boolean);
  // Planned shifts in the shown month itself (not the spill-over days of the grid).
  const monthPlans = (data?.planned ?? []).filter(
    (p) => p.date >= month.from && p.date <= month.to,
  ).length;

  return (
    <section
      aria-labelledby="calendar-heading"
      className="flex min-w-0 flex-col gap-3"
    >
      {/* Section heading like the Staff / Schedule groups: MONO CAPS · count. */}
      <h2
        id="calendar-heading"
        className="label-mono flex flex-wrap items-baseline gap-x-2 text-sm"
      >
        <span className="font-bold">{t("Calendar")}</span>
        {data !== undefined && (
          <span className="text-muted-foreground">
            · {t("{n} planned", { n: monthPlans })}
          </span>
        )}
      </h2>

      {/* Month navigation (same control as the Schedule): ‹ month › + Today. */}
      <div>
        <DateNav
          className="w-full"
          unit="month"
          range={formatMonth(month.from, t.locale)}
          onStep={goMonth}
          atToday={month.from === monthRange(today).from}
          onToday={() => {
            onMonthChange(monthRange(today).from);
            onSelect(today);
          }}
        />
      </div>

      {/* The grid: 7 columns, Monday first. One state per day (Nilesh 2026-11-17: the stacked
          plan + worked boxes felt complicated): green ✓ all good, red ! something's off,
          a place-coloured bar for a plan still ahead, nothing for an empty day. */}
      <div>
        <div
          aria-hidden
          className="grid grid-cols-7 border-b border-foreground"
        >
          {dayHeads.map((h) => (
            <span key={h} className="thead-band py-1 text-center text-xs">
              {h}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 border-l border-border">
          {days.map((d) => {
            const inMonth = d >= month.from && d <= month.to;
            const plans = plannedOn(d);
            const worked = workedOn(d);
            const { state, issues, ahead } = dayInfo(data, d, now);
            const isToday = d === today;
            const isSelected = d === selected;
            const stateWords =
              state === "good"
                ? t("all good")
                : state === "off"
                  ? issues.map((i) => issueWord(i, t)).join(", ")
                  : state === "in"
                    ? t("clocked in now")
                    : null;
            const label = [
              `${dayName(d, t)} ${formatDateKey(d)}`,
              isToday ? t("today") : null,
              stateWords,
              ahead.length
                ? t("planned {times}", {
                    times: ahead
                      .map((p) => [range(p, t), p.locationName].filter(Boolean).join(" "))
                      .join(", "),
                  })
                : null,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <button
                key={d}
                type="button"
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => onSelect(d)}
                data-day-state={plans.length || worked.length ? state : undefined}
                className={cn(
                  "relative flex min-h-14 flex-col items-start gap-0.5 border-r border-b border-border p-1 text-left focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none md:min-h-20",
                  state === "good" && DAY_GOOD,
                  state === "off" && DAY_OFF,
                  state !== "good" && state !== "off" && "hover:bg-muted",
                  (state === "good" || state === "off") && "hover:brightness-95",
                  !inMonth && (state === "good" || state === "off" ? "opacity-50" : "text-muted-foreground/60"),
                  isSelected && "outline-2 -outline-offset-2 outline-foreground",
                  isSelected && state !== "good" && state !== "off" && "bg-muted",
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
                {state === "good" && (
                  <Check aria-hidden className="size-5 stroke-[3] md:size-6" />
                )}
                {state === "off" && (
                  <span
                    aria-hidden
                    className="flex size-5 items-center justify-center bg-brand text-sm font-bold text-white md:size-6"
                  >
                    !
                  </span>
                )}
                {state === "in" && (
                  <span
                    aria-hidden
                    className="label-mono bg-brand px-1 text-[0.6rem] leading-4 text-white"
                  >
                    {t("In")}
                  </span>
                )}
                {/* A plan still ahead: a small bar in the place's colour (start time from
                    tablets on; phones show the place's first letter, so colour isn't the only clue). */}
                {ahead.map((p) => (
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
                    <span className="md:hidden">
                      {p.locationName ? (
                        p.locationName.charAt(0).toUpperCase()
                      ) : (
                        <>&nbsp;</>
                      )}
                    </span>
                  </span>
                ))}
              </button>
            );
          })}
        </div>
        {/* Three things to know (Nilesh 2026-11-17). */}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span
              aria-hidden
              className={cn("inline-flex h-4 w-5 items-center justify-center border", DAY_GOOD)}
            >
              <Check className="size-3 stroke-[3]" />
            </span>
            {t("All good")}
          </span>
          <span className="flex items-center gap-1">
            <span
              aria-hidden
              className={cn(
                "inline-flex h-4 w-5 items-center justify-center border text-[0.65rem] font-bold",
                DAY_OFF,
              )}
            >
              !
            </span>
            {t("Something's off (tap the day)")}
          </span>
          {places.length === 0 ? (
            <span className="flex items-center gap-1">
              <span
                aria-hidden
                className="inline-block h-2 w-4 border border-foreground/60"
              />
              {t("Planned")}
            </span>
          ) : (
            places.map((name) => (
              <span key={name} className="flex items-center gap-1">
                <span
                  aria-hidden
                  className={cn(
                    "label-mono inline-flex h-4 w-5 items-center justify-center border text-[0.6rem]",
                    placeColor(name),
                  )}
                >
                  {name.charAt(0).toUpperCase()}
                </span>
                {t("Planned at {place}", { place: name })}
              </span>
            ))
          )}
        </p>
      </div>
    </section>
  );
}

// Day colours: the Schedule's mint for "all good", the faint red of a missed shift (maroon text)
// for "something's off". Always with a ✓ / ! and words in the label, never colour alone.
const DAY_GOOD = "border-(--plan-line) bg-(--plan-tint) text-(--plan-ink)";
const DAY_OFF = "border-brand bg-(--missed-tint) text-(--missed-ink)";

function issueWord(issue: DayIssue, t: Translate): string {
  switch (issue) {
    case "missed":
      return t("missed shift");
    case "no_clock_out":
      return t("no clock-out");
    case "over10":
      return t("over 10 hours");
  }
}

const ME = "me"; // one person's calendar: every plan and shift is theirs
const asPlan = (p: CalendarData["planned"][number]): PlanLite => ({
  _id: p._id,
  employeeId: ME,
  locationId: p.locationId,
  start: p.start,
  end: p.end,
});
const asWorked = (w: CalendarData["worked"][number]): WorkedLite => ({
  _id: w._id,
  employeeId: ME,
  date: w.date,
  locationId: w.locationId,
  clockIn: w.clockIn,
  clockOut: w.clockOut,
  breaks: w.breaks,
  declaredBreakMin: w.declaredBreakMin,
});

/** The day's one state (lib/scheduleStatus.ts) plus the plans still ahead, for the bars. */
function dayInfo(data: CalendarData | undefined, day: string, now: number) {
  const plans = (data?.planned ?? []).filter((p) => p.date === day);
  const worked = (data?.worked ?? []).filter((w) => w.date === day).map(asWorked);
  const lite = plans.map(asPlan);
  const check = data?.dayChecks.find((c) => c.date === day);
  const { state, issues } = calendarDayState(lite, worked, check, now);
  const ahead = plans.filter((p, i) => planOutcome(lite[i], worked, lite, now) === "upcoming");
  return { state, issues, ahead, plans, lite, worked };
}

/**
 * The chosen day in words, under the calendar: each plan with what became of it ("worked
 * 12:59–17:02", "not worked"), worked shifts nobody planned, a missing clock-out and a day over
 * 10 hours. Today to start with.
 */
export function DayStatus({
  day,
  now,
  data,
}: {
  day: string;
  now: number;
  data: CalendarData | undefined;
}) {
  const t = useT();
  const today = berlinDateKey(now);
  const { plans, lite, worked, issues } = dayInfo(data, day, now);
  const shifts = (data?.worked ?? []).filter((w) => w.date === day);
  const byId = new Map(shifts.map((w) => [w._id as string, w]));
  // Paid time per worked shift: breaks and the legal minimum taken off (lib/breaks.ts).
  const breakdown = dayBreakdown(shifts, now);
  const paid = new Map(breakdown.shifts.map((p) => [p.shift._id as string, p.netMs]));
  const finishedMs = dayBreakdown(
    shifts.filter((w) => w.clockOut !== undefined),
    0,
  ).netMs;

  const covered = new Set<string>();
  const planItems = plans.map((p, i) => {
    const outcome = planOutcome(lite[i], worked, lite, now);
    const mine = workedFor(lite[i], worked, lite)
      .map((s) => byId.get(s._id))
      .filter((w) => w !== undefined);
    for (const w of mine) covered.add(w._id);
    return { kind: "plan" as const, at: p.start, p, outcome, mine };
  });
  const items = [
    ...planItems,
    ...shifts
      .filter((w) => !covered.has(w._id))
      .map((w) => ({ kind: "work" as const, at: w.clockIn, w })),
  ].sort((a, b) => a.at - b.at || (a.kind === "plan" ? -1 : 1));

  // One worked shift in words: "Worked 12:59–17:02 · 4h 3m", "Clocked in since 12:59", or the
  // forgotten clock-out in red.
  const shiftLine = (w: (typeof shifts)[number]) => {
    if (w.clockOut === undefined) {
      if (now - w.clockIn > STALE_OPEN_MS)
        return (
          <Problem key={w._id}>
            {t("No clock-out (clocked in {time}). Your manager will fix it.", {
              time: formatTime(w.clockIn),
            })}
          </Problem>
        );
      return (
        <span key={w._id} className="text-base">
          {t("Clocked in since {time}", { time: formatTime(w.clockIn) })}
        </span>
      );
    }
    return (
      <span key={w._id} className="flex items-center gap-1 text-base tabular-nums">
        <Check aria-hidden className="size-4 shrink-0 stroke-[3] text-(--done-tint)" />
        {t("Worked {from}–{to} · {duration}", {
          from: formatTime(w.clockIn),
          to: formatTime(w.clockOut),
          duration: formatDuration(paid.get(w._id) ?? w.clockOut - w.clockIn),
        })}
      </span>
    );
  };

  return (
    <div
      aria-live="polite"
      className="grid grid-cols-[5.5rem_1fr] gap-x-3 border-l-4 border-foreground bg-muted/50 py-2 pl-2"
    >
      <p className="label-mono text-xs">
        {day === today ? (
          <span className="font-bold text-brand">{t("Today")}</span>
        ) : (
          <span className="font-bold">{nearDayWord(day, today, t) ?? dayName(day, t)}</span>
        )}
        <span className="block text-muted-foreground">{formatDateKey(day).slice(0, 5)}</span>
      </p>
      {data === undefined ? (
        <p className="text-base text-muted-foreground">{t("Loading…")}</p>
      ) : items.length === 0 ? (
        <p className="text-base text-muted-foreground">
          {day < today ? t("No shift.") : t("Nothing planned.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            if (item.kind === "plan") {
              const { p, outcome, mine } = item;
              return (
                <li key={p._id} className="flex flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span className="label-mono text-xs">{t("Planned")}</span>
                    {p.locationName && <PlaceTags names={[p.locationName]} />}
                    {p.jobName}
                  </span>
                  <span className="text-base font-semibold tabular-nums">
                    {range(p, t)}
                    {!!p.breakMin && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · {t("{min}m break", { min: p.breakMin })}
                      </span>
                    )}
                  </span>
                  {outcome === "missed" && <Problem>{t("Not worked")}</Problem>}
                  {outcome === "worked" && mine.map(shiftLine)}
                </li>
              );
            }
            const w = item.w;
            return (
              <li key={w._id} className="flex flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span className="label-mono text-xs">{t("Worked, not planned")}</span>
                  {w.locationName && <PlaceTags names={[w.locationName]} />}
                </span>
                {shiftLine(w)}
              </li>
            );
          })}
          {issues.includes("over10") && (
            <li>
              <Problem>
                {t("Over 10 hours ({duration}). Your manager will check it.", {
                  duration: formatDuration(finishedMs),
                })}
              </Problem>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Something's off, in words: a ! in the maroon square, then the sentence. */
function Problem({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-start gap-1.5 text-base font-semibold text-brand">
      <span
        aria-hidden
        className="mt-0.5 flex size-5 shrink-0 items-center justify-center bg-brand text-sm text-white"
      >
        !
      </span>
      <span>{children}</span>
    </span>
  );
}

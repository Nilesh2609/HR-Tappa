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
import type { Translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STALE_OPEN_MS = 12 * 60 * 60 * 1000; // same "forgot to clock out" rule as elsewhere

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
  // The whole block takes the place's colour (Nilesh 2026-11-17: "make the whole tab green" so
  // a worker sees at a glance where they work next). The place name is spelled out large, so it
  // never relies on colour alone; no place = the old ruled row on paper.
  const tint = next.locationName ? placeColor(next.locationName) : null;
  return (
    <p
      className={cn(
        "flex flex-col gap-1 text-base",
        tint ? cn("border-2 px-4 py-3", tint) : "border-b border-foreground pb-3",
      )}
    >
      <span
        className={cn(
          "label-mono block text-xs",
          tint ? "opacity-80" : "text-muted-foreground",
        )}
      >
        {t("Next shift")}
      </span>
      <span className="text-lg leading-tight font-bold tabular-nums">
        {formatWeekday(next.start, t.locale)} {formatDate(next.start)} ·{" "}
        {range(next, t)}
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
 * Month calendar for one worker: planned shifts (from the Schedule, in the place's colour) and
 * worked shifts (a solid ink block with a tick), past and future. The chosen day (today to
 * start with) is shown in words in the first row of the shifts table below, not here.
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

      {/* The grid: 7 columns, Monday first. */}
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
            const isToday = d === today;
            const isSelected = d === selected;
            const label = [
              `${dayName(d, t)} ${formatDateKey(d)}`,
              isToday ? t("today") : null,
              plans.length
                ? t("planned {times}", {
                    times: plans.map((p) => range(p, t)).join(", "),
                  })
                : null,
              worked.length ? t("worked") : null,
              !worked.length && plans.length && d < today ? t("not worked") : null,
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
                className={cn(
                  "relative flex min-h-14 flex-col items-start gap-0.5 border-r border-b border-border p-1 text-left focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none md:min-h-20",
                  !inMonth && "text-muted-foreground/60",
                  isSelected
                    ? "bg-muted outline-2 -outline-offset-2 outline-foreground"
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
                      // Planned in the past and nobody clocked in: dashed, so it reads "not worked".
                      d < today && worked.length === 0 && "border-dashed opacity-70",
                    )}
                  >
                    <span className="hidden md:inline">
                      {formatTime(p.start)}
                    </span>
                    {/* Phones: the place's first letter, so colour isn't the only clue. */}
                    <span className="md:hidden">
                      {p.locationName ? (
                        p.locationName.charAt(0).toUpperCase()
                      ) : (
                        <>&nbsp;</>
                      )}
                    </span>
                  </span>
                ))}
                {/* Worked: a solid ink block with a tick (not the old tiny square, which clashed
                    with the selected day). Start time from tablets on. */}
                {worked.map((w) => (
                  <span
                    key={w._id}
                    aria-hidden
                    className="label-mono block w-full truncate bg-foreground px-0.5 text-[0.6rem] leading-4 text-background"
                  >
                    ✓<span className="hidden md:inline"> {formatTime(w.clockIn)}</span>
                  </span>
                ))}
              </button>
            );
          })}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {places.length === 0 ? (
            <span className="flex items-center gap-1">
              <span
                aria-hidden
                className="inline-block h-2 w-4 border border-[#B5693F] bg-[#EFD5C2]"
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
          <span className="flex items-center gap-1">
            <span
              aria-hidden
              className="label-mono inline-flex h-4 w-5 items-center justify-center bg-foreground text-[0.6rem] text-background"
            >
              ✓
            </span>
            {t("Worked")}
          </span>
          <span className="flex items-center gap-1">
            <span
              aria-hidden
              className="inline-block h-4 w-5 border border-dashed border-foreground/60"
            />
            {t("Planned, not worked")}
          </span>
        </p>
      </div>

    </section>
  );
}

/**
 * The chosen day in words, as the first row of the shifts table: what is planned, what was
 * worked, or that there is nothing. Today to start with.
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
  const plans = (data?.planned ?? []).filter((p) => p.date === day);
  const worked = (data?.worked ?? []).filter((w) => w.date === day);
  // Paid time per worked shift: breaks and the legal minimum taken off (lib/breaks.ts).
  const paid = new Map(dayBreakdown(worked, now).shifts.map((p) => [p.shift._id, p]));
  const items = [
    ...plans.map((p) => ({ kind: "plan" as const, at: p.start, p })),
    ...worked.map((w) => ({ kind: "work" as const, at: w.clockIn, w })),
  ].sort((a, b) => a.at - b.at || (a.kind === "plan" ? -1 : 1));
  return (
    <div
      aria-live="polite"
      className="grid grid-cols-[5.5rem_1fr] gap-x-3 border-l-4 border-foreground bg-muted/50 py-2 pl-2"
    >
      <p className="label-mono text-xs">
        {day === today ? (
          <span className="font-bold text-brand">{t("Today")}</span>
        ) : (
          <span className="font-bold">{dayName(day, t)}</span>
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
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            if (item.kind === "plan") {
              const p = item.p;
              return (
                <li key={p._id} className="flex flex-col">
                  <span className="label-mono text-xs text-muted-foreground">
                    {day < today && worked.length === 0
                      ? t("Planned, not worked")
                      : t("Planned")}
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
                  {(p.locationName || p.jobName) && (
                    <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      {p.locationName && <PlaceTags names={[p.locationName]} />}
                      {p.jobName}
                    </span>
                  )}
                </li>
              );
            }
            const w = item.w;
            const open = w.clockOut === undefined;
            const stale = open && now - w.clockIn > STALE_OPEN_MS;
            return (
              <li key={w._id} className="flex flex-col">
                <span className="label-mono text-xs text-muted-foreground">
                  {t("Worked")}
                </span>
                <span className="text-base font-semibold tabular-nums">
                  {formatTime(w.clockIn)} –{" "}
                  {open ? (stale ? t("not clocked out") : t("now")) : formatTime(w.clockOut!)}
                  {!open && (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {formatDuration(paid.get(w._id)?.netMs ?? w.clockOut! - w.clockIn)}
                    </span>
                  )}
                </span>
                {w.locationName && <PlaceTags names={[w.locationName]} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

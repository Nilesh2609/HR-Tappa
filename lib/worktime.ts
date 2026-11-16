// The daily working-time limit (German Working Hours Act, ArbZG §3: max. 10 hours a day).
// Shared by the app and Convex. HR-Tappa never cuts a shift at the limit (the real time must
// be recorded); a day over the limit is flagged and an admin confirms it with a reason.
// The day total is working time: breaks come off first (lib/breaks.ts, 2026-11-15).

import { english, type Translate } from "./i18n";
import {
  berlinDateKey,
  formatDate,
  formatDuration,
  formatTime,
  formatWeekday,
} from "./time";

export const DAILY_LIMIT_MS = 10 * 60 * 60 * 1000;
/** From this much worked today, the dashboard and the worker get a heads-up. */
export const DAILY_WARN_MS = 9.5 * 60 * 60 * 1000;
/** Same "forgot to clock out" rule as everywhere else (rule 9). */
const STALE_OPEN_MS = 12 * 60 * 60 * 1000;

type Timed = { clockIn: number; clockOut?: number };

/** Worked time of one shift; a running shift counts up to `now`, a forgotten one counts 0. */
export function workedMs(s: Timed, now: number): number {
  if (s.clockOut !== undefined) return s.clockOut - s.clockIn;
  return now - s.clockIn <= STALE_OPEN_MS ? Math.max(0, now - s.clockIn) : 0;
}

/** Total of several shifts of one person on one day (they belong to the day they started). */
export function dayTotalMs(shifts: Timed[], now: number): number {
  return shifts.reduce((sum, s) => sum + workedMs(s, now), 0);
}

/**
 * How to name a person's day (rule 3: the day is the Berlin date the first shift started):
 * "today", or "on Sat 07.11.2026" for a day that began yesterday and is still running after
 * midnight (a night shift). `onDayMs` = any moment on that day, e.g. a shift's clock-in.
 */
export function dayWords(
  onDayMs: number,
  now: number,
  t: Translate = english,
): string {
  return berlinDateKey(onDayMs) === berlinDateKey(now)
    ? t("today")
    : t("on {day}", {
        day: `${formatWeekday(onDayMs, t.locale ?? "en")} ${formatDate(onDayMs)}`,
      });
}

/** "23:15" for a time today, "Sat 23:15" for one on another day. */
export function timeWords(ms: number, now: number, t: Translate = english): string {
  return berlinDateKey(ms) === berlinDateKey(now)
    ? formatTime(ms)
    : `${formatWeekday(ms, t.locale ?? "en")} ${formatTime(ms)}`;
}

/**
 * The worker's own 10-hour note, worded the same on the tap screen and in "My hours":
 * "Today so far: 7h 0m. You can work 3h 0m more today (10-hour limit)." or, over the limit,
 * "You've already worked 10h 20m today, over the 10-hour limit. Your manager will check it."
 * `day` is "today" or, after midnight on a night shift, "on Sat 07.11.2026" (see dayWords).
 */
export function dailyLimitNote(
  dayMs: number,
  day?: string,
  t: Translate = english,
): string {
  const today = t("today");
  const when = day ?? today;
  if (dayMs > DAILY_LIMIT_MS) {
    return t(
      "You've already worked {worked} {day}, over the 10-hour limit. Your manager will check it.",
      { worked: formatDuration(dayMs), day: when },
    );
  }
  const left = formatDuration(DAILY_LIMIT_MS - dayMs);
  return when === today
    ? t("Today so far: {worked}. You can work {left} more today (10-hour limit).", {
        worked: formatDuration(dayMs),
        left,
      })
    : t("So far {day}: {worked}. You can work {left} more (10-hour limit).", {
        day: when,
        worked: formatDuration(dayMs),
        left,
      });
}

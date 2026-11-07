// The daily working-time limit (German Working Hours Act, ArbZG §3: max. 10 hours a day).
// Shared by the app and Convex. HR-Tappa never cuts a shift at the limit (the real time must
// be recorded); a day over the limit is flagged and an admin confirms it with a reason.
// Breaks aren't recorded yet, so the tapped time counts as working time.

import { formatDuration } from "./time";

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
 * The worker's own 10-hour note, worded the same on the tap screen and in "My hours":
 * "Today so far: 7h 0m. You can work 3h 0m more today (10-hour limit)." or, over the limit,
 * "You've already worked 10h 20m today, over the 10-hour limit. Your manager will check it."
 */
export function dailyLimitNote(todayMs: number): string {
  return todayMs > DAILY_LIMIT_MS
    ? `You've already worked ${formatDuration(todayMs)} today, over the 10-hour limit. Your manager will check it.`
    : `Today so far: ${formatDuration(todayMs)}. You can work ${formatDuration(DAILY_LIMIT_MS - todayMs)} more today (10-hour limit).`;
}

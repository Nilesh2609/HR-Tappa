// Display helpers. Times are stored as UTC milliseconds and always shown in Berlin time
// (CLAUDE.md rule 2). Intl handles summer/winter time, so there's no manual offset maths here.

import { english, type Translate } from "./i18n";

const TIME_ZONE = "Europe/Berlin";

/** The languages dates can be worded in (words only: numbers stay dd.MM.yyyy and HH:mm). */
export type DisplayLocale = "en" | "de";
const INTL_LOCALE: Record<DisplayLocale, string> = { en: "en-GB", de: "de-DE" };

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** "08:02" */
export function formatTime(ms: number): string {
  return timeFormat.format(ms);
}

/** "05.11.2026" */
export function formatDate(ms: number): string {
  return dateFormat.format(ms);
}

/** "8h 29m" (whole minutes, rounded down). */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

// ---- Calendar helpers (Berlin dates) ----
// A shift belongs to the Berlin date it started (rule 3). Dates are handled as "YYYY-MM-DD"
// keys; stepping between calendar days uses Date.UTC on the key's numbers, which is pure
// calendar arithmetic (no time zones involved).

const keyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const weekdayFormats: Record<DisplayLocale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, weekday: "short" }),
  de: new Intl.DateTimeFormat("de-DE", { timeZone: TIME_ZONE, weekday: "short" }),
};

/** Berlin calendar date of a moment, as "2026-11-05". */
export function berlinDateKey(ms: number): string {
  return keyFormat.format(ms); // en-CA formats as YYYY-MM-DD
}

/** "Thu", or "Do" in German (without the full stop Intl adds, to match "Thu"). */
export function formatWeekday(ms: number, locale: DisplayLocale = "en"): string {
  return weekdayFormats[locale].format(ms).replace(/\.$/, "");
}

/** Is this a "YYYY-MM-DD" date key? */
export function isDateKey(key: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(key) && utcDateToKey(keyToUtcNoon(key)) === key
  );
}

function keyToUtcNoon(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)); // noon avoids any edge at midnight
}

function utcDateToKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The 7 date keys (Monday → Sunday) of the week containing `key`. */
export function weekDateKeys(key: string): string[] {
  const date = keyToUtcNoon(key);
  const mondayOffset = (date.getUTCDay() + 6) % 7; // Mon = 0 … Sun = 6
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(date);
    day.setUTCDate(date.getUTCDate() - mondayOffset + i);
    return utcDateToKey(day);
  });
}

/** "2026-11" from "2026-11-05" */
export function monthKey(key: string): string {
  return key.slice(0, 7);
}

/** "November 2026" from "2026-11-05" ("November 2026" / "März 2026" in German). */
export function formatMonth(key: string, locale: DisplayLocale = "en"): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(keyToUtcNoon(key));
}

/** The date key `days` calendar days after `key` (negative = before). */
export function addDays(key: string, days: number): string {
  const date = keyToUtcNoon(key);
  date.setUTCDate(date.getUTCDate() + days);
  return utcDateToKey(date);
}

/** Whole calendar days from `from` to `to` (same day = 0). */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (keyToUtcNoon(to).getTime() - keyToUtcNoon(from).getTime()) / 86_400_000,
  );
}

/** "05.11.2026" from "2026-11-05" */
export function formatDateKey(key: string): string {
  const [y, m, d] = key.split("-");
  return `${d}.${m}.${y}`;
}

/**
 * A date range in the app's dd.MM.yyyy style, without repeating what both ends share:
 * "09.–15.11.2026", "30.11.–06.12.2026", "29.12.2026–04.01.2027"; one day = "09.11.2026".
 */
export function formatDateRange(
  from: string,
  to: string,
  locale: DisplayLocale = "en",
): string {
  // Plain words for the toolbar (Nilesh, 2026-11-15): "9 – 15 Nov 2026",
  // "30 Nov – 6 Dec 2026", "29 Dec 2025 – 4 Jan 2026". Elsewhere dates stay dd.MM.yyyy.
  // German writes the day with a full stop: "9. – 15. Nov 2026".
  const day = (key: string) =>
    `${Number(key.slice(8))}${locale === "de" ? "." : ""}`;
  const month = (key: string) => shortMonth(key, locale);
  const end = `${day(to)} ${month(to)} ${to.slice(0, 4)}`;
  if (from === to) return end;
  if (from.slice(0, 4) !== to.slice(0, 4))
    return `${day(from)} ${month(from)} ${from.slice(0, 4)} – ${end}`;
  if (from.slice(5, 7) !== to.slice(5, 7))
    return `${day(from)} ${month(from)} – ${end}`;
  return `${day(from)} – ${end}`;
}

/** "Nov" for a date key (from Intl; German "Nov", without Intl's full stop). */
function shortMonth(key: string, locale: DisplayLocale): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    month: "short",
    timeZone: TIME_ZONE,
  })
    .format(keyToUtcNoon(key))
    .replace(/\.$/, "");
}

/**
 * Where a shown week is, in words, from the Monday of this week: "This week", "Next week",
 * "In 2 weeks", "Last week", "3 weeks ago". Both keys are Mondays. Used by the Schedule and
 * the Timesheet header.
 */
export function relativeWeekLabel(
  thisWeek: string,
  shownWeek: string,
  t: Translate = english,
): string {
  const n = Math.round(daysBetween(thisWeek, shownWeek) / 7);
  if (n === 0) return t("This week");
  if (n === 1) return t("Next week");
  if (n === -1) return t("Last week");
  return n > 1 ? t("In {n} weeks", { n }) : t("{n} weeks ago", { n: -n });
}

/** The same for months (any day of each month): "This month", "Next month", "2 months ago". */
export function relativeMonthLabel(
  thisMonth: string,
  shownMonth: string,
  t: Translate = english,
): string {
  const n =
    (Number(shownMonth.slice(0, 4)) - Number(thisMonth.slice(0, 4))) * 12 +
    Number(shownMonth.slice(5, 7)) -
    Number(thisMonth.slice(5, 7));
  if (n === 0) return t("This month");
  if (n === 1) return t("Next month");
  if (n === -1) return t("Last month");
  return n > 1 ? t("In {n} months", { n }) : t("{n} months ago", { n: -n });
}

/**
 * The Timesheet's period in words: "This pay period", "Last pay period", "3 pay periods ago".
 * Not "This month": My shifts uses that for the calendar month, so the two totals would share a
 * label and disagree (Hallmark audit 2026-11-21). Keys are the months the periods end in.
 */
export function relativePayPeriodLabel(
  thisMonth: string,
  shownMonth: string,
  t: Translate = english,
): string {
  const n =
    (Number(shownMonth.slice(0, 4)) - Number(thisMonth.slice(0, 4))) * 12 +
    Number(shownMonth.slice(5, 7)) -
    Number(thisMonth.slice(5, 7));
  if (n === 0) return t("This pay period");
  if (n === 1) return t("Next pay period");
  if (n === -1) return t("Last pay period");
  return n > 1
    ? t("In {n} pay periods", { n })
    : t("{n} pay periods ago", { n: -n });
}

/** First and last date key of the month containing `key`. */
export function monthRange(key: string): { from: string; to: string } {
  const from = `${monthKey(key)}-01`;
  const nextMonthFirst = `${monthKey(addDays(from, 31))}-01`;
  return { from, to: addDays(nextMonthFirst, -1) };
}

/** The Timesheet runs from the 21st to the 20th (pay period), not from the 1st to the 31st. */
export const PAY_PERIOD_LAST_DAY = 20;

/**
 * The pay period that ENDS in the month of `monthStartKey` ("YYYY-MM-01"): the 21st of the
 * month before up to the 20th of this month (e.g. 21.10.–20.11. for November).
 */
export function payPeriodEndingIn(monthStartKey: string): { from: string; to: string } {
  const m = monthRange(monthStartKey);
  const prev = monthRange(addDays(m.from, -1));
  const day = String(PAY_PERIOD_LAST_DAY).padStart(2, "0");
  return { from: addDays(`${prev.from.slice(0, 7)}-${day}`, 1), to: `${m.from.slice(0, 7)}-${day}` };
}

/** The month (first day) in which the pay period containing `dateKey` ends. */
export function payPeriodMonthOf(dateKey: string): string {
  const m = monthRange(dateKey);
  return Number(dateKey.slice(8)) <= PAY_PERIOD_LAST_DAY
    ? m.from
    : monthRange(addDays(m.to, 1)).from;
}

/**
 * A UTC-millisecond window that surely contains every moment of the Berlin dates
 * from..to (Berlin is never more than a day away from UTC). Callers filter the
 * results with berlinDateKey, so no time-zone offset maths is needed.
 */
export function utcWindowForDates(
  from: string,
  to: string,
): { start: number; end: number } {
  return {
    start: keyToUtcNoon(addDays(from, -1)).getTime(),
    end: keyToUtcNoon(addDays(to, 1)).getTime(),
  };
}

const wallClockFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Berlin wall-clock time of a moment, as if it were UTC (for the conversion below). */
function berlinWallAsUtc(ms: number): number {
  const p = Object.fromEntries(
    wallClockFormat.formatToParts(ms).map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
}

/** Is this an "HH:mm" time? */
export function isTimeString(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

/**
 * Every UTC moment that reads as this Berlin date + "HH:mm", earliest first:
 * none (the hour skipped when clocks go forward in March, or invalid input), one (normal),
 * or two (the hour repeated when clocks go back in October: first summer time, then winter
 * time). Berlin's offset a day before and a day after comes from Intl, so there are no
 * hard-coded offsets; each candidate is checked against Intl again.
 */
export function berlinToUtcOptions(date: string, time: string): number[] {
  if (!isDateKey(date) || !isTimeString(time)) return [];
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const target = Date.UTC(y, m - 1, d, hh, mm);
  const offsets = [target - 86_400_000, target + 86_400_000].map(
    (t) => berlinWallAsUtc(t) - t,
  );
  const found = new Set(
    offsets.map((o) => target - o).filter((c) => berlinWallAsUtc(c) === target),
  );
  return [...found].sort((a, b) => a - b);
}

/**
 * UTC milliseconds for a Berlin date + "HH:mm" (used for times typed by a manager).
 * Returns null for a time that doesn't exist in Berlin (the hour skipped in March). For the
 * repeated hour in October it returns the second one (winter time) unless `first` is true;
 * the Hours dialog asks which one (see `berlinWallToUtc`).
 */
export function berlinToUtc(
  date: string,
  time: string,
  first = false,
): number | null {
  const options = berlinToUtcOptions(date, time);
  if (options.length === 0) return null;
  return first ? options[0] : options[options.length - 1];
}

/** Does this Berlin date + time happen twice (the night the clocks go back)? */
export function isRepeatedBerlinTime(date: string, time: string): boolean {
  return berlinToUtcOptions(date, time).length === 2;
}

/**
 * A typed Berlin date + "HH:mm" as UTC ms, for editing a stored time:
 * - `keep`: the stored time. If the typed date + minute is what `keep` shows, `keep` is
 *   returned unchanged, so an untouched field keeps its seconds and its summer/winter
 *   time (an edit never moves a time the admin didn't change).
 * - `first`: for the repeated October hour, true = first (summer time), false = second
 *   (winter time), undefined = not chosen → "repeated".
 * Returns null for a time that doesn't exist (March) or isn't valid.
 */
export function berlinWallToUtc(
  date: string,
  time: string,
  opts: { keep?: number; first?: boolean } = {},
): number | null | "repeated" {
  if (
    opts.keep !== undefined &&
    berlinDateKey(opts.keep) === date &&
    formatTime(opts.keep) === time
  )
    return opts.keep;
  const options = berlinToUtcOptions(date, time);
  if (options.length === 0) return null;
  if (options.length === 1) return options[0];
  if (opts.first === undefined) return "repeated";
  return opts.first ? options[0] : options[1];
}

/**
 * A typed clock-out ("HH:mm") for a shift that started at `startMs`, typed against the
 * shift's start date: if it isn't after the start on that date, it means the next day
 * (a night shift, 22:00–06:00), as on the Schedule. Compares real moments, not wall times,
 * so the October night (02:30 summer time → 02:15 winter time) stays on the same date.
 * `keep` / `first` work as in `berlinWallToUtc`; `date` = the Berlin date that was used.
 */
export function berlinEndToUtc(
  startMs: number,
  date: string,
  time: string,
  opts: { keep?: number; first?: boolean } = {},
): { ms: number | null | "repeated"; date: string } {
  const same = berlinWallToUtc(date, time, opts);
  const later =
    typeof same === "number"
      ? same > startMs
      : berlinToUtcOptions(date, time).some((o) => o > startMs);
  if (later || same === null || !isDateKey(date)) return { ms: same, date };
  const next = addDays(date, 1);
  return { ms: berlinWallToUtc(next, time, opts), date: next };
}

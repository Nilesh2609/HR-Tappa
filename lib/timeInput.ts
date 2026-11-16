// Typed times for the time fields (TimeField): people type "17", "1730", "17:30" or "5:30" and
// get "HH:mm" back. Pure helpers, shared by the plan dialog and the worked-shift dialog.

import { english, type Translate } from "./i18n";

/**
 * Turns what someone typed into "HH:mm" (24-hour clock), or null if it isn't a time.
 * Accepts "17" → 17:00, "9" → 09:00, "1730" → 17:30, "930" → 09:30, "17:30", "5:30",
 * "17.30", "17h", "17h30" and spaces around. 24:00 and later are refused.
 */
export function parseTimeInput(text: string): string | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, "");
  if (s === "") return null;
  let h: number;
  let m: number;
  const sep = s.match(/^(\d{1,2})[:.h](\d{2})?$/);
  if (sep) {
    h = Number(sep[1]);
    m = sep[2] === undefined ? 0 : Number(sep[2]);
  } else if (/^\d{1,2}$/.test(s)) {
    h = Number(s);
    m = 0;
  } else if (/^\d{3,4}$/.test(s)) {
    // Last two digits are minutes: "930" = 09:30, "1730" = 17:30.
    h = Number(s.slice(0, -2));
    m = Number(s.slice(-2));
  } else {
    return null;
  }
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Minutes since midnight of "HH:mm". */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** "HH:mm" for minutes since midnight (wraps around a day). */
export function minutesToTime(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Every time of the day in steps (default 15 minutes): "00:00", "00:15" … "23:45". */
export function timeSteps(stepMinutes = 15): string[] {
  const out: string[] = [];
  for (let m = 0; m < 1440; m += stepMinutes) out.push(minutesToTime(m));
  return out;
}

/**
 * Minutes from start to end as wall-clock times; an end at or before the start ends the next
 * day (as on the Schedule). Display only: the server converts real times (clock changes).
 */
export function wallMinutesBetween(start: string, end: string): number {
  const diff = timeToMinutes(end) - timeToMinutes(start);
  return diff > 0 ? diff : diff + 1440;
}

/** "5h", "4h 30m" for a list hint. */
export function shortDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : h === 0 ? `${m}m` : `${h}h ${m}m`;
}

/** "22:00 · 5h", or "06:00 · 8h · +1 day" for an end after midnight (end-time list hint). */
export function endTimeHint(
  start: string,
  end: string,
  t: Translate = english,
): string {
  const mins = wallMinutesBetween(start, end);
  const nextDay = timeToMinutes(end) <= timeToMinutes(start);
  return `${shortDuration(mins)}${nextDay ? ` · ${t("+1 day")}` : ""}`;
}

/** Start + hours, as "HH:mm" (e.g. the expected end of an open-ended shift). */
export function addHoursToTime(time: string, hours: number): string {
  return minutesToTime(timeToMinutes(time) + hours * 60);
}

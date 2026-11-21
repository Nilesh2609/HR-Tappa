/**
 * Personal, relative words for the worker's own screens (Nilesh 2026-11-20): "Today",
 * "Tomorrow", "in 4h 10m", "Good evening, Leon". All Berlin time (rule 2), no offset maths.
 */
import { addDays, berlinDateKey, daysBetween, formatDate, formatTime } from "./time";
import { english, type Translate } from "./i18n";

/** "Today" / "Tomorrow" / "Yesterday" for a Berlin date key, else null (caller shows the date). */
export function nearDayWord(
  dayKey: string,
  todayKey: string,
  t: Translate = english,
): string | null {
  if (dayKey === todayKey) return t("Today");
  if (dayKey === addDays(todayKey, 1)) return t("Tomorrow");
  if (dayKey === addDays(todayKey, -1)) return t("Yesterday");
  return null;
}

/** How long until `start`: "in 45m", "in 4h 10m" (under a day), "in 3 days". Null if past. */
export function startsIn(start: number, now: number, t: Translate = english): string | null {
  const ms = start - now;
  if (ms <= 0) return null;
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return t("in {m}m", { m: mins });
  if (mins < 24 * 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? t("in {h}h", { h }) : t("in {h}h {m}m", { h, m });
  }
  const days = daysBetween(berlinDateKey(now), berlinDateKey(start));
  return days === 1 ? t("in {n} day", { n: days }) : t("in {n} days", { n: days });
}

/** "Good morning" (5–11), "Good afternoon" (11–17), "Good evening" (17–23), else "Hello". */
export function greeting(now: number, name: string | undefined, t: Translate = english): string {
  const hour = Number(formatTime(now).slice(0, 2));
  const first = name?.trim().split(/\s+/)[0];
  const word =
    hour >= 5 && hour < 11
      ? "morning"
      : hour >= 11 && hour < 17
        ? "afternoon"
        : hour >= 17 && hour < 23
          ? "evening"
          : "hello";
  if (!first) {
    return word === "morning"
      ? t("Good morning")
      : word === "afternoon"
        ? t("Good afternoon")
        : word === "evening"
          ? t("Good evening")
          : t("Hello");
  }
  return word === "morning"
    ? t("Good morning, {name}", { name: first })
    : word === "afternoon"
      ? t("Good afternoon, {name}", { name: first })
      : word === "evening"
        ? t("Good evening, {name}", { name: first })
        : t("Hello, {name}", { name: first });
}

/** "Last out today at 18:30", "Last out yesterday at 18:30", else "Last out 18:30 on 17.11.2026". */
export function lastOutWords(out: number, now: number, t: Translate = english): string {
  const day = berlinDateKey(out);
  const today = berlinDateKey(now);
  const time = formatTime(out);
  if (day === today) return t("Last out today at {time}", { time });
  if (day === addDays(today, -1)) return t("Last out yesterday at {time}", { time });
  return t("Last out {time} on {date}", { time, date: formatDate(out) });
}

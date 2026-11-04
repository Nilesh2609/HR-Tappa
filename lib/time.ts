// Display helpers. Times are stored as UTC milliseconds and always shown in Berlin time
// (CLAUDE.md rule 2). Intl handles summer/winter time, so there's no manual offset maths here.

const TIME_ZONE = "Europe/Berlin";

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

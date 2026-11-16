// How planned shifts read everywhere (Schedule, dashboard, worker calendar). A plan with an
// open end ("End not fixed", 2026-11-15) still stores an expected `end` for planned hours,
// but shows as "17:00–open"; totals that include one are marked as estimates ("~").
import { english, type Translate } from "./i18n";
import { formatDuration, formatTime } from "./time";

export type PlanTimes = {
  start: number;
  end: number;
  openEnd?: boolean;
  breakMin?: number; // planned unpaid break, minutes (2026-11-15)
};

/** " · 30m break" for a plan with a planned break, else "". */
export function planBreak(
  p: { breakMin?: number },
  t: Translate = english,
): string {
  return p.breakMin ? ` · ${t("{min}m break", { min: p.breakMin })}` : "";
}

/** "10:00–14:00", or "17:00–open" when the end isn't fixed. */
export function planRange(p: PlanTimes, t: Translate = english): string {
  return `${formatTime(p.start)}–${p.openEnd ? t("open") : formatTime(p.end)}`;
}

/** For screen readers and titles: "17:00 to open end (about 21:00)". */
export function planRangeLong(p: PlanTimes, t: Translate = english): string {
  return p.openEnd
    ? t("{start} to open end (about {end})", {
        start: formatTime(p.start),
        end: formatTime(p.end),
      })
    : t("{start} to {end}", { start: formatTime(p.start), end: formatTime(p.end) });
}

/** Sum of planned (paid) time, planned breaks taken off; `estimate` = an open end is in it. */
export function plannedTotal(plans: PlanTimes[]): {
  ms: number;
  estimate: boolean;
} {
  let ms = 0;
  let estimate = false;
  for (const p of plans) {
    ms += p.end - p.start - (p.breakMin ?? 0) * 60_000;
    if (p.openEnd) estimate = true;
  }
  return { ms, estimate };
}

/** "8h 0m", or "~8h 0m" when an open end is in it. */
export function formatPlannedTotal(total: {
  ms: number;
  estimate: boolean;
}): string {
  return `${total.estimate ? "~" : ""}${formatDuration(total.ms)}`;
}

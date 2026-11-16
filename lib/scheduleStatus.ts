// What became of the planned shifts on the Schedule (Nilesh, 2026-11-16): worked as planned,
// missed, marked not coming, or still ahead; plus worked shifts nobody planned and the flags
// on worked shifts. Pure (no database), so it is checked on its own (scheduleStatus.test.ts).
// Uses the same "did they tap in for this plan" rule as the dashboard (convex/lib/planTaps).

import { tappedInFor } from "@/convex/lib/planTaps";
import { dayBreakdown } from "@/lib/breaks";
import { DAILY_LIMIT_MS } from "@/lib/worktime";

/** Planned, no tap this long after the start = missed (same 15 minutes as the dashboard). */
export const LATE_MS = 15 * 60 * 1000;
/** An open shift older than this is a forgotten clock-out (rule 9). */
export const STALE_OPEN_MS = 12 * 60 * 60 * 1000;

export type PlanLite = {
  _id: string;
  employeeId: string;
  locationId?: string;
  start: number;
  end: number;
  absenceReason?: string;
};
export type WorkedLite = {
  _id: string;
  employeeId: string;
  date: string;
  locationId?: string;
  clockIn: number;
  clockOut?: number;
  breaks?: { start: number; end?: number }[];
  declaredBreakMin?: number;
};

export type PlanOutcome = "upcoming" | "worked" | "missed" | "not_coming";

/** The worked shifts of this person that cover this plan (empty = nobody clocked in for it). */
export function workedFor<W extends WorkedLite>(plan: PlanLite, worked: W[], plans: PlanLite[]): W[] {
  // Only a shift at the plan's own place counts: someone who clocked in at the Hotel did not
  // work their Gasthaus shift (a shift with no place, e.g. an old manual one, counts anywhere).
  const mine = worked.filter(
    (s) =>
      s.employeeId === plan.employeeId &&
      (s.locationId === undefined || plan.locationId === undefined || s.locationId === plan.locationId),
  );
  const others = plans.filter((q) => q.employeeId === plan.employeeId && q._id !== plan._id);
  if (!tappedInFor(plan, mine, others)) return [];
  return mine.filter((s) => s.clockIn < plan.end && (s.clockOut === undefined || s.clockOut > plan.start));
}

export function planOutcome(plan: PlanLite, worked: WorkedLite[], plans: PlanLite[], now: number): PlanOutcome {
  if (plan.absenceReason !== undefined) return "not_coming";
  if (workedFor(plan, worked, plans).length > 0) return "worked";
  return now - plan.start > LATE_MS ? "missed" : "upcoming";
}

/** Worked shifts that no plan covers (someone came in without being planned). */
export function unplannedWork<W extends WorkedLite>(worked: W[], plans: PlanLite[]): W[] {
  const covered = new Set<string>();
  for (const p of plans) for (const s of workedFor(p, worked, plans)) covered.add(s._id);
  return worked.filter((s) => !covered.has(s._id));
}

export type WorkedFlags = {
  inNow: boolean; // still clocked in (not yet 12 h)
  noClockOut: boolean; // open for more than 12 h: forgot to clock out
  over10: boolean; // that person's day (all places) is over the 10-hour limit, breaks taken off
};

export function workedFlags(shift: WorkedLite, dayShifts: WorkedLite[], now: number): WorkedFlags {
  const open = shift.clockOut === undefined;
  const day = dayBreakdown(
    dayShifts.map((s) => ({
      _id: s._id,
      clockIn: s.clockIn,
      clockOut: s.clockOut,
      breaks: s.breaks,
      declaredBreakMin: s.declaredBreakMin,
    })),
    now,
  );
  return {
    inNow: open && now - shift.clockIn <= STALE_OPEN_MS,
    noClockOut: open && now - shift.clockIn > STALE_OPEN_MS,
    over10: day.netMs > DAILY_LIMIT_MS,
  };
}

// ---------- One worker's calendar: one state per day (Nilesh, 2026-11-17) ----------

export type DayIssue = "missed" | "no_clock_out" | "over10";
/**
 * - "off": something needs a look (a missed plan, a forgotten clock-out, an unchecked day over 10h)
 * - "in": clocked in right now (neutral, never red while it is running)
 * - "planned": a plan still ahead (today or later)
 * - "good": everything planned was worked (or worked without a plan), nothing to check
 * - "empty": nothing planned or worked
 */
export type DayState = "off" | "in" | "planned" | "good" | "empty";

export function calendarDayState(
  plans: PlanLite[],
  worked: WorkedLite[],
  /** The admin's long-day check for this day, if any (its confirmed finished total). */
  check: { confirmedTotalMs?: number } | undefined,
  now: number,
): { state: DayState; issues: DayIssue[] } {
  const issues: DayIssue[] = [];
  const outcomes = plans.map((p) => planOutcome(p, worked, plans, now));
  if (outcomes.includes("missed")) issues.push("missed");
  if (worked.some((s) => s.clockOut === undefined && now - s.clockIn > STALE_OPEN_MS))
    issues.push("no_clock_out");
  const running = worked.some((s) => s.clockOut === undefined && now - s.clockIn <= STALE_OPEN_MS);
  // Over 10h counts on the finished day only (as the admin's long-day list does): a running
  // day isn't over yet, and a forgotten clock-out has no end to count.
  if (!running) {
    const finished = dayBreakdown(
      worked.filter((s) => s.clockOut !== undefined),
      0,
    ).netMs;
    const covered = check?.confirmedTotalMs !== undefined && finished <= check.confirmedTotalMs;
    if (finished > DAILY_LIMIT_MS && !covered) issues.push("over10");
  }
  if (issues.length) return { state: "off", issues };
  if (running) return { state: "in", issues };
  if (outcomes.includes("upcoming")) return { state: "planned", issues };
  if (plans.length || worked.length) return { state: "good", issues };
  return { state: "empty", issues };
}

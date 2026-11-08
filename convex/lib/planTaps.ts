import { berlinDateKey } from "../../lib/time";

// Which worked shifts count as "tapped in" for a planned shift (dashboard "Not clocked in").
// Pure (no database), so it can be checked on its own. Used by rota.today.

/** A tap this long before the planned start still counts as clocking in for that plan. */
export const EARLY_TAP_MS = 2 * 60 * 60 * 1000;
/**
 * A planned gap at least this long between two shifts of one person means they should have
 * clocked out in between. A shift still open from the earlier plan then doesn't count for the
 * later one (forgot to clock out in the morning is not the same as coming back in the evening).
 */
export const GAP_MS = 60 * 60 * 1000;

type PlanTimes = { start: number; end: number };
type WorkedShift = { clockIn: number; clockOut?: number; voided?: boolean };

/**
 * Did this person tap in for `plan`? A shift counts when it was running at some point during
 * the plan (it ends after the planned start) and started from 2h before the planned start
 * (early tap), or earlier that same day if they were still in at the planned start (came in
 * 3h early). `otherPlans` = the person's other plans around that day, for the gap rule.
 */
export function tappedInFor(
  plan: PlanTimes,
  shifts: WorkedShift[],
  otherPlans: PlanTimes[],
): boolean {
  const planDate = berlinDateKey(plan.start);
  return shifts.some((s) => {
    if (s.voided) return false;
    if (s.clockIn >= plan.end) return false;
    // Ended before the plan began: it was for an earlier shift (split day).
    if (s.clockOut !== undefined && s.clockOut <= plan.start) return false;
    if (
      s.clockIn < plan.start - EARLY_TAP_MS &&
      berlinDateKey(s.clockIn) !== planDate
    )
      return false;
    // Still open from an earlier plan that ended well before this one started.
    if (
      s.clockOut === undefined &&
      otherPlans.some(
        (q) =>
          q.start < plan.start &&
          q.end <= plan.start - GAP_MS &&
          s.clockIn < q.end,
      )
    )
      return false;
    return true;
  });
}

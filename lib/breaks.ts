// Breaks (German Working Hours Act, ArbZG §4) and paid time. Shared by the app and Convex.
//
// Breaks are not working time. Three kinds of break time come off a shift:
//   1. Tapped breaks: the worker tapped the sticker for "Start break" and again to end it
//      (`shifts.breaks`, server time). Any length counts as unpaid (a 5-minute smoke break too).
//   2. A declared break: at clock-out a worker who tapped no break says "Break taken? 30 min"
//      (`shifts.declaredBreakMin`), or an admin types it in.
//   3. The legal minimum top-up (computed here, never stored): §4 requires at least 30 minutes
//      of break when the working time is over 6 hours and 45 minutes when it is over 9 hours,
//      in blocks of at least 15 minutes. When the breaks taken are less, the missing part is
//      taken off too, per person and Berlin day (all shifts that started that day, rule 3).
//
// The exact formula (per person and day):
//   gross   = clocked time of the day's shifts (a running shift up to now, a forgotten one 0)
//   taken   = tapped breaks (inside the shift) + declared minutes
//   work    = gross − taken                              (working time as the law counts it)
//   credit  = tapped breaks of ≥ 15 min + declared (if ≥ 15 min) + gaps of ≥ 15 min between
//             the day's shifts (a split day 08–13 / 18–22 had a 5-hour break)
//   need(w) = 45 min if w > 9h, 30 min if w > 6h, else 0
//   top-up  = the smallest x ≥ 0 with credit + x ≥ need(work − x)
//   paid    = work − top-up
//
// "The smallest x" (rather than simply need(work) − credit) keeps paid time from ever going
// down when someone stays longer: 6h00 without a break is paid 6h00, 6h01 is paid 6h00 (1 minute
// comes off, because 6h00 of work needs no break), 6h30 is paid 6h00, 6h31 is paid 6h01. Same at
// 9 hours: 9h00 → 8h30, 9h01 → 8h31, 9h45 → 9h00, 9h46 → 9h01. A flat 30 minutes off at 6h01
// would pay 5h31 for staying one minute longer than someone paid 6h00.
//
// The top-up of a day goes on its longest shift first (only for showing it per shift; the
// day's total is what counts).

const MIN = 60_000;
const HOUR = 60 * MIN;
/** Same "forgot to clock out" rule as everywhere else (rule 9). */
const STALE_OPEN_MS = 12 * HOUR;

/** Only breaks of at least this long count towards the legal minimum (§4: blocks of 15 min). */
export const LEGAL_BLOCK_MS = 15 * MIN;
/** Declared break choices on the clock-out receipt ("Break taken?"). */
export const DECLARE_CHOICES = [0, 15, 30, 45] as const;
/** Planned break choices on the Schedule. */
export const PLANNED_BREAK_CHOICES = [0, 15, 30, 45, 60] as const;

export type BreakSpan = { start: number; end?: number };
export type BreakShift = {
  clockIn: number;
  clockOut?: number;
  breaks?: BreakSpan[];
  declaredBreakMin?: number;
};

/** Minimum break the law asks for this much working time. */
export function requiredBreakMs(workMs: number): number {
  if (workMs > 9 * HOUR) return 45 * MIN;
  if (workMs > 6 * HOUR) return 30 * MIN;
  return 0;
}

/** The smallest x ≥ 0 with credit + x ≥ requiredBreakMs(work − x). See the top of this file. */
export function legalTopUpMs(workMs: number, creditMs: number): number {
  if (workMs <= 0 || creditMs >= requiredBreakMs(workMs)) return 0;
  const options: number[] = [];
  // Stay over 9 hours: needs 45 minutes in all.
  const over9 = Math.max(0, 45 * MIN - creditMs);
  if (workMs - over9 > 9 * HOUR) options.push(over9);
  // End up over 6 and at most 9 hours: needs 30 minutes in all.
  const over6 = Math.max(0, 30 * MIN - creditMs, workMs - 9 * HOUR);
  if (workMs - over6 > 6 * HOUR) options.push(over6);
  // End up at 6 hours or less: needs no break.
  options.push(Math.max(0, workMs - 6 * HOUR));
  return Math.min(...options);
}

/** End of the counted time: the clock-out, now for a running shift, nothing for a forgotten one. */
function countedEnd(s: BreakShift, now: number): number {
  if (s.clockOut !== undefined) return s.clockOut;
  return now - s.clockIn <= STALE_OPEN_MS ? Math.max(s.clockIn, now) : s.clockIn;
}

export type ShiftBreakdown = {
  grossMs: number; // clocked time (in → out, or up to now)
  tappedMs: number; // tapped breaks inside the shift (an open one up to now)
  declaredMs: number; // declared break (closed shifts only)
  legalMs: number; // legal-minimum top-up put on this shift
  breakMs: number; // tapped + declared + legal
  netMs: number; // paid / working time = gross − breakMs
  openBreakSince?: number; // on a break right now (break started, not ended)
  creditMs: number; // breaks that count towards the legal minimum (≥ 15 min blocks)
};

/** One shift on its own (no legal top-up; see `dayBreakdown` for that). */
export function shiftBreakdown(s: BreakShift, now: number): ShiftBreakdown {
  const end = countedEnd(s, now);
  const grossMs = end - s.clockIn;
  let tappedMs = 0;
  let creditMs = 0;
  let openBreakSince: number | undefined;
  for (const b of s.breaks ?? []) {
    const from = Math.max(b.start, s.clockIn);
    const to = Math.min(b.end ?? end, end);
    if (b.end === undefined && s.clockOut === undefined && grossMs > 0)
      openBreakSince = b.start;
    if (to <= from) continue;
    tappedMs += to - from;
    if (to - from >= LEGAL_BLOCK_MS) creditMs += to - from;
  }
  tappedMs = Math.min(tappedMs, grossMs);
  const declared =
    s.clockOut !== undefined && s.declaredBreakMin !== undefined
      ? Math.min(s.declaredBreakMin * MIN, grossMs - tappedMs)
      : 0;
  const declaredMs = Math.max(0, declared);
  if (declaredMs >= LEGAL_BLOCK_MS) creditMs += declaredMs;
  const breakMs = tappedMs + declaredMs;
  return {
    grossMs,
    tappedMs,
    declaredMs,
    legalMs: 0,
    breakMs,
    netMs: grossMs - breakMs,
    ...(openBreakSince !== undefined ? { openBreakSince } : {}),
    creditMs,
  };
}

export type DayBreakdown<T> = {
  shifts: (ShiftBreakdown & { shift: T })[]; // same order as given
  grossMs: number;
  breakMs: number; // all break time taken off (tapped + declared + legal)
  legalMs: number; // the legal-minimum top-up of the day
  netMs: number; // paid / working time of the day
};

/**
 * One person's day (the shifts that started on one Berlin date, rule 3): break time and paid
 * time per shift and in total, with the legal-minimum top-up. Removed shifts must be left out
 * by the caller.
 */
export function dayBreakdown<T extends BreakShift>(
  shifts: T[],
  now: number,
): DayBreakdown<T> {
  const parts = shifts.map((shift) => ({ ...shiftBreakdown(shift, now), shift }));
  // Gaps between the day's shifts are breaks too (split days).
  let credit = parts.reduce((sum, p) => sum + p.creditMs, 0);
  const counted = parts
    .filter((p) => p.grossMs > 0)
    .sort((a, b) => a.shift.clockIn - b.shift.clockIn);
  for (let i = 1; i < counted.length; i++) {
    const gap = counted[i].shift.clockIn - countedEnd(counted[i - 1].shift, now);
    if (gap >= LEGAL_BLOCK_MS) credit += gap;
  }
  const work = parts.reduce((sum, p) => sum + p.netMs, 0);
  let left = legalTopUpMs(work, credit);
  const legalMs = left;
  // Put the top-up on the longest shift first, so a short second shift stays as clocked.
  for (const p of [...parts].sort((a, b) => b.netMs - a.netMs)) {
    if (left <= 0) break;
    const take = Math.min(left, p.netMs);
    p.legalMs = take;
    p.breakMs += take;
    p.netMs -= take;
    left -= take;
  }
  return {
    shifts: parts,
    grossMs: parts.reduce((sum, p) => sum + p.grossMs, 0),
    breakMs: parts.reduce((sum, p) => sum + p.breakMs, 0),
    legalMs,
    netMs: parts.reduce((sum, p) => sum + p.netMs, 0),
  };
}

/** Paid (working) time of one person's day. */
export function dayNetMs(shifts: BreakShift[], now: number): number {
  return dayBreakdown(shifts, now).netMs;
}

/**
 * When a running day reaches `limitMs` of working time if they keep working from now (an open
 * break counts as ending now). Undefined when nothing is running. Plateaus where the legal
 * minimum is taken off are stepped over, so the answer is the real moment.
 */
export function reachesAt(
  shifts: BreakShift[],
  now: number,
  limitMs: number,
): number | undefined {
  const running = shifts.some(
    (s) => s.clockOut === undefined && now - s.clockIn <= STALE_OPEN_MS,
  );
  if (!running) return undefined;
  const projected = shifts.map((s) =>
    s.clockOut === undefined
      ? { ...s, breaks: s.breaks?.map((b) => ({ start: b.start, end: b.end ?? now })) }
      : s,
  );
  let t = now;
  for (let i = 0; i < 6; i++) {
    const net = dayNetMs(projected, t);
    if (net >= limitMs) return t;
    t += limitMs - net;
  }
  return t;
}

/** "12:30–12:45" style break list is built by the pages; this gives the minutes, rounded. */
export function minutes(ms: number): number {
  return Math.round(ms / MIN);
}

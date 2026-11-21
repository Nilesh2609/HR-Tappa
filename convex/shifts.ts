import { ConvexError, v } from "convex/values";
import {
  addDays,
  berlinDateKey,
  berlinToUtcOptions,
  berlinEndToUtc,
  berlinWallToUtc,
  daysBetween,
  formatDate,
  formatTime,
  isDateKey,
  utcWindowForDates,
} from "../lib/time";
import { DAILY_LIMIT_MS } from "../lib/worktime";
import {
  DECLARE_CHOICES,
  dayBreakdown,
  dayNetMs,
  shiftBreakdown,
} from "../lib/breaks";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireEmployee, requireAdmin } from "./lib/auth";
import { placesOf } from "./lib/staff";

/** Names of all places, for showing where a shift happened (a handful of rows). */
async function placeNames(
  ctx: QueryCtx,
): Promise<Map<Id<"locations">, string>> {
  const all = await ctx.db.query("locations").collect();
  return new Map(all.map((l) => [l._id, l.name]));
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** One person's non-voided shifts that started on this Berlin date (rule 3). */
async function shiftsOnDay(
  ctx: QueryCtx,
  employeeId: Id<"employees">,
  date: string,
) {
  const { start, end } = utcWindowForDates(date, date);
  const rows = await ctx.db
    .query("shifts")
    .withIndex("by_employee_clockIn", (q) =>
      q.eq("employeeId", employeeId).gte("clockIn", start).lt("clockIn", end),
    )
    .collect();
  return rows.filter((s) => !s.voided && berlinDateKey(s.clockIn) === date);
}

/** Taps closer together than this ask "are you sure?" instead of toggling (rule 8). */
const DOUBLE_TAP_WINDOW = 2 * MINUTE;
/** An open shift older than this is treated as a forgotten clock-out (rule 9). */
const STALE_OPEN_SHIFT = 12 * HOUR;
/**
 * Up to this age a tap on a 12h+ shift asks "Clock out now?" (long event day vs. forgot);
 * older ones are certainly forgotten. Same 16h as the longest shift allowed (rule 10).
 */
const LONG_OPEN_SHIFT = 16 * HOUR;
/** A gap this long between two planned shifts counts as a planned break. */
const PLANNED_BREAK = HOUR;

/**
 * A planned break (gap between two of the person's planned shifts) that lies inside
 * [from, to]. Used on clock-out: someone who forgot to clock out over a split-day break
 * gets a note to tell their manager. Plans marked "Not coming" don't count.
 */
async function plannedBreakDuring(
  ctx: QueryCtx,
  employeeId: Id<"employees">,
  from: number,
  to: number,
): Promise<{ from: number; to: number } | undefined> {
  const plans = await ctx.db
    .query("plannedShifts")
    .withIndex("by_employee_start", (q) =>
      q
        .eq("employeeId", employeeId)
        .gte("start", from - LONG_OPEN_SHIFT)
        .lte("start", to),
    )
    .collect();
  let endSoFar: number | undefined;
  for (const p of plans) {
    if (p.absence !== undefined || p.end <= from) continue;
    if (
      endSoFar !== undefined &&
      endSoFar > from &&
      p.start - endSoFar >= PLANNED_BREAK
    )
      return { from: endSoFar, to: p.start };
    endSoFar = Math.max(endSoFar ?? p.end, p.end);
  }
  return undefined;
}

/** A tap-in later than this after the planned start asks "Did you start earlier?". */
const LATE_START = 15 * MINUTE;

/**
 * The planned start this tap-in at `at` is late for: a plan of theirs at this place that
 * started more than 15 min ago and hasn't ended, with no shift of theirs running at its start
 * (they hadn't tapped in anywhere for it). Undefined = not late (or not planned).
 */
async function latePlanFor(
  ctx: QueryCtx,
  employeeId: Id<"employees">,
  locationId: Id<"locations">,
  at: number,
): Promise<number | undefined> {
  const plans = await ctx.db
    .query("plannedShifts")
    .withIndex("by_employee_start", (q) =>
      q.eq("employeeId", employeeId).gte("start", at - LONG_OPEN_SHIFT).lte("start", at - LATE_START),
    )
    .collect();
  for (const p of plans) {
    if (p.locationId !== locationId || p.end <= at) continue;
    const before = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) =>
        q.eq("employeeId", employeeId).gte("clockIn", p.start - LONG_OPEN_SHIFT).lt("clockIn", at),
      )
      .collect();
    const worked = before.some(
      (s) => !s.voided && s.clockIn <= p.start + LATE_START && (s.clockOut ?? at) > p.start,
    );
    if (!worked) return p.start;
  }
  return undefined;
}

/**
 * Called by /tap when a worker taps the NFC sticker. Toggles their shift using server time.
 *
 * - Clocked in → clocks out.  Not clocked in → clocks in.
 * - Clocked in at ANOTHER place (e.g. forgot to tap out at the Hotel, now taps the Gasthaus
 *   sticker) → returns "other_place" and changes nothing. The worker then picks
 *   `otherPlace: "switch"` (clock out there and in here) or `"clockOut"` (just clock out there).
 * - Open shift 12–16h old (a long event day, or a forgotten clock-out) → returns "long_shift"
 *   and changes nothing. The worker picks `long: "clockOut"` (close it now) or `"newShift"`
 *   (leave it open + flagged for the manager, start a new one here).
 * - Open shift older than 16h → starts a new shift and leaves the old one open and flagged.
 *   Never auto-closes it, so no fake 24h shift is recorded (rule 9).
 * - Last clock event < 2 min ago (clock-in/out or break start/end) → returns "confirm"; the page
 *   calls again with confirm: true (or with the action it asked about).
 * - Breaks (ArbZG §4): clocked in here and not on a break → returns "choose" and changes
 *   nothing; the worker picks `act: "startBreak"` or `act: "clockOut"`. On a break → the tap
 *   ends the break at once ("break_ended"; Clock out is offered next, as a new tap). Clocking
 *   out while on a break ends the break at the clock-out time.
 * Order when several apply: same tapId (already saved) → an answer to a question → open 12–16h
 *   (long_shift) → clocked in at another place (other_place) → double tap (confirm) → on a
 *   break (ends it) → clocked in (choose) → clock in.
 * Answers always use server time at the moment the button is pressed (rule 1). If the situation
 * changed before an answer arrived (shift already closed), nothing changes ("unchanged").
 * `tapId` (made by the page, reused by "Try again") makes a repeated request a no-op.
 */
export const tap = mutation({
  args: {
    token: v.string(),
    tapId: v.optional(v.string()),
    confirm: v.optional(v.boolean()),
    // Answer to "other_place".
    otherPlace: v.optional(v.union(v.literal("switch"), v.literal("clockOut"))),
    // Answer to "long_shift".
    long: v.optional(v.union(v.literal("clockOut"), v.literal("newShift"))),
    // Answer to "choose" (Start break / Clock out), to "break_ended" (Clock out) and to a
    // double-tap question about a break.
    act: v.optional(
      v.union(
        v.literal("startBreak"),
        v.literal("endBreak"),
        v.literal("clockOut"),
      ),
    ),
  },
  returns: v.union(
    v.object({
      status: v.literal("clocked_in"),
      at: v.number(),
      locationName: v.string(),
      forgotClockOutSince: v.optional(v.number()),
      earlierTodayMs: v.number(), // already worked today (split days), for "3h more"
      shiftId: v.optional(v.id("shifts")), // the shift just started (for "started earlier?")
      // Tapped in more than 15 min after a planned start here: the receipt asks
      // "Did you start earlier?" (claimStart). The planned start.
      latePlanStart: v.optional(v.number()),
      // Set after "Clock out of Hotel and clock in here": the shift that was just closed.
      closedElsewhere: v.optional(
        v.object({ locationName: v.string(), clockIn: v.number() }),
      ),
    }),
    v.object({
      status: v.literal("clocked_out"),
      at: v.number(),
      clockIn: v.number(),
      locationName: v.string(), // where the shift started (not the sticker)
      stickerName: v.optional(v.string()), // set when they tapped out at another place
      dayTotalMs: v.number(), // all of that day's shifts, to flag days over 10 hours
      // A planned break inside the shift: maybe they forgot to clock out over it.
      plannedBreak: v.optional(v.object({ from: v.number(), to: v.number() })),
      shiftId: v.id("shifts"),
      netMs: v.number(), // paid time of this shift (breaks and the legal minimum taken off)
      breakMs: v.number(), // all break time taken off this shift
      tappedBreakMs: v.number(), // of which tapped
      legalMs: v.number(), // of which the legal-minimum top-up
      endedBreakAt: v.optional(v.number()), // was on a break: it ended at the clock-out
      // Over 6 hours and no break tapped: the receipt asks "Break taken?" (declareBreak).
      askBreak: v.boolean(),
    }),
    v.object({
      status: v.literal("choose"), // clocked in here, not on a break: Start break or Clock out?
      at: v.number(),
      clockIn: v.number(),
      placeName: v.string(),
      workedMs: v.number(), // this shift so far, tapped breaks taken off
    }),
    v.object({
      status: v.literal("break_started"),
      at: v.number(),
      clockIn: v.number(),
      placeName: v.string(),
    }),
    v.object({
      status: v.literal("break_ended"),
      at: v.number(),
      breakStart: v.number(),
      clockIn: v.number(),
      placeName: v.string(),
      breaksMs: v.number(), // all tapped breaks of this shift so far
    }),
    v.object({
      status: v.literal("other_place"),
      at: v.number(), // server time of this tap
      openSince: v.number(),
      openPlaceName: v.string(), // where they are still clocked in
      hereName: v.string(), // the sticker they just tapped
    }),
    v.object({
      status: v.literal("long_shift"),
      at: v.number(), // server time of this tap
      openSince: v.number(),
      openPlaceName: v.string(), // where the long shift is
      hereName: v.string(), // the sticker they just tapped
      samePlace: v.boolean(),
    }),
    v.object({
      status: v.literal("confirm"),
      wouldClock: v.union(
        v.literal("in"),
        v.literal("out"),
        v.literal("end_break"),
      ),
      lastEventAt: v.number(),
      lastPlaceName: v.optional(v.string()),
      minutesAgo: v.number(), // from server time, so a wrong phone clock can't skew it
    }),
    v.object({
      status: v.literal("unchanged"),
      // already_saved = this tapId was recorded before; changed = the answer no longer fits.
      why: v.union(v.literal("already_saved"), v.literal("changed")),
      clockedInSince: v.optional(v.number()),
      placeName: v.optional(v.string()),
      onBreakSince: v.optional(v.number()),
    }),
    v.object({ status: v.literal("invalid_tag") }),
  ),
  handler: async (ctx, args) => {
    const employee = await requireEmployee(ctx); // signed in, linked, active
    const now = Date.now(); // server time only (rule 1)
    const tapId = args.tapId;

    const location = await ctx.db
      .query("locations")
      .withIndex("by_token", (q) => q.eq("tagToken", args.token))
      .unique();
    if (location === null || !location.active)
      return { status: "invalid_tag" as const };
    const placeName = async (id: Id<"locations"> | undefined) =>
      id === undefined ? undefined : (await ctx.db.get(id))?.name;

    // The employee's open (not voided) shift, newest first. Normally there's at most one.
    const openShifts = await ctx.db
      .query("shifts")
      .withIndex("by_employee_open", (q) =>
        q.eq("employeeId", employee._id).eq("clockOut", undefined),
      )
      .collect();
    const open =
      openShifts
        .filter((s) => !s.voided)
        .sort((a, b) => b.clockIn - a.clockIn)[0] ?? null;
    const age = open === null ? Infinity : now - open.clockIn;
    const currentShift = age <= STALE_OPEN_SHIFT ? open : null;
    const longShift =
      age > STALE_OPEN_SHIFT && age <= LONG_OPEN_SHIFT ? open : null;
    const stillOpen = currentShift ?? longShift; // can still be closed by a tap

    const openBreakOf = (shift: Doc<"shifts"> | null) =>
      shift?.breaks?.find((b) => b.end === undefined);
    const unchanged = async (why: "already_saved" | "changed") => {
      const onBreak = openBreakOf(stillOpen);
      return {
        status: "unchanged" as const,
        why,
        ...(stillOpen !== null
          ? {
              clockedInSince: stillOpen.clockIn,
              placeName: await placeName(stillOpen.locationId),
            }
          : {}),
        ...(onBreak !== undefined ? { onBreakSince: onBreak.start } : {}),
      };
    };

    // Same tap sent again ("Try again" after the answer got lost)? Never record it twice.
    if (tapId !== undefined) {
      const recent = await ctx.db
        .query("shifts")
        .withIndex("by_employee_clockIn", (q) =>
          q.eq("employeeId", employee._id).gte("clockIn", now - 2 * DAY),
        )
        .collect();
      if (
        recent.some(
          (s) =>
            s.tapInId === tapId ||
            s.tapOutId === tapId ||
            (s.breaks ?? []).some(
              (b) => b.startTapId === tapId || b.endTapId === tapId,
            ),
        )
      )
        return await unchanged("already_saved");
    }

    const clockOut = async (shift: Doc<"shifts">) => {
      // On a break: it ends now, with the shift (the break time stays unpaid).
      const openBreak = openBreakOf(shift);
      const breaks = shift.breaks?.map((b) =>
        b.end === undefined ? { ...b, end: now } : b,
      );
      await ctx.db.patch(shift._id, {
        clockOut: now,
        ...(tapId !== undefined ? { tapOutId: tapId } : {}),
        ...(breaks !== undefined ? { breaks } : {}),
      });
      const day = await shiftsOnDay(
        ctx,
        employee._id,
        berlinDateKey(shift.clockIn),
      );
      const plannedBreak = await plannedBreakDuring(
        ctx,
        employee._id,
        shift.clockIn,
        now,
      );
      const elsewhere =
        shift.locationId !== undefined && shift.locationId !== location._id;
      const days = dayBreakdown(day, now);
      const mine = days.shifts.find((p) => p.shift._id === shift._id);
      const tapped = mine?.tappedMs ?? 0;
      return {
        status: "clocked_out" as const,
        at: now,
        clockIn: shift.clockIn,
        // The shift's own place (an old shift without a place counts as this sticker's).
        locationName: (await placeName(shift.locationId)) ?? location.name,
        ...(elsewhere ? { stickerName: location.name } : {}),
        dayTotalMs: days.netMs, // working time: breaks are not working time (rule 11)
        ...(plannedBreak !== undefined ? { plannedBreak } : {}),
        shiftId: shift._id,
        netMs: mine?.netMs ?? now - shift.clockIn,
        breakMs: mine?.breakMs ?? 0,
        tappedBreakMs: tapped,
        legalMs: mine?.legalMs ?? 0,
        ...(openBreak !== undefined ? { endedBreakAt: now } : {}),
        askBreak:
          now - shift.clockIn > 6 * HOUR &&
          (shift.breaks ?? []).length === 0 &&
          shift.declaredBreakMin === undefined,
      };
    };

    const clockIn = async (extra: {
      forgotClockOutSince?: number;
      closedElsewhere?: { locationName: string; clockIn: number };
    }) => {
      // Runs after any clock-out above, so a shift closed just now counts in today's total.
      const earlier = await shiftsOnDay(ctx, employee._id, berlinDateKey(now));
      const shiftId = await ctx.db.insert("shifts", {
        employeeId: employee._id,
        locationId: location._id,
        clockIn: now,
        source: "nfc",
        ...(tapId !== undefined ? { tapInId: tapId } : {}),
      });
      const latePlanStart = await latePlanFor(ctx, employee._id, location._id, now);
      return {
        status: "clocked_in" as const,
        at: now,
        locationName: location.name,
        earlierTodayMs: dayNetMs(earlier, now),
        shiftId,
        ...(latePlanStart !== undefined ? { latePlanStart } : {}),
        ...extra,
      };
    };

    const startBreak = async (shift: Doc<"shifts">) => {
      await ctx.db.patch(shift._id, {
        breaks: [
          ...(shift.breaks ?? []),
          { start: now, ...(tapId !== undefined ? { startTapId: tapId } : {}) },
        ],
      });
      return {
        status: "break_started" as const,
        at: now,
        clockIn: shift.clockIn,
        placeName: (await placeName(shift.locationId)) ?? location.name,
      };
    };

    const endBreak = async (shift: Doc<"shifts">) => {
      const open = openBreakOf(shift)!;
      const breaks = (shift.breaks ?? []).map((b) =>
        b === open
          ? { ...b, end: now, ...(tapId !== undefined ? { endTapId: tapId } : {}) }
          : b,
      );
      await ctx.db.patch(shift._id, { breaks });
      return {
        status: "break_ended" as const,
        at: now,
        breakStart: open.start,
        clockIn: shift.clockIn,
        placeName: (await placeName(shift.locationId)) ?? location.name,
        breaksMs: shiftBreakdown({ ...shift, breaks }, now).tappedMs,
      };
    };

    // Answer to "Still clocked in at Hotel". Only if they're still clocked in somewhere else;
    // otherwise (already closed by a manager, …) do nothing rather than toggle the other way.
    if (args.otherPlace !== undefined) {
      const elsewhere =
        stillOpen !== null &&
        stillOpen.locationId !== undefined &&
        stillOpen.locationId !== location._id
          ? stillOpen
          : null;
      if (elsewhere === null) return await unchanged("changed");
      const closed = await clockOut(elsewhere);
      if (args.otherPlace === "clockOut") return closed;
      return await clockIn({
        closedElsewhere: {
          locationName: closed.locationName,
          clockIn: elsewhere.clockIn,
        },
      });
    }

    // Answer to "Clock out now?" on a 12–16h shift. Same: only if that shift is still open.
    if (args.long !== undefined) {
      if (longShift === null) return await unchanged("changed");
      if (args.long === "clockOut") return await clockOut(longShift);
      // Left open and flagged for the manager (rule 9), as with any forgotten clock-out.
      return await clockIn({ forgotClockOutSince: longShift.clockIn });
    }

    // Answer to "Start break or clock out?", "Break over" (Clock out) or a double tap about a
    // break: only while still clocked in at this sticker's place, never toggling the other way.
    if (args.act !== undefined) {
      const here =
        currentShift !== null &&
        (currentShift.locationId === undefined ||
          currentShift.locationId === location._id)
          ? currentShift
          : null;
      if (here === null) return await unchanged("changed");
      if (args.act === "clockOut") return await clockOut(here);
      const onBreak = openBreakOf(here);
      if (args.act === "startBreak") {
        if (onBreak !== undefined) return await unchanged("changed");
        return await startBreak(here);
      }
      if (onBreak === undefined) return await unchanged("changed");
      return await endBreak(here);
    }

    // Open for 12–16h: a long day or a forgotten clock-out. Only the worker knows, so ask.
    if (longShift !== null) {
      return {
        status: "long_shift" as const,
        at: now,
        openSince: longShift.clockIn,
        openPlaceName: (await placeName(longShift.locationId)) ?? location.name,
        hereName: location.name,
        samePlace:
          longShift.locationId === undefined ||
          longShift.locationId === location._id,
      };
    }

    // Clocked in at another place? Ask first instead of silently clocking out there.
    // (Old shifts without a place count as "here".) This comes before the double-tap
    // guard: a different sticker is never the phone reading the same chip twice.
    if (
      currentShift !== null &&
      currentShift.locationId !== undefined &&
      currentShift.locationId !== location._id
    ) {
      return {
        status: "other_place" as const,
        at: now,
        openSince: currentShift.clockIn,
        openPlaceName:
          (await placeName(currentShift.locationId)) ?? "another place",
        hereName: location.name,
      };
    }

    // Double-tap guard: when was their last clock-in or clock-out?
    const latest = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) => q.eq("employeeId", employee._id))
      .order("desc")
      .filter((q) => q.neq(q.field("voided"), true))
      .first();
    const onBreak = openBreakOf(currentShift);
    if (latest !== null && !args.confirm) {
      // Break starts and ends count too: a chip read twice must not end a break just begun.
      const lastEventAt = Math.max(
        latest.clockOut ?? latest.clockIn,
        ...(currentShift?.breaks ?? []).map((b) => b.end ?? b.start),
      );
      if (now - lastEventAt < DOUBLE_TAP_WINDOW) {
        return {
          status: "confirm" as const,
          wouldClock:
            onBreak !== undefined
              ? ("end_break" as const)
              : currentShift !== null
                ? ("out" as const)
                : ("in" as const),
          lastEventAt,
          lastPlaceName: await placeName(latest.locationId),
          minutesAgo: Math.floor((now - lastEventAt) / MINUTE),
        };
      }
    }

    if (currentShift !== null) {
      // On a break: this tap ends it (the usual case, so no question).
      if (onBreak !== undefined) return await endBreak(currentShift);
      // "Yes, clock out now" on the double-tap question (older pages send confirm only).
      if (args.confirm) return await clockOut(currentShift);
      // Clocked in here: start a break or clock out? Nothing changes until they choose.
      return {
        status: "choose" as const,
        at: now,
        clockIn: currentShift.clockIn,
        placeName: (await placeName(currentShift.locationId)) ?? location.name,
        workedMs: shiftBreakdown(currentShift, now).netMs,
      };
    }
    // `open` here is older than 16h: left open and flagged for the manager.
    return await clockIn(
      open !== null ? { forgotClockOutSince: open.clockIn } : {},
    );
  },
});

/**
 * The signed-in person's own shifts from the last ~6 weeks (enough for "this week",
 * "this month" and a recent list). Workers can only ever see themselves (rule 5).
 * Voided shifts are left out; the manager's user id isn't exposed, only that it was changed.
 */
/** Break times only (no tap ids), for the pages. */
const breakTimes = v.object({ start: v.number(), end: v.optional(v.number()) });
const timesOf = (breaks: Doc<"shifts">["breaks"]) =>
  breaks?.map((b) => ({ start: b.start, end: b.end }));

/** A shift of a person's day, enough to work out break time and paid time on the page. */
const dayShift = v.object({
  _id: v.id("shifts"),
  clockIn: v.number(),
  clockOut: v.optional(v.number()),
  breaks: v.optional(v.array(breakTimes)),
  declaredBreakMin: v.optional(v.number()),
});
const toDayShift = (s: Doc<"shifts">) => ({
  _id: s._id,
  clockIn: s.clockIn,
  clockOut: s.clockOut,
  breaks: timesOf(s.breaks),
  declaredBreakMin: s.declaredBreakMin,
});

const myShift = v.object({
  _id: v.id("shifts"),
  clockIn: v.number(),
  clockOut: v.optional(v.number()),
  breaks: v.optional(v.array(breakTimes)),
  declaredBreakMin: v.optional(v.number()),
  source: v.union(v.literal("nfc"), v.literal("manual")),
  changedByManager: v.boolean(),
  changeReason: v.optional(v.string()),
  locationName: v.optional(v.string()), // where they tapped (Gasthaus, Hotel, …)
  // "Started earlier?" request: the asked start and, once decided, whether it was approved.
  startClaim: v.optional(v.object({ at: v.number(), approved: v.optional(v.boolean()) })),
});

/** One person's last ~6 weeks of non-voided shifts, in the shape "My hours" shows. */
async function recentShiftsOf(ctx: QueryCtx, employeeId: Id<"employees">) {
  const places = await placeNames(ctx);
  // Date.now() in a query is fine for a lower bound; it only decides how far back to look.
  const since = Date.now() - 42 * DAY;
  const shifts = await ctx.db
    .query("shifts")
    .withIndex("by_employee_clockIn", (q) =>
      q.eq("employeeId", employeeId).gte("clockIn", since),
    )
    .order("desc")
    .collect();
  return shifts
    .filter((s) => !s.voided)
    .map((s) => ({
      _id: s._id,
      clockIn: s.clockIn,
      clockOut: s.clockOut,
      breaks: timesOf(s.breaks),
      declaredBreakMin: s.declaredBreakMin,
      source: s.source,
      changedByManager: s.editedBy !== undefined,
      changeReason: s.editReason,
      locationName:
        s.locationId !== undefined ? places.get(s.locationId) : undefined,
      ...(s.startClaim !== undefined
        ? {
            startClaim: {
              at: s.startClaim.at,
              ...(s.startClaim.decided !== undefined
                ? { approved: s.startClaim.decided.approved }
                : {}),
            },
          }
        : {}),
    }));
}

export const mine = query({
  args: {},
  returns: v.array(myShift),
  handler: async (ctx) => {
    const me = await requireEmployee(ctx);
    return await recentShiftsOf(ctx, me._id);
  },
});

/**
 * Manager dashboard: every open (not voided) shift, with the employee's name.
 * The page splits them into "In now" (≤ 12h) and "Needs attention" (> 12h, or the
 * employee was deactivated while clocked in). Live: Convex re-runs this on every tap.
 */
export const openNow = query({
  args: {},
  returns: v.array(
    v.object({
      shiftId: v.id("shifts"),
      employeeId: v.id("employees"),
      name: v.string(),
      active: v.boolean(),
      clockIn: v.number(),
      locationId: v.optional(v.id("locations")), // where they tapped in
      locationName: v.optional(v.string()),
      homeLocationName: v.optional(v.string()), // their main place
      worksHere: v.boolean(), // false = helping out at a place they don't usually work at
      // Every shift of that day (this one too, split days), for working time without breaks.
      day: v.array(dayShift),
      onBreakSince: v.optional(v.number()), // on a break right now
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const places = await placeNames(ctx);
    // ~50 employees: one indexed lookup each is cheaper than scanning every shift ever.
    const employees = await ctx.db.query("employees").collect();
    const rows = [];
    for (const e of employees) {
      const open = await ctx.db
        .query("shifts")
        .withIndex("by_employee_open", (q) =>
          q.eq("employeeId", e._id).eq("clockOut", undefined),
        )
        .collect();
      for (const s of open) {
        if (s.voided) continue;
        const sameDay = await shiftsOnDay(ctx, e._id, berlinDateKey(s.clockIn));
        const onBreak = s.breaks?.find((b) => b.end === undefined);
        rows.push({
          shiftId: s._id,
          employeeId: e._id,
          name: e.name,
          active: e.active,
          clockIn: s.clockIn,
          locationId: s.locationId,
          locationName:
            s.locationId !== undefined ? places.get(s.locationId) : undefined,
          homeLocationName:
            e.homeLocationId !== undefined
              ? places.get(e.homeLocationId)
              : undefined,
          worksHere:
            s.locationId === undefined || placesOf(e).includes(s.locationId),
          day: sameDay.map(toDayShift),
          ...(onBreak !== undefined ? { onBreakSince: onBreak.start } : {}),
        });
      }
    }
    return rows.sort((a, b) => a.clockIn - b.clockIn); // longest-running first
  },
});

/** Longest range the hours table loads at once (about 3 months). */
const MAX_RANGE_DAYS = 93;
/** Convex returns at most 8192 items in one array; stay clearly below it. */
const MAX_ROWS = 8000;

/**
 * Finished working time of a day's shifts: clocked time minus breaks and the legal minimum
 * (lib/breaks.ts), counting only shifts with a clock-out time. Breaks are not working time, so
 * this is the measure for the 10-hour limit (rule 11) and for confirmed checks.
 */
function finishedMs(list: Doc<"shifts">[]): number {
  return dayNetMs(
    list.filter((s) => s.clockOut !== undefined),
    0, // only closed shifts: the time doesn't matter
  );
}

/** Break time (tapped, declared, legal minimum) of a day's finished shifts. */
function finishedBreakMs(list: Doc<"shifts">[]): number {
  return dayBreakdown(
    list.filter((s) => s.clockOut !== undefined),
    0,
  ).breakMs;
}

/**
 * Does this long-day confirmation still cover the day? Only while the day's finished total
 * is at most what was confirmed: a later edit or extra shift that makes the day longer needs
 * a new check. Rows saved before the total was stored (no `confirmedTotalMs`) count as
 * needing a new check, because we can't tell what they confirmed.
 */
function checkCovers(
  check: Doc<"dayChecks"> | null,
  finished: number,
): check is Doc<"dayChecks"> {
  return (
    check !== null &&
    check.confirmedTotalMs !== undefined &&
    finished <= check.confirmedTotalMs
  );
}

async function dayCheckFor(
  ctx: QueryCtx,
  employeeId: Id<"employees">,
  date: string,
): Promise<Doc<"dayChecks"> | null> {
  return await ctx.db
    .query("dayChecks")
    .withIndex("by_employee_date", (q) =>
      q.eq("employeeId", employeeId).eq("date", date),
    )
    .first();
}

const historyEntry = v.object({
  action: v.union(v.literal("add"), v.literal("edit"), v.literal("remove")),
  byName: v.string(),
  at: v.number(),
  reason: v.string(),
  clockIn: v.number(),
  clockOut: v.optional(v.number()),
  breaks: v.optional(v.array(breakTimes)),
  declaredBreakMin: v.optional(v.number()),
});

type DayInfo = {
  finished: number;
  check?: { reason: string; byName: string };
};

/**
 * Manager hours table: shifts whose Berlin start date (rule 3) is between `from` and `to`
 * (inclusive, "YYYY-MM-DD"), optionally for one employee and/or one place (where the shift
 * was tapped or, for manual shifts, the place the manager chose). Includes voided shifts so the
 * page can show them on request; totals never count them.
 *
 * Nothing here depends on the current time (a query doesn't re-run as time passes): each row
 * carries its day's finished total and when a still-open shift of that day started, and the
 * page adds the running part with its own clock. `tooMany` = more rows than one answer can
 * hold; the page then asks for a shorter period.
 */
export const list = query({
  args: {
    from: v.string(),
    to: v.string(),
    employeeId: v.optional(v.id("employees")),
    // Several people (Person filter with more than one ticked, 2026-11-21). Wins over employeeId.
    employeeIds: v.optional(v.array(v.id("employees"))),
    locationId: v.optional(v.id("locations")),
  },
  returns: v.object({
    tooMany: v.boolean(),
    rows: v.array(
      v.object({
        _id: v.id("shifts"),
        employeeId: v.id("employees"),
        name: v.string(),
        locationId: v.optional(v.id("locations")),
        locationName: v.optional(v.string()),
        date: v.string(), // Berlin start date "YYYY-MM-DD"
        clockIn: v.number(),
        clockOut: v.optional(v.number()),
        source: v.union(v.literal("nfc"), v.literal("manual")),
        edited: v.boolean(),
        editReason: v.optional(v.string()),
        editedByName: v.optional(v.string()),
        originalClockIn: v.optional(v.number()),
        originalClockOut: v.optional(v.number()),
        voided: v.boolean(),
        // A "Started earlier?" request nobody has decided yet: the asked start.
        startAsked: v.optional(v.number()),
        history: v.optional(v.array(historyEntry)),
        breaks: v.optional(v.array(breakTimes)),
        declaredBreakMin: v.optional(v.number()),
        originalBreaks: v.optional(
          v.object({
            breaks: v.array(breakTimes),
            declaredBreakMin: v.optional(v.number()),
          }),
        ),
        // The whole day of this person (all places, not removed): the page works out break
        // time, paid time and the 10-hour flag from these with its own clock (lib/breaks.ts).
        dayShifts: v.array(dayShift),
        // Only when the confirmation still covers the day's finished total.
        dayCheck: v.optional(
          v.object({ reason: v.string(), byName: v.string() }),
        ),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    // Admins see everyone. Everyone else (workers, managers) gets their OWN timesheet only
    // (Nilesh 2026-11-17), decided here on the server, whatever the page asks for: no other
    // people, no removed shifts, and no names of who changed or checked something (rule 5;
    // workers never see which manager edited, decision 2026-11-05).
    const me = await requireEmployee(ctx);
    const own = me.role !== "admin";
    if (!isDateKey(args.from) || !isDateKey(args.to))
      throw new ConvexError("Pick valid dates");
    const span = daysBetween(args.from, args.to);
    if (span < 0)
      throw new ConvexError("The start date must be before the end date");
    if (span >= MAX_RANGE_DAYS)
      throw new ConvexError("Pick a range of 3 months or less");

    const { start, end } = utcWindowForDates(args.from, args.to);
    // Whose shifts: a non-admin always only their own (rule 5); an admin everyone, or the people
    // picked (each through the per-person index).
    const people = own
      ? [me._id]
      : args.employeeIds !== undefined && args.employeeIds.length > 0
        ? [...new Set(args.employeeIds)]
        : args.employeeId !== undefined
          ? [args.employeeId]
          : undefined;
    const candidates =
      people !== undefined
        ? (
            await Promise.all(
              people.map((employeeId) =>
                ctx.db
                  .query("shifts")
                  .withIndex("by_employee_clockIn", (q) =>
                    q
                      .eq("employeeId", employeeId)
                      .gte("clockIn", start)
                      .lt("clockIn", end),
                  )
                  .collect(),
              ),
            )
          ).flat()
        : await ctx.db
            .query("shifts")
            .withIndex("by_clockIn", (q) =>
              q.gte("clockIn", start).lt("clockIn", end),
            )
            .collect();

    const inRange = candidates.filter((s) => {
      const date = berlinDateKey(s.clockIn);
      if (date < args.from || date > args.to) return false; // outside the Berlin dates asked for
      if (own && s.voided) return false; // removed shifts are an admin matter
      return args.locationId === undefined || s.locationId === args.locationId;
    });
    if (inRange.length > MAX_ROWS) return { tooMany: true, rows: [] };

    const names = new Map<string, string>();
    const nameOf = async (id: Id<"employees">) => {
      if (!names.has(id))
        names.set(id, (await ctx.db.get(id))?.name ?? "Unknown");
      return names.get(id)!;
    };

    const places = await placeNames(ctx);
    // Day totals per person (all places, before the place filter), for the 10-hour flag.
    const byDay = new Map<string, Doc<"shifts">[]>();
    for (const s of candidates) {
      if (s.voided) continue;
      const key = `${s.employeeId}|${berlinDateKey(s.clockIn)}`;
      byDay.set(key, [...(byDay.get(key) ?? []), s]);
    }
    const days = new Map<string, DayInfo>();
    for (const [key, list] of byDay) {
      const finished = finishedMs(list);
      const day: DayInfo = { finished };
      if (finished > DAILY_LIMIT_MS) {
        const [employeeId, date] = key.split("|") as [Id<"employees">, string];
        const check = await dayCheckFor(ctx, employeeId, date);
        if (checkCovers(check, finished))
          day.check = {
            reason: check.reason,
            byName: own ? "" : await nameOf(check.confirmedBy),
          };
      }
      days.set(key, day);
    }

    const rows = [];
    for (const s of inRange) {
      const date = berlinDateKey(s.clockIn);
      const day = days.get(`${s.employeeId}|${date}`);
      const history = [];
      for (const h of own ? [] : (s.history ?? []))
        history.push({
          action: h.action,
          byName: await nameOf(h.by),
          at: h.at,
          reason: h.reason,
          clockIn: h.clockIn,
          clockOut: h.clockOut,
          breaks: h.breaks,
          declaredBreakMin: h.declaredBreakMin,
        });
      rows.push({
        _id: s._id,
        employeeId: s.employeeId,
        name: await nameOf(s.employeeId),
        locationId: s.locationId,
        locationName:
          s.locationId !== undefined ? places.get(s.locationId) : undefined,
        date,
        clockIn: s.clockIn,
        clockOut: s.clockOut,
        source: s.source,
        edited: s.editedBy !== undefined,
        editReason: s.editReason,
        editedByName:
          !own && s.editedBy !== undefined ? await nameOf(s.editedBy) : undefined,
        originalClockIn: s.originalClockIn,
        originalClockOut: s.originalClockOut,
        voided: s.voided === true,
        ...(s.startClaim !== undefined && s.startClaim.decided === undefined
          ? { startAsked: s.startClaim.at }
          : {}),
        history: history.length > 0 ? history : undefined,
        breaks: timesOf(s.breaks),
        declaredBreakMin: s.declaredBreakMin,
        originalBreaks: s.originalBreaks,
        dayShifts: (byDay.get(`${s.employeeId}|${date}`) ?? []).map(toDayShift),
        dayCheck: day?.check,
      });
    }
    return { tooMany: false, rows: rows.sort((a, b) => a.clockIn - b.clockIn) };
  },
});

// ---------- Days over the 10-hour limit (ArbZG §3) ----------
// Never cut: the real times stay. An admin checks such a day and confirms it with a reason.

const longDayShape = v.object({
  employeeId: v.id("employees"),
  name: v.string(),
  date: v.string(),
  totalMs: v.number(), // finished working time: breaks and the legal minimum taken off
  breakMs: v.number(), // break time taken off the finished shifts
  shifts: v.array(
    v.object({
      _id: v.id("shifts"),
      clockIn: v.number(),
      clockOut: v.optional(v.number()),
      locationName: v.optional(v.string()),
    }),
  ),
});

/** Is a shift without a clock-out time still running (not a forgotten one, rule 9)? */
const isRunning = (s: Doc<"shifts">, now: number) =>
  s.clockOut === undefined && now - s.clockIn <= STALE_OPEN_SHIFT;

/**
 * Finished days over 10 hours in the last 31 days whose check is missing or no longer covers
 * the day. Days with a shift still running are left out (the dashboard warns about those
 * live; they come back here once that person clocks out). `now` can come from the page
 * (rounded), so the list follows the clock; without it the server's time at the last run is
 * used.
 */
export const longDays = query({
  args: { now: v.optional(v.number()) },
  returns: v.array(longDayShape),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const now = args.now ?? Date.now(); // only picks the window and what's still running
    const today = berlinDateKey(now);
    const firstDay = addDays(today, -30);
    const { start, end } = utcWindowForDates(firstDay, today);
    const all = await ctx.db
      .query("shifts")
      .withIndex("by_clockIn", (q) =>
        q.gte("clockIn", start).lt("clockIn", end),
      )
      .collect();
    const places = await placeNames(ctx);
    const byDay = new Map<string, Doc<"shifts">[]>();
    for (const s of all) {
      if (s.voided) continue;
      // The UTC window is generous; keep only days inside the 31 Berlin dates, or the oldest
      // day would be counted from a partial set of its shifts (wrong total).
      const day = berlinDateKey(s.clockIn);
      if (day < firstDay || day > today) continue;
      const key = `${s.employeeId}|${day}`;
      byDay.set(key, [...(byDay.get(key) ?? []), s]);
    }
    const rows = [];
    for (const [key, list] of byDay) {
      const total = finishedMs(list);
      if (total <= DAILY_LIMIT_MS) continue;
      if (list.some((s) => isRunning(s, now))) continue;
      const [employeeId, date] = key.split("|") as [Id<"employees">, string];
      if (checkCovers(await dayCheckFor(ctx, employeeId, date), total))
        continue;
      rows.push({
        employeeId,
        name: (await ctx.db.get(employeeId))?.name ?? "Unknown",
        date,
        totalMs: total,
        breakMs: finishedBreakMs(list),
        shifts: list
          .sort((a, b) => a.clockIn - b.clockIn)
          .map((s) => ({
            _id: s._id,
            clockIn: s.clockIn,
            clockOut: s.clockOut,
            locationName: s.locationId ? places.get(s.locationId) : undefined,
          })),
      });
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  },
});

/**
 * One person's day, for the long-day check opened from the Hours page (any date, so days
 * older than the dashboard's 31 days can be checked too). Same shape as a `longDays` row;
 * the dialog sees from the shifts whether one is still running.
 */
export const dayDetail = query({
  args: { employeeId: v.id("employees"), date: v.string() },
  returns: v.union(v.null(), longDayShape),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    if (!isDateKey(args.date)) throw new ConvexError("Pick a valid day");
    const employee = await ctx.db.get(args.employeeId);
    if (employee === null) return null;
    const list = (await shiftsOnDay(ctx, args.employeeId, args.date)).sort(
      (a, b) => a.clockIn - b.clockIn,
    );
    const places = await placeNames(ctx);
    return {
      employeeId: args.employeeId,
      name: employee.name,
      date: args.date,
      totalMs: finishedMs(list), // finished working time, as in `longDays`
      breakMs: finishedBreakMs(list),
      shifts: list.map((s) => ({
        _id: s._id,
        clockIn: s.clockIn,
        clockOut: s.clockOut,
        locationName: s.locationId ? places.get(s.locationId) : undefined,
      })),
    };
  },
});

/**
 * Confirm a day over 10 hours after checking it: who confirmed, when and why (audit), and the
 * total that was confirmed. Refused while a shift of that day is still running, when the day
 * isn't over 10 hours, or when its total changed since the dialog showed it (`seenTotalMs`).
 */
export const confirmLongDay = mutation({
  args: {
    employeeId: v.id("employees"),
    date: v.string(),
    reason: v.string(),
    seenTotalMs: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!isDateKey(args.date)) throw new ConvexError("Pick a valid day");
    const reason = cleanReason(args.reason);
    const list = await shiftsOnDay(ctx, args.employeeId, args.date);
    const now = Date.now();
    if (list.some((s) => isRunning(s, now)))
      throw new ConvexError(
        "They are still clocked in on this day. Check the day after they clock out.",
      );
    const total = finishedMs(list);
    if (total <= DAILY_LIMIT_MS)
      throw new ConvexError(
        "This day isn't over 10 hours, so there's nothing to confirm.",
      );
    if (total !== args.seenTotalMs)
      throw new ConvexError(
        "The times of this day changed while you were looking. Close and look again.",
      );
    const existing = await dayCheckFor(ctx, args.employeeId, args.date);
    const fields = {
      reason,
      confirmedBy: admin._id,
      confirmedAt: now,
      confirmedTotalMs: total,
    };
    if (existing) await ctx.db.patch(existing._id, fields);
    else
      await ctx.db.insert("dayChecks", {
        employeeId: args.employeeId,
        date: args.date,
        ...fields,
      });
    return null;
  },
});

// ---------- Manager edits (roadmap step 9) ----------
// Every change keeps an audit trail (rule 7) and passes the same checks (rule 10).

/**
 * A Berlin wall-clock moment typed by a manager: date "YYYY-MM-DD" + time "HH:mm".
 * `first` only matters for the hour that happens twice when the clocks go back in October:
 * true = the first one (summer time), false = the second (winter time).
 */
const wallClock = v.object({
  date: v.string(),
  time: v.string(),
  first: v.optional(v.boolean()),
});

const MAX_SHIFT = 16 * HOUR;

/**
 * Typed time → UTC ms. `keep` = the stored time of the field being edited: if the typed date
 * and minute are what it shows, it is kept exactly (seconds and summer/winter time included),
 * so saving an edit never moves a time the admin didn't touch.
 */
function toUtc(
  at: { date: string; time: string; first?: boolean },
  label: string,
  keep?: number,
): number {
  const ms = berlinWallToUtc(at.date, at.time, { keep, first: at.first });
  if (ms === "repeated") {
    throw new ConvexError(
      `${label}: ${at.time} happens twice that night (the clocks go back). Pick which one.`,
    );
  }
  if (ms === null) {
    throw new ConvexError(
      `${label}: that time doesn't exist (the clocks change that night) or isn't valid`,
    );
  }
  return ms;
}

/**
 * Typed clock-out → UTC ms. A clock-out that isn't after the clock-in on the typed date
 * means the next day (night shift 22:00–06:00 typed on one date, as on the Schedule).
 */
function toUtcEnd(
  clockIn: number,
  at: { date: string; time: string; first?: boolean },
  keep?: number,
): number {
  const { date } = berlinEndToUtc(clockIn, at.date, at.time, { keep, first: at.first });
  return toUtc({ ...at, date }, "Clock-out", keep);
}

function cleanReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < 3)
    throw new ConvexError("Write a reason (at least 3 characters)");
  if (trimmed.length > 200)
    throw new ConvexError("Keep the reason under 200 characters");
  return trimmed;
}

/** Whole minutes: typed times have no seconds, taps do (see the overlap check). */
const minuteOf = (ms: number) => Math.floor(ms / MINUTE);

/**
 * Rule 10: clock-out after clock-in, at most 16h, nothing in the future, no overlap with
 * another non-voided shift of the same employee, and at most one open shift each.
 */
async function assertValidShift(
  ctx: MutationCtx,
  employeeId: Id<"employees">,
  clockIn: number,
  clockOut: number | undefined,
  exceptShiftId?: Id<"shifts">,
) {
  const now = Date.now();
  if (clockIn > now) throw new ConvexError("Clock-in can't be in the future");
  if (clockOut !== undefined) {
    if (clockOut <= clockIn)
      throw new ConvexError("Clock-out must be after clock-in");
    if (clockOut > now)
      throw new ConvexError("Clock-out can't be in the future");
    if (clockOut - clockIn > MAX_SHIFT)
      throw new ConvexError("A shift can be at most 16 hours");
  } else if (now - clockIn > STALE_OPEN_SHIFT) {
    throw new ConvexError(
      "A shift without a clock-out time can't have started more than 12 hours ago. Add the clock-out time.",
    );
  }

  // Candidates that could overlap: shifts that started up to 16h before this one, plus any
  // open shift (which could have started earlier and still be running).
  const end = clockOut ?? Number.POSITIVE_INFINITY;
  const nearby = await ctx.db
    .query("shifts")
    .withIndex("by_employee_clockIn", (q) =>
      q
        .eq("employeeId", employeeId)
        .gte("clockIn", clockIn - MAX_SHIFT)
        .lt("clockIn", end),
    )
    .collect();
  const open = await ctx.db
    .query("shifts")
    .withIndex("by_employee_open", (q) =>
      q.eq("employeeId", employeeId).eq("clockOut", undefined),
    )
    .collect();

  const others = [...nearby, ...open].filter(
    (s) => !s.voided && s._id !== exceptShiftId,
  );
  // Compared in whole minutes: an admin types "13:00", but a tap-out in the same minute is
  // stored as e.g. 13:00:30. Seconds would make "08:00–13:00" and "13:00–…" look like an
  // overlap. At most a few seconds can then count twice, never a whole minute.
  const inMin = minuteOf(clockIn);
  const endMin = clockOut === undefined ? Number.POSITIVE_INFINITY : minuteOf(clockOut);
  for (const s of others) {
    const sEndMin =
      s.clockOut === undefined ? Number.POSITIVE_INFINITY : minuteOf(s.clockOut);
    if (minuteOf(s.clockIn) < endMin && inMin < sEndMin) {
      const when = `${formatDate(s.clockIn)} ${formatTime(s.clockIn)}`;
      throw new ConvexError(
        s.clockOut === undefined
          ? `This overlaps their shift from ${when}, which has no clock-out time yet. Add that clock-out time first.`
          : `This overlaps their worked shift on ${when}–${formatTime(s.clockOut)}. Change or remove that one first.`,
      );
    }
  }
  if (
    clockOut === undefined &&
    open.some((s) => !s.voided && s._id !== exceptShiftId)
  ) {
    throw new ConvexError("This person is still clocked in on another shift. Add that clock-out time first.");
  }
}

// ---------- Breaks typed by an admin ----------

/** A break typed in the Edit / Add worked shift dialog: Berlin "HH:mm" times. */
const typedBreak = v.object({
  start: v.string(),
  end: v.optional(v.string()), // missing = still on this break (only in a shift without clock-out)
});
type Break = { start: number; end?: number };

/**
 * A typed "HH:mm" inside a shift: the shift's start date or the next day (night shifts),
 * whichever lies between clock-in and the end (clock-out, or now). `keep` = the stored time,
 * kept exactly (seconds) when it still reads the same.
 */
function breakTimeToUtc(
  time: string,
  from: number,
  to: number,
  label: string,
  keep?: number,
): number {
  if (keep !== undefined && formatTime(keep) === time && keep >= from && keep <= to)
    return keep;
  const day = berlinDateKey(from);
  for (const date of [day, addDays(day, 1)]) {
    for (const ms of berlinToUtcOptions(date, time)) {
      if (minuteOf(ms) >= minuteOf(from) && ms <= to) return Math.max(ms, from);
    }
  }
  throw new ConvexError(
    `${label}: ${time} isn't inside the shift (${formatTime(from)}–${formatTime(to)}).`,
  );
}

/**
 * Breaks typed by an admin → stored breaks, checked: inside the shift, at least 1 minute,
 * no overlap, at most one still running (the last, only while the shift has no clock-out).
 * `old` = the stored breaks (by position), so untouched times keep their seconds and tap ids.
 */
function resolveBreaks(
  typed: { start: string; end?: string }[],
  clockIn: number,
  clockOut: number | undefined,
  now: number,
  old: NonNullable<Doc<"shifts">["breaks"]>,
): NonNullable<Doc<"shifts">["breaks"]> {
  if (typed.length > 20) throw new ConvexError("That's too many breaks for one shift");
  const end = clockOut ?? now;
  const out = typed.map((b, i) => {
    const label = `Break ${typed.length > 1 ? i + 1 : ""}`.trim();
    const was = old[i];
    const start = breakTimeToUtc(b.start, clockIn, end, `${label} start`, was?.start);
    if (b.end === undefined || b.end === "") {
      if (clockOut !== undefined)
        throw new ConvexError(`${label}: add when the break ended.`);
      if (i !== typed.length - 1)
        throw new ConvexError(`${label}: only the last break can still be running.`);
      return keepTapIds({ start }, was);
    }
    const stop = breakTimeToUtc(b.end, start, end, `${label} end`, was?.end);
    if (stop - start < MINUTE)
      throw new ConvexError(`${label}: a break must be at least 1 minute.`);
    return keepTapIds({ start, end: stop }, was);
  });
  const sorted = [...out].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    const prevEnd = sorted[i - 1].end ?? Number.POSITIVE_INFINITY;
    if (minuteOf(sorted[i].start) < minuteOf(prevEnd))
      throw new ConvexError(
        `Breaks overlap (${formatTime(sorted[i - 1].start)} and ${formatTime(sorted[i].start)}). Change one of them.`,
      );
  }
  return sorted;
}

/** A break's tap ids stay only while its time is unchanged (they say which tap recorded it). */
function keepTapIds(
  b: Break,
  was: NonNullable<Doc<"shifts">["breaks"]>[number] | undefined,
): NonNullable<Doc<"shifts">["breaks"]>[number] {
  return {
    start: b.start,
    ...(b.end !== undefined ? { end: b.end } : {}),
    ...(was?.startTapId !== undefined && was.start === b.start
      ? { startTapId: was.startTapId }
      : {}),
    ...(was?.endTapId !== undefined && b.end !== undefined && was.end === b.end
      ? { endTapId: was.endTapId }
      : {}),
  };
}

/** Stored breaks still fit the (possibly changed) shift times? Used when breaks aren't sent. */
function assertBreaksInside(breaks: Break[], clockIn: number, clockOut: number | undefined) {
  for (const b of breaks) {
    const outside =
      b.start < clockIn ||
      (clockOut !== undefined && (b.end ?? b.start) > clockOut);
    if (outside)
      throw new ConvexError(
        `The break at ${formatTime(b.start)} is outside the new times. Change the breaks too.`,
      );
  }
}

/** Declared break minutes typed by an admin: a whole number from 0 to 240, shorter than the shift. */
function cleanDeclared(
  minutes: number,
  clockIn: number,
  clockOut: number | undefined,
): number {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 240)
    throw new ConvexError("Declared break: whole minutes from 0 to 240");
  if (clockOut === undefined && minutes > 0)
    throw new ConvexError("Declared break: only for a shift with a clock-out time");
  if (clockOut !== undefined && minutes * MINUTE >= clockOut - clockIn)
    throw new ConvexError("Declared break: must be shorter than the shift");
  return minutes;
}

async function getEditableShift(
  ctx: MutationCtx,
  shiftId: Id<"shifts">,
): Promise<Doc<"shifts">> {
  const shift = await ctx.db.get(shiftId);
  if (shift === null) throw new ConvexError("This shift isn't there any more. Close and look again.");
  if (shift.voided)
    throw new ConvexError("This shift was removed and can't be changed");
  return shift;
}

type HistoryItem = NonNullable<Doc<"shifts">["history"]>[number];

/**
 * The shift's change history with one more entry. A shift changed before the history
 * existed starts with its last recorded change (editedBy/At/Reason), so that isn't lost.
 */
function withHistory(shift: Doc<"shifts">, entry: HistoryItem): HistoryItem[] {
  const earlier = [...(shift.history ?? [])];
  if (
    earlier.length === 0 &&
    shift.editedBy !== undefined &&
    shift.editedAt !== undefined &&
    shift.editReason !== undefined
  ) {
    earlier.push({
      action:
        shift.source === "manual" && shift.originalClockIn === undefined
          ? "add"
          : "edit",
      by: shift.editedBy,
      at: shift.editedAt,
      reason: shift.editReason,
      clockIn: shift.clockIn,
      clockOut: shift.clockOut,
    });
  }
  return [...earlier, entry];
}

/** Break fields of a history snapshot / original copy (times only). */
function breakSnapshot(
  breaks: Doc<"shifts">["breaks"],
  declaredBreakMin: number | undefined,
) {
  return {
    breaks: (breaks ?? []).map((b) => ({ start: b.start, end: b.end })),
    ...(declaredBreakMin !== undefined ? { declaredBreakMin } : {}),
  };
}

/** Rule 7 for breaks: on the first admin change, keep the breaks as they were. */
function originalBreaksOf(shift: Doc<"shifts">) {
  return shift.originalBreaks === undefined
    ? { originalBreaks: breakSnapshot(shift.breaks, shift.declaredBreakMin) }
    : {};
}

/**
 * Change a shift's times. Leave clockOut out to keep it open (still working). `seen` = the
 * times the dialog was opened with: if the shift changed since (a tap, another admin), the
 * edit is refused instead of overwriting it.
 */
export const edit = mutation({
  args: {
    shiftId: v.id("shifts"),
    clockIn: wallClock,
    clockOut: v.optional(wallClock),
    reason: v.string(),
    seen: v.object({
      clockIn: v.number(),
      clockOut: v.optional(v.number()),
      // The breaks the dialog showed (missing from older pages = not checked).
      breaks: v.optional(v.array(breakTimes)),
    }),
    // The whole list of breaks after the edit. Missing = leave the breaks as they are.
    breaks: v.optional(v.array(typedBreak)),
    // Declared break minutes; null = remove it; missing = leave it.
    declaredBreakMin: v.optional(v.union(v.number(), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const manager = await requireAdmin(ctx);
    const shift = await getEditableShift(ctx, args.shiftId);
    if (
      shift.clockIn !== args.seen.clockIn ||
      shift.clockOut !== args.seen.clockOut
    )
      throw new ConvexError(
        "This shift changed while you were editing (for example, they tapped out). Close and look again.",
      );
    if (
      args.seen.breaks !== undefined &&
      JSON.stringify(args.seen.breaks) !==
        JSON.stringify(breakSnapshot(shift.breaks, undefined).breaks)
    )
      throw new ConvexError(
        "Their breaks changed while you were editing (for example, they tapped a break). Close and look again.",
      );
    const reason = cleanReason(args.reason);
    const clockIn = toUtc(args.clockIn, "Clock-in", shift.clockIn);
    const clockOut = args.clockOut
      ? toUtcEnd(clockIn, args.clockOut, shift.clockOut)
      : undefined;
    await assertValidShift(ctx, shift.employeeId, clockIn, clockOut, shift._id);

    const at = Date.now();
    let breaks: Doc<"shifts">["breaks"];
    if (args.breaks !== undefined) {
      breaks = resolveBreaks(args.breaks, clockIn, clockOut, at, shift.breaks ?? []);
    } else {
      // Not sent: keep them; a running break ends at a newly typed clock-out (as on a tap).
      breaks = shift.breaks?.map((b) =>
        b.end === undefined && clockOut !== undefined ? { ...b, end: clockOut } : b,
      );
      assertBreaksInside(breaks ?? [], clockIn, clockOut);
    }
    const declaredBreakMin =
      args.declaredBreakMin === undefined
        ? shift.declaredBreakMin
        : args.declaredBreakMin === null
          ? undefined
          : cleanDeclared(args.declaredBreakMin, clockIn, clockOut);
    await ctx.db.patch(shift._id, {
      clockIn,
      clockOut,
      breaks: breaks !== undefined && breaks.length > 0 ? breaks : undefined,
      declaredBreakMin,
      ...originalBreaksOf(shift),
      // First edit: keep what was originally recorded (rule 7). Later edits leave it alone.
      ...(shift.originalClockIn === undefined
        ? { originalClockIn: shift.clockIn, originalClockOut: shift.clockOut }
        : {}),
      editedBy: manager._id,
      editedAt: at,
      editReason: reason,
      history: withHistory(shift, {
        action: "edit",
        by: manager._id,
        at,
        reason,
        clockIn,
        clockOut,
        ...breakSnapshot(breaks, declaredBreakMin),
      }),
    });
    return null;
  },
});

/** Add a shift by hand (e.g. phone battery dead). Leave clockOut out if they're still working. */
export const addManual = mutation({
  args: {
    employeeId: v.id("employees"),
    locationId: v.optional(v.id("locations")), // where they worked
    clockIn: wallClock,
    clockOut: v.optional(wallClock),
    reason: v.string(),
    breaks: v.optional(v.array(typedBreak)),
    declaredBreakMin: v.optional(v.number()),
  },
  returns: v.id("shifts"),
  handler: async (ctx, args) => {
    const manager = await requireAdmin(ctx);
    const employee = await ctx.db.get(args.employeeId);
    if (employee === null) throw new ConvexError("This person isn't in the staff list any more");
    if (args.locationId !== undefined) {
      const place = await ctx.db.get(args.locationId);
      if (place === null || !place.active)
        throw new ConvexError("That place doesn't exist any more");
    }
    const reason = cleanReason(args.reason);
    const clockIn = toUtc(args.clockIn, "Clock-in");
    const clockOut = args.clockOut
      ? toUtcEnd(clockIn, args.clockOut)
      : undefined;
    await assertValidShift(ctx, employee._id, clockIn, clockOut);

    const at = Date.now();
    const breaks =
      args.breaks !== undefined && args.breaks.length > 0
        ? resolveBreaks(args.breaks, clockIn, clockOut, at, [])
        : undefined;
    const declaredBreakMin =
      args.declaredBreakMin !== undefined
        ? cleanDeclared(args.declaredBreakMin, clockIn, clockOut)
        : undefined;
    return await ctx.db.insert("shifts", {
      employeeId: employee._id,
      locationId: args.locationId,
      clockIn,
      clockOut,
      source: "manual",
      ...(breaks !== undefined ? { breaks } : {}),
      ...(declaredBreakMin !== undefined ? { declaredBreakMin } : {}),
      editedBy: manager._id,
      editedAt: at,
      editReason: reason,
      history: [
        {
          action: "add",
          by: manager._id,
          at,
          reason,
          clockIn,
          clockOut,
          ...breakSnapshot(breaks, declaredBreakMin),
        },
      ],
    });
  },
});

/** Void a shift (e.g. a duplicate). It stays in the history but never counts (rule 6). */
export const voidShift = mutation({
  args: { shiftId: v.id("shifts"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const manager = await requireAdmin(ctx);
    const shift = await getEditableShift(ctx, args.shiftId);
    const reason = cleanReason(args.reason);
    const at = Date.now();
    await ctx.db.patch(shift._id, {
      voided: true,
      ...(shift.originalClockIn === undefined
        ? { originalClockIn: shift.clockIn, originalClockOut: shift.clockOut }
        : {}),
      ...originalBreaksOf(shift),
      editedBy: manager._id,
      editedAt: at,
      editReason: reason,
      history: withHistory(shift, {
        action: "remove",
        by: manager._id,
        at,
        reason,
        clockIn: shift.clockIn,
        clockOut: shift.clockOut,
        ...breakSnapshot(shift.breaks, shift.declaredBreakMin),
      }),
    });
    return null;
  },
});

// ---------- "Break taken?" on the clock-out receipt (ArbZG §4) ----------

/** How long after clocking out the worker can still answer "Break taken?" themselves. */
const DECLARE_WINDOW = 10 * MINUTE;

/**
 * The worker's answer to "Break taken?" (None · 15 · 30 · 45 min) right after clocking out a
 * shift of over 6 hours without a tapped break. Only their own shift, only within 10 minutes of
 * its clock-out (server time), never after an admin changed it; they can change the answer in
 * that time. The legal minimum still applies on top (lib/breaks.ts). Returns the shift's paid
 * time after the answer.
 */
export const declareBreak = mutation({
  args: { shiftId: v.id("shifts"), minutes: v.number() },
  returns: v.object({
    netMs: v.number(),
    breakMs: v.number(),
    legalMs: v.number(),
    dayTotalMs: v.number(),
  }),
  handler: async (ctx, args) => {
    const me = await requireEmployee(ctx);
    const shift = await ctx.db.get(args.shiftId);
    // Same answer for someone else's shift as for a missing one: nothing to learn from it.
    if (shift === null || shift.employeeId !== me._id || shift.voided)
      throw new ConvexError("This shift isn't there any more.");
    if (shift.clockOut === undefined)
      throw new ConvexError("Clock out first, then say how long your break was.");
    const now = Date.now();
    if (now - shift.clockOut > DECLARE_WINDOW)
      throw new ConvexError(
        "It's too late to change this here. Tell your manager how long your break was.",
      );
    if (shift.editedBy !== undefined)
      throw new ConvexError(
        "Your manager has already changed this shift. Tell them how long your break was.",
      );
    if ((shift.breaks ?? []).length > 0)
      throw new ConvexError("Your breaks were already recorded with the sticker.");
    if (!(DECLARE_CHOICES as readonly number[]).includes(args.minutes))
      throw new ConvexError("Pick None, 15, 30 or 45 minutes.");
    if (args.minutes * MINUTE >= shift.clockOut - shift.clockIn)
      throw new ConvexError("That break is longer than the shift.");
    await ctx.db.patch(shift._id, { declaredBreakMin: args.minutes });
    const day = await shiftsOnDay(ctx, me._id, berlinDateKey(shift.clockIn));
    const days = dayBreakdown(day, now);
    const mine = days.shifts.find((p) => p.shift._id === shift._id);
    return {
      netMs: mine?.netMs ?? 0,
      breakMs: mine?.breakMs ?? 0,
      legalMs: mine?.legalMs ?? 0,
      dayTotalMs: days.netMs,
    };
  },
});

/**
 * "Did you start earlier?" (Nilesh 2026-11-20): the worker forgot to tap in and tapped when
 * they remembered. They say when they really started ("HH:mm", Berlin time, on the day they
 * tapped in, or the day before for a night shift). Nothing changes yet: the request waits for
 * an admin (decideStart), so clock times still only come from the server or an audited admin
 * edit (rules 1 and 7). Own open shift only, before any admin change; can be changed while
 * nobody has decided.
 */
export const claimStart = mutation({
  args: { shiftId: v.id("shifts"), time: v.string() },
  returns: v.object({ at: v.number() }),
  handler: async (ctx, args) => {
    const me = await requireEmployee(ctx);
    const shift = await ctx.db.get(args.shiftId);
    if (shift === null || shift.employeeId !== me._id || shift.voided)
      throw new ConvexError("This shift isn't there any more.");
    if (shift.clockOut !== undefined)
      throw new ConvexError("This shift is already finished. Tell your manager when you started.");
    if (shift.editedBy !== undefined || shift.startClaim?.decided !== undefined)
      throw new ConvexError("Your manager has already looked at this shift. Tell them when you started.");
    if (!/^\d{2}:\d{2}$/.test(args.time)) throw new ConvexError("Type the time as HH:mm, e.g. 10:00.");
    const day = berlinDateKey(shift.clockIn);
    let at = berlinWallToUtc(day, args.time, { first: false });
    if (typeof at === "number" && at >= shift.clockIn)
      at = berlinWallToUtc(addDays(day, -1), args.time, { first: false }); // night shift
    if (typeof at !== "number")
      throw new ConvexError("That time doesn't exist (the clocks change that night).");
    if (at >= shift.clockIn)
      throw new ConvexError("Pick a time before you tapped in.");
    if (shift.clockIn - at > STALE_OPEN_SHIFT)
      throw new ConvexError("That is more than 12 hours before you tapped in. Tell your manager.");
    const before = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) =>
        q.eq("employeeId", me._id).gte("clockIn", at - LONG_OPEN_SHIFT).lt("clockIn", shift.clockIn),
      )
      .collect();
    if (before.some((s) => !s.voided && s._id !== shift._id && (s.clockOut ?? shift.clockIn) > at))
      throw new ConvexError("That overlaps an earlier shift of yours. Tell your manager.");
    const planStart =
      shift.locationId !== undefined
        ? await latePlanFor(ctx, me._id, shift.locationId, shift.clockIn)
        : undefined;
    await ctx.db.patch(shift._id, {
      startClaim: { at, askedAt: Date.now(), ...(planStart !== undefined ? { planStart } : {}) },
    });
    return { at };
  },
});

/**
 * Admin dashboard: "Started earlier?" requests nobody has decided yet. `from` comes from the
 * page (no Date.now() in queries); requests on shifts that started before it are left out.
 */
export const startRequests = query({
  args: { from: v.number() },
  returns: v.array(
    v.object({
      shiftId: v.id("shifts"),
      employeeId: v.id("employees"),
      name: v.string(),
      locationName: v.optional(v.string()),
      clockIn: v.number(),
      clockOut: v.optional(v.number()),
      at: v.number(),
      askedAt: v.number(),
      planStart: v.optional(v.number()),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const places = await placeNames(ctx);
    const rows = await ctx.db
      .query("shifts")
      .withIndex("by_clockIn", (q) => q.gte("clockIn", args.from))
      .collect();
    const out = [];
    for (const s of rows) {
      if (s.voided || s.startClaim === undefined || s.startClaim.decided !== undefined) continue;
      const person = await ctx.db.get(s.employeeId);
      out.push({
        shiftId: s._id,
        employeeId: s.employeeId,
        name: person?.name ?? "?",
        locationName: s.locationId !== undefined ? places.get(s.locationId) : undefined,
        clockIn: s.clockIn,
        clockOut: s.clockOut,
        at: s.startClaim.at,
        askedAt: s.startClaim.askedAt,
        planStart: s.startClaim.planStart,
      });
    }
    return out;
  },
});

/**
 * Admin answers a "Started earlier?" request. Approve = the clock-in becomes the asked time,
 * as an audited admin edit (originals kept, history, reason; rules 7 and 10). Decline = the
 * clock-in stays; the decision is kept on the request. `seenClockIn` refuses a stale page.
 */
export const decideStart = mutation({
  args: {
    shiftId: v.id("shifts"),
    approve: v.boolean(),
    reason: v.string(),
    seenClockIn: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const shift = await getEditableShift(ctx, args.shiftId);
    const claim = shift.startClaim;
    if (claim === undefined || claim.decided !== undefined)
      throw new ConvexError("Someone has already answered this request.");
    if (shift.clockIn !== args.seenClockIn)
      throw new ConvexError(
        "This shift changed while you were looking. Close and look again.",
      );
    const at = Date.now();
    const decided = { approved: args.approve, by: admin._id, at };
    if (!args.approve) {
      await ctx.db.patch(shift._id, { startClaim: { ...claim, decided } });
      return null;
    }
    const reason = cleanReason(args.reason);
    await assertValidShift(ctx, shift.employeeId, claim.at, shift.clockOut, shift._id);
    await ctx.db.patch(shift._id, {
      clockIn: claim.at,
      startClaim: { ...claim, decided },
      ...originalBreaksOf(shift),
      ...(shift.originalClockIn === undefined
        ? { originalClockIn: shift.clockIn, originalClockOut: shift.clockOut }
        : {}),
      editedBy: admin._id,
      editedAt: at,
      editReason: reason,
      history: withHistory(shift, {
        action: "edit",
        by: admin._id,
        at,
        reason,
        clockIn: claim.at,
        clockOut: shift.clockOut,
        ...breakSnapshot(shift.breaks, shift.declaredBreakMin),
      }),
    });
    return null;
  },
});

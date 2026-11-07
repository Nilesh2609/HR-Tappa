import { ConvexError, v } from "convex/values";
import {
  addDays,
  berlinDateKey,
  berlinToUtc,
  daysBetween,
  formatDate,
  formatTime,
  isDateKey,
  utcWindowForDates,
} from "../lib/time";
import { DAILY_LIMIT_MS, dayTotalMs } from "../lib/worktime";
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
 * Called by /tap when a worker taps the NFC sticker. Toggles their shift using server time.
 *
 * - Clocked in → clocks out.  Not clocked in → clocks in.
 * - Clocked in at ANOTHER place (e.g. forgot to tap out at the Hotel, now taps the Gasthaus
 *   sticker) → returns "other_place" and changes nothing. The worker then picks
 *   `otherPlace: "switch"` (clock out there and in here) or `"clockOut"` (just clock out there).
 *   Both use server time at the moment they press the button (rule 1).
 * - Last clock event < 2 min ago → returns "confirm"; the page calls again with confirm: true.
 * - Open shift older than 12h (forgot to clock out) → starts a new shift and leaves the old one
 *   open and flagged for the manager. Never auto-closes it, so no fake 24h shift is recorded.
 */
export const tap = mutation({
  args: {
    token: v.string(),
    confirm: v.optional(v.boolean()),
    // Answer to "other_place". Ignored if they're no longer clocked in at another place.
    otherPlace: v.optional(v.union(v.literal("switch"), v.literal("clockOut"))),
  },
  returns: v.union(
    v.object({
      status: v.literal("clocked_in"),
      at: v.number(),
      locationName: v.string(),
      forgotClockOutSince: v.optional(v.number()),
      earlierTodayMs: v.number(), // already worked today (split days), for "3h more"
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
    }),
    v.object({
      status: v.literal("other_place"),
      at: v.number(), // server time of this tap
      openSince: v.number(),
      openPlaceName: v.string(), // where they are still clocked in
      hereName: v.string(), // the sticker they just tapped
    }),
    v.object({
      status: v.literal("confirm"),
      wouldClock: v.union(v.literal("in"), v.literal("out")),
      lastEventAt: v.number(),
      lastPlaceName: v.optional(v.string()),
      minutesAgo: v.number(), // from server time, so a wrong phone clock can't skew it
    }),
    v.object({ status: v.literal("invalid_tag") }),
  ),
  handler: async (ctx, args) => {
    const employee = await requireEmployee(ctx); // signed in, linked, active
    const now = Date.now(); // server time only (rule 1)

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
    const currentShift =
      open !== null && now - open.clockIn <= STALE_OPEN_SHIFT ? open : null;

    // Clocked in at another place? Ask first instead of silently clocking out there.
    // (Old shifts without a place count as "here".) This comes before the double-tap
    // guard: a different sticker is never the phone reading the same chip twice.
    if (
      currentShift !== null &&
      currentShift.locationId !== undefined &&
      currentShift.locationId !== location._id
    ) {
      const elsewhere = currentShift;
      const elsewhereName =
        (await placeName(elsewhere.locationId)) ?? "another place";
      if (args.otherPlace === undefined) {
        return {
          status: "other_place" as const,
          at: now,
          openSince: elsewhere.clockIn,
          openPlaceName: elsewhereName,
          hereName: location.name,
        };
      }
      await ctx.db.patch(elsewhere._id, { clockOut: now });
      if (args.otherPlace === "clockOut") {
        const day = await shiftsOnDay(
          ctx,
          employee._id,
          berlinDateKey(elsewhere.clockIn),
        );
        return {
          status: "clocked_out" as const,
          at: now,
          clockIn: elsewhere.clockIn,
          locationName: elsewhereName,
          stickerName: location.name,
          dayTotalMs: dayTotalMs(day, now),
        };
      }
      // "switch": the closed shift now has its clock-out, so it counts in today's total.
      const earlier = await shiftsOnDay(ctx, employee._id, berlinDateKey(now));
      await ctx.db.insert("shifts", {
        employeeId: employee._id,
        locationId: location._id,
        clockIn: now,
        source: "nfc",
      });
      return {
        status: "clocked_in" as const,
        at: now,
        locationName: location.name,
        earlierTodayMs: dayTotalMs(earlier, now),
        closedElsewhere: {
          locationName: elsewhereName,
          clockIn: elsewhere.clockIn,
        },
      };
    }

    // Double-tap guard: when was their last clock-in or clock-out?
    const latest = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) => q.eq("employeeId", employee._id))
      .order("desc")
      .filter((q) => q.neq(q.field("voided"), true))
      .first();
    if (latest !== null && !args.confirm) {
      const lastEventAt = latest.clockOut ?? latest.clockIn;
      if (now - lastEventAt < DOUBLE_TAP_WINDOW) {
        return {
          status: "confirm" as const,
          wouldClock:
            currentShift !== null ? ("out" as const) : ("in" as const),
          lastEventAt,
          lastPlaceName: await placeName(latest.locationId),
          minutesAgo: Math.floor((now - lastEventAt) / MINUTE),
        };
      }
    }

    if (currentShift !== null) {
      await ctx.db.patch(currentShift._id, { clockOut: now });
      const day = await shiftsOnDay(
        ctx,
        employee._id,
        berlinDateKey(currentShift.clockIn),
      );
      return {
        status: "clocked_out" as const,
        at: now,
        clockIn: currentShift.clockIn,
        // The shift's own place (same as this sticker, or an old shift without a place).
        locationName:
          (await placeName(currentShift.locationId)) ?? location.name,
        dayTotalMs: dayTotalMs(day, now),
      };
    }
    const earlier = await shiftsOnDay(ctx, employee._id, berlinDateKey(now));

    await ctx.db.insert("shifts", {
      employeeId: employee._id,
      locationId: location._id,
      clockIn: now,
      source: "nfc",
    });
    return {
      status: "clocked_in" as const,
      at: now,
      locationName: location.name,
      // Set when an old open shift was left for the manager to fix.
      ...(open !== null ? { forgotClockOutSince: open.clockIn } : {}),
      earlierTodayMs: dayTotalMs(earlier, now),
    };
  },
});

/**
 * The signed-in person's own shifts from the last ~6 weeks (enough for "this week",
 * "this month" and a recent list). Workers can only ever see themselves (rule 5).
 * Voided shifts are left out; the manager's user id isn't exposed, only that it was changed.
 */
const myShift = v.object({
  _id: v.id("shifts"),
  clockIn: v.number(),
  clockOut: v.optional(v.number()),
  source: v.union(v.literal("nfc"), v.literal("manual")),
  changedByManager: v.boolean(),
  changeReason: v.optional(v.string()),
  locationName: v.optional(v.string()), // where they tapped (Gasthaus, Hotel, …)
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
      source: s.source,
      changedByManager: s.editedBy !== undefined,
      changeReason: s.editReason,
      locationName:
        s.locationId !== undefined ? places.get(s.locationId) : undefined,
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
      dayDoneMs: v.number(), // their other, finished shifts of the same day (split days)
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
        const dayDoneMs = sameDay
          .filter((x) => x._id !== s._id && x.clockOut !== undefined)
          .reduce((sum, x) => sum + (x.clockOut! - x.clockIn), 0);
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
          dayDoneMs,
        });
      }
    }
    return rows.sort((a, b) => a.clockIn - b.clockIn); // longest-running first
  },
});

/** Longest range the hours table loads at once (about 3 months). */
const MAX_RANGE_DAYS = 93;

/**
 * Manager hours table: shifts whose Berlin start date (rule 3) is between `from` and `to`
 * (inclusive, "YYYY-MM-DD"), optionally for one employee and/or one place (where the shift
 * was tapped or, for manual shifts, the place the manager chose). Includes voided shifts so the
 * page can show them on request; totals never count them.
 */
export const list = query({
  args: {
    from: v.string(),
    to: v.string(),
    employeeId: v.optional(v.id("employees")),
    locationId: v.optional(v.id("locations")),
  },
  returns: v.array(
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
      // The whole day of this person (all places), for the 10-hour flag.
      dayTotalMs: v.number(),
      dayCheck: v.optional(
        v.object({ reason: v.string(), byName: v.string() }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    if (!isDateKey(args.from) || !isDateKey(args.to))
      throw new ConvexError("Pick valid dates");
    const span = daysBetween(args.from, args.to);
    if (span < 0)
      throw new ConvexError("The start date must be before the end date");
    if (span >= MAX_RANGE_DAYS)
      throw new ConvexError("Pick a range of 3 months or less");

    const { start, end } = utcWindowForDates(args.from, args.to);
    const employeeId = args.employeeId;
    const candidates =
      employeeId !== undefined
        ? await ctx.db
            .query("shifts")
            .withIndex("by_employee_clockIn", (q) =>
              q
                .eq("employeeId", employeeId)
                .gte("clockIn", start)
                .lt("clockIn", end),
            )
            .collect()
        : await ctx.db
            .query("shifts")
            .withIndex("by_clockIn", (q) =>
              q.gte("clockIn", start).lt("clockIn", end),
            )
            .collect();

    const names = new Map<string, string>();
    const nameOf = async (id: Id<"employees">) => {
      if (!names.has(id))
        names.set(id, (await ctx.db.get(id))?.name ?? "Unknown");
      return names.get(id)!;
    };

    const places = await placeNames(ctx);
    // Day totals per person (all places, before the place filter), for the 10-hour flag.
    const now = Date.now(); // only to count a running shift so far; nothing is stored
    const byDay = new Map<string, Doc<"shifts">[]>();
    for (const s of candidates) {
      if (s.voided) continue;
      const key = `${s.employeeId}|${berlinDateKey(s.clockIn)}`;
      byDay.set(key, [...(byDay.get(key) ?? []), s]);
    }
    const checks = new Map<string, { reason: string; byName: string }>();
    for (const [key, list] of byDay) {
      if (dayTotalMs(list, now) <= DAILY_LIMIT_MS) continue;
      const [employeeId, date] = key.split("|") as [Id<"employees">, string];
      const check = await ctx.db
        .query("dayChecks")
        .withIndex("by_employee_date", (q) =>
          q.eq("employeeId", employeeId).eq("date", date),
        )
        .first();
      if (check)
        checks.set(key, {
          reason: check.reason,
          byName: await nameOf(check.confirmedBy),
        });
    }
    const rows = [];
    for (const s of candidates) {
      const date = berlinDateKey(s.clockIn);
      if (date < args.from || date > args.to) continue; // outside the Berlin dates asked for
      if (args.locationId !== undefined && s.locationId !== args.locationId)
        continue;
      const dayKey = `${s.employeeId}|${date}`;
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
          s.editedBy !== undefined ? await nameOf(s.editedBy) : undefined,
        originalClockIn: s.originalClockIn,
        originalClockOut: s.originalClockOut,
        voided: s.voided === true,
        dayTotalMs: dayTotalMs(byDay.get(dayKey) ?? [], now),
        dayCheck: checks.get(dayKey),
      });
    }
    return rows.sort((a, b) => a.clockIn - b.clockIn);
  },
});

// ---------- Days over the 10-hour limit (ArbZG §3) ----------
// Never cut: the real times stay. An admin checks such a day and confirms it with a reason.

/** Finished days over 10 hours in the last 31 days that nobody has confirmed yet. */
export const longDays = query({
  args: {},
  returns: v.array(
    v.object({
      employeeId: v.id("employees"),
      name: v.string(),
      date: v.string(),
      totalMs: v.number(),
      shifts: v.array(
        v.object({
          _id: v.id("shifts"),
          clockIn: v.number(),
          clockOut: v.optional(v.number()),
          locationName: v.optional(v.string()),
        }),
      ),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const today = berlinDateKey(Date.now()); // only picks the window
    const { start, end } = utcWindowForDates(addDays(today, -30), today);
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
      const key = `${s.employeeId}|${berlinDateKey(s.clockIn)}`;
      byDay.set(key, [...(byDay.get(key) ?? []), s]);
    }
    const rows = [];
    for (const [key, list] of byDay) {
      // Only finished time counts here; a day still running shows live on the dashboard.
      const total = list
        .filter((s) => s.clockOut !== undefined)
        .reduce((sum, s) => sum + (s.clockOut! - s.clockIn), 0);
      if (total <= DAILY_LIMIT_MS) continue;
      const [employeeId, date] = key.split("|") as [Id<"employees">, string];
      const checked = await ctx.db
        .query("dayChecks")
        .withIndex("by_employee_date", (q) =>
          q.eq("employeeId", employeeId).eq("date", date),
        )
        .first();
      if (checked) continue;
      rows.push({
        employeeId,
        name: (await ctx.db.get(employeeId))?.name ?? "Unknown",
        date,
        totalMs: total,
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
 * older than the dashboard's 31 days can be checked too). Same shape as a `longDays` row.
 */
export const dayDetail = query({
  args: { employeeId: v.id("employees"), date: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      employeeId: v.id("employees"),
      name: v.string(),
      date: v.string(),
      totalMs: v.number(),
      shifts: v.array(
        v.object({
          _id: v.id("shifts"),
          clockIn: v.number(),
          clockOut: v.optional(v.number()),
          locationName: v.optional(v.string()),
        }),
      ),
    }),
  ),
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
      // Finished time only, as in `longDays`.
      totalMs: list
        .filter((s) => s.clockOut !== undefined)
        .reduce((sum, s) => sum + (s.clockOut! - s.clockIn), 0),
      shifts: list.map((s) => ({
        _id: s._id,
        clockIn: s.clockIn,
        clockOut: s.clockOut,
        locationName: s.locationId ? places.get(s.locationId) : undefined,
      })),
    };
  },
});

/** Confirm a day over 10 hours after checking it: who confirmed, when and why (audit). */
export const confirmLongDay = mutation({
  args: { employeeId: v.id("employees"), date: v.string(), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!isDateKey(args.date)) throw new ConvexError("Pick a valid day");
    const reason = cleanReason(args.reason);
    const existing = await ctx.db
      .query("dayChecks")
      .withIndex("by_employee_date", (q) =>
        q.eq("employeeId", args.employeeId).eq("date", args.date),
      )
      .first();
    const fields = {
      reason,
      confirmedBy: admin._id,
      confirmedAt: Date.now(),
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

/** A Berlin wall-clock moment typed by a manager: date "YYYY-MM-DD" + time "HH:mm". */
const wallClock = v.object({ date: v.string(), time: v.string() });

const MAX_SHIFT = 16 * HOUR;

function toUtc(at: { date: string; time: string }, label: string): number {
  const ms = berlinToUtc(at.date, at.time);
  if (ms === null) {
    throw new ConvexError(
      `${label}: that time doesn't exist (the clocks change that night) or isn't valid`,
    );
  }
  return ms;
}

function cleanReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < 3)
    throw new ConvexError("Write a reason (at least 3 characters)");
  if (trimmed.length > 200)
    throw new ConvexError("Keep the reason under 200 characters");
  return trimmed;
}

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
  for (const s of others) {
    const sEnd = s.clockOut ?? Number.POSITIVE_INFINITY;
    if (s.clockIn < end && clockIn < sEnd) {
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

/** Change a shift's times. Leave clockOut out to keep it open (still working). */
export const edit = mutation({
  args: {
    shiftId: v.id("shifts"),
    clockIn: wallClock,
    clockOut: v.optional(wallClock),
    reason: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const manager = await requireAdmin(ctx);
    const shift = await getEditableShift(ctx, args.shiftId);
    const reason = cleanReason(args.reason);
    const clockIn = toUtc(args.clockIn, "Clock-in");
    const clockOut = args.clockOut
      ? toUtc(args.clockOut, "Clock-out")
      : undefined;
    await assertValidShift(ctx, shift.employeeId, clockIn, clockOut, shift._id);

    await ctx.db.patch(shift._id, {
      clockIn,
      clockOut,
      // First edit: keep what was originally recorded (rule 7). Later edits leave it alone.
      ...(shift.originalClockIn === undefined
        ? { originalClockIn: shift.clockIn, originalClockOut: shift.clockOut }
        : {}),
      editedBy: manager._id,
      editedAt: Date.now(),
      editReason: reason,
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
      ? toUtc(args.clockOut, "Clock-out")
      : undefined;
    await assertValidShift(ctx, employee._id, clockIn, clockOut);

    return await ctx.db.insert("shifts", {
      employeeId: employee._id,
      locationId: args.locationId,
      clockIn,
      clockOut,
      source: "manual",
      editedBy: manager._id,
      editedAt: Date.now(),
      editReason: reason,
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
    await ctx.db.patch(shift._id, {
      voided: true,
      ...(shift.originalClockIn === undefined
        ? { originalClockIn: shift.clockIn, originalClockOut: shift.clockOut }
        : {}),
      editedBy: manager._id,
      editedAt: Date.now(),
      editReason: reason,
    });
    return null;
  },
});

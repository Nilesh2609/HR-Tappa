import { ConvexError, v } from "convex/values";
import {
  berlinDateKey,
  daysBetween,
  isDateKey,
  utcWindowForDates,
} from "../lib/time";
import type { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireEmployee, requireManager } from "./lib/auth";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Taps closer together than this ask "are you sure?" instead of toggling (rule 8). */
const DOUBLE_TAP_WINDOW = 2 * MINUTE;
/** An open shift older than this is treated as a forgotten clock-out (rule 9). */
const STALE_OPEN_SHIFT = 12 * HOUR;

/**
 * Called by /tap when a worker taps the NFC sticker. Toggles their shift using server time.
 *
 * - Clocked in → clocks out.  Not clocked in → clocks in.
 * - Last clock event < 2 min ago → returns "confirm"; the page calls again with confirm: true.
 * - Open shift older than 12h (forgot to clock out) → starts a new shift and leaves the old one
 *   open and flagged for the manager. Never auto-closes it, so no fake 24h shift is recorded.
 */
export const tap = mutation({
  args: { token: v.string(), confirm: v.optional(v.boolean()) },
  returns: v.union(
    v.object({
      status: v.literal("clocked_in"),
      at: v.number(),
      locationName: v.string(),
      forgotClockOutSince: v.optional(v.number()),
    }),
    v.object({
      status: v.literal("clocked_out"),
      at: v.number(),
      clockIn: v.number(),
      locationName: v.string(),
    }),
    v.object({
      status: v.literal("confirm"),
      wouldClock: v.union(v.literal("in"), v.literal("out")),
      lastEventAt: v.number(),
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

    // Double-tap guard: when was their last clock-in or clock-out?
    const latest = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) => q.eq("employeeId", employee._id))
      .order("desc")
      .filter((q) => q.neq(q.field("voided"), true))
      .first();
    const lastEventAt =
      latest === null ? null : (latest.clockOut ?? latest.clockIn);
    if (
      !args.confirm &&
      lastEventAt !== null &&
      now - lastEventAt < DOUBLE_TAP_WINDOW
    ) {
      return {
        status: "confirm" as const,
        wouldClock: currentShift !== null ? ("out" as const) : ("in" as const),
        lastEventAt,
        minutesAgo: Math.floor((now - lastEventAt) / MINUTE),
      };
    }

    if (currentShift !== null) {
      await ctx.db.patch(currentShift._id, { clockOut: now });
      return {
        status: "clocked_out" as const,
        at: now,
        clockIn: currentShift.clockIn,
        locationName: location.name,
      };
    }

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
    };
  },
});

/**
 * The signed-in person's own shifts from the last ~6 weeks (enough for "this week",
 * "this month" and a recent list). Workers can only ever see themselves (rule 5).
 * Voided shifts are left out; the manager's user id isn't exposed, only that it was changed.
 */
export const mine = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("shifts"),
      clockIn: v.number(),
      clockOut: v.optional(v.number()),
      source: v.union(v.literal("nfc"), v.literal("manual")),
      changedByManager: v.boolean(),
      changeReason: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const me = await requireEmployee(ctx);
    // Date.now() in a query is fine for a lower bound; it only decides how far back to look.
    const since = Date.now() - 42 * DAY;
    const shifts = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) =>
        q.eq("employeeId", me._id).gte("clockIn", since),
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
      }));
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
    }),
  ),
  handler: async (ctx) => {
    await requireManager(ctx);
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
        rows.push({
          shiftId: s._id,
          employeeId: e._id,
          name: e.name,
          active: e.active,
          clockIn: s.clockIn,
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
 * (inclusive, "YYYY-MM-DD"), optionally for one employee. Includes voided shifts so the
 * page can show them on request; totals never count them.
 */
export const list = query({
  args: {
    from: v.string(),
    to: v.string(),
    employeeId: v.optional(v.id("employees")),
  },
  returns: v.array(
    v.object({
      _id: v.id("shifts"),
      employeeId: v.id("employees"),
      name: v.string(),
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
    }),
  ),
  handler: async (ctx, args) => {
    await requireManager(ctx);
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

    const rows = [];
    for (const s of candidates) {
      const date = berlinDateKey(s.clockIn);
      if (date < args.from || date > args.to) continue; // outside the Berlin dates asked for
      rows.push({
        _id: s._id,
        employeeId: s.employeeId,
        name: await nameOf(s.employeeId),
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
      });
    }
    return rows.sort((a, b) => a.clockIn - b.clockIn);
  },
});

import { ConvexError, v } from "convex/values";
import { berlinDateKey, daysBetween, isDateKey, utcWindowForDates } from "../lib/time";
import { DAILY_LIMIT_MS } from "../lib/worktime";
import { dayBreakdown } from "../lib/breaks";
import { query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { tappedInFor } from "./lib/planTaps";

// "Download report" on the dashboard: everything that happened between two days, as one
// timeline (planned shifts, taps, breaks, admin changes, missed shifts, flags). Admin only.
// The page sends its own clock (`now`), because a query must not read the time (rule 1 is
// about stored times; this only decides "is that shift already over / forgotten").

const MAX_REPORT_DAYS = 93;
const STALE_OPEN_MS = 12 * 60 * 60 * 1000;

const event = v.object({
  at: v.number(),
  kind: v.union(
    v.literal("planned"),
    v.literal("clock_in"),
    v.literal("break_start"),
    v.literal("break_end"),
    v.literal("clock_out"),
    v.literal("added"),
    v.literal("edited"),
    v.literal("removed"),
    v.literal("missed"),
    v.literal("not_coming"),
    v.literal("over_10h"),
    v.literal("no_clock_out"),
  ),
  employeeId: v.id("employees"),
  name: v.string(),
  place: v.optional(v.string()),
  end: v.optional(v.number()), // planned end
  openEnd: v.optional(v.boolean()),
  reason: v.optional(v.string()), // typed by a person (never translated)
  by: v.optional(v.string()),
  durationMs: v.optional(v.number()),
  confirmed: v.optional(v.boolean()), // over_10h: an admin already checked the day
  manual: v.optional(v.boolean()), // clock_in / clock_out of a shift added by hand
});

export const activity = query({
  args: { from: v.string(), to: v.string(), now: v.number() },
  returns: v.object({
    events: v.array(event),
    people: v.array(
      v.object({
        name: v.string(),
        planned: v.number(),
        worked: v.number(),
        paidMs: v.number(),
        missed: v.number(),
        notComing: v.number(),
        over10: v.number(),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    if (!isDateKey(args.from) || !isDateKey(args.to))
      throw new ConvexError("Pick valid dates");
    const span = daysBetween(args.from, args.to);
    if (span < 0) throw new ConvexError("The start date must be before the end date");
    if (span >= MAX_REPORT_DAYS) throw new ConvexError("Pick a range of 3 months or less");

    const { start, end } = utcWindowForDates(args.from, args.to);
    const inDays = (ms: number) => {
      const d = berlinDateKey(ms);
      return d >= args.from && d <= args.to;
    };
    const people = new Map(
      (await ctx.db.query("employees").collect()).map((e) => [e._id, e]),
    );
    const places = new Map(
      (await ctx.db.query("locations").collect()).map((l) => [l._id, l.name]),
    );
    const shifts = (
      await ctx.db
        .query("shifts")
        .withIndex("by_clockIn", (q) => q.gte("clockIn", start).lt("clockIn", end))
        .collect()
    ).filter((s) => inDays(s.clockIn));
    const plans = (
      await ctx.db
        .query("plannedShifts")
        .withIndex("by_start", (q) => q.gte("start", start).lt("start", end))
        .collect()
    ).filter((p) => inDays(p.start));

    type Event = typeof event.type;
    const events: Event[] = [];
    const stat = new Map<
      string,
      { name: string; planned: number; worked: number; paidMs: number; missed: number; notComing: number; over10: number }
    >();
    const statFor = (id: string, name: string) => {
      const s = stat.get(id) ?? { name, planned: 0, worked: 0, paidMs: 0, missed: 0, notComing: 0, over10: 0 };
      stat.set(id, s);
      return s;
    };
    const nameOf = (id: string) => people.get(id as never)?.name ?? "?";

    // ---- planned shifts, and what became of them ----
    for (const p of plans) {
      const emp = people.get(p.employeeId);
      if (!emp) continue;
      const st = statFor(emp._id, emp.name);
      const base = {
        employeeId: emp._id,
        name: emp.name,
        place: places.get(p.locationId),
        end: p.end,
        ...(p.openEnd ? { openEnd: true } : {}),
      };
      events.push({ at: p.start, kind: "planned", ...base });
      if (p.absence) {
        st.notComing += 1;
        events.push({
          at: p.start,
          kind: "not_coming",
          employeeId: emp._id,
          name: emp.name,
          place: base.place,
          reason: p.absence.reason,
          by: nameOf(p.absence.markedBy),
        });
        continue;
      }
      st.planned += 1;
      if (p.start < args.now) {
        // Same place only (a shift at the Hotel is not the Gasthaus plan).
        const mine = shifts.filter(
          (s) =>
            s.employeeId === p.employeeId &&
            (s.locationId === undefined || s.locationId === p.locationId),
        );
        const others = plans.filter((q) => q.employeeId === p.employeeId && q._id !== p._id);
        if (!tappedInFor(p, mine, others)) {
          st.missed += 1;
          events.push({
            at: p.start,
            kind: "missed",
            employeeId: emp._id,
            name: emp.name,
            place: base.place,
            end: p.end,
          });
        }
      }
    }

    // ---- worked shifts: taps, breaks, admin changes ----
    for (const s of shifts) {
      const emp = people.get(s.employeeId);
      if (!emp) continue;
      const place = s.locationId ? places.get(s.locationId) : undefined;
      const who = { employeeId: emp._id, name: emp.name, place };
      for (const h of s.history ?? []) {
        events.push({
          at: h.at,
          kind: h.action === "add" ? "added" : h.action === "edit" ? "edited" : "removed",
          ...who,
          reason: h.reason,
          by: nameOf(h.by),
        });
      }
      if (s.voided) continue;
      const manual = s.source === "manual";
      events.push({ at: s.clockIn, kind: "clock_in", ...who, ...(manual ? { manual: true } : {}) });
      for (const b of s.breaks ?? []) {
        events.push({ at: b.start, kind: "break_start", ...who });
        if (b.end !== undefined) events.push({ at: b.end, kind: "break_end", ...who });
      }
      if (s.clockOut !== undefined)
        events.push({ at: s.clockOut, kind: "clock_out", ...who, ...(manual ? { manual: true } : {}) });
      else if (args.now - s.clockIn > STALE_OPEN_MS)
        events.push({ at: s.clockIn, kind: "no_clock_out", ...who });
    }

    // ---- per person and day: paid time, and days over the 10-hour limit ----
    const days = new Map<string, typeof shifts>();
    for (const s of shifts) {
      if (s.voided) continue;
      const key = `${s.employeeId}|${berlinDateKey(s.clockIn)}`;
      days.set(key, [...(days.get(key) ?? []), s]);
    }
    for (const [key, list] of days) {
      const [employeeId, date] = key.split("|");
      const emp = people.get(employeeId as never);
      if (!emp) continue;
      const st = statFor(emp._id, emp.name);
      st.worked += list.length;
      const day = dayBreakdown(
        list.map((s) => ({
          _id: s._id,
          clockIn: s.clockIn,
          clockOut: s.clockOut,
          breaks: s.breaks?.map((b) => ({ start: b.start, end: b.end })),
          declaredBreakMin: s.declaredBreakMin,
        })),
        args.now,
      );
      for (const p of day.shifts)
        if (p.shift.clockOut !== undefined) st.paidMs += p.netMs; // finished shifts only
      if (day.netMs > DAILY_LIMIT_MS) {
        st.over10 += 1;
        const check = await ctx.db
          .query("dayChecks")
          .withIndex("by_employee_date", (q) => q.eq("employeeId", emp._id).eq("date", date))
          .first();
        events.push({
          at: Math.max(...list.map((s) => s.clockOut ?? s.clockIn)),
          kind: "over_10h",
          employeeId: emp._id,
          name: emp.name,
          durationMs: day.netMs,
          confirmed: check !== null,
          ...(check ? { reason: check.reason, by: nameOf(check.confirmedBy) } : {}),
        });
      }
    }

    events.sort((a, b) => a.at - b.at);
    return {
      events,
      people: [...stat.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  },
});

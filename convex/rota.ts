import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireAdmin, requireEmployee, requirePlanner } from "./lib/auth";
import { placesOf, staffStatus } from "./lib/staff";
import { tappedInFor } from "./lib/planTaps";
import { notifyPlan } from "./lib/notify";
import { PLANNED_BREAK_CHOICES } from "../lib/breaks";
import {
  addDays,
  berlinDateKey,
  berlinToUtc,
  daysBetween,
  formatTime,
  isDateKey,
  isTimeString,
  utcWindowForDates,
  weekDateKeys,
} from "../lib/time";

// The rota (shift planning). Managers and admins plan shifts ahead per place; workers see
// their own on the calendar in "My hours" (myCalendar). Plans live in `plannedShifts`, apart from the worked `shifts`, so planning
// can never change recorded hours. Times typed by a manager are Berlin wall-clock times and are
// converted on the server (rule 2); a planned shift belongs to the date it starts (rule 3).

const HOUR = 60 * 60 * 1000;
const MAX_PLANNED = 16 * HOUR;

const planRow = v.object({
  _id: v.id("plannedShifts"),
  employeeId: v.id("employees"),
  locationId: v.id("locations"),
  date: v.string(), // Berlin start date "YYYY-MM-DD"
  start: v.number(),
  end: v.number(),
  jobId: v.optional(v.id("jobs")), // the job for this shift
  openEnd: v.optional(v.boolean()), // end not fixed; `end` is the expected end
  breakMin: v.optional(v.number()), // planned unpaid break (minutes)
  absenceReason: v.optional(v.string()), // marked "Not coming" on the dashboard, with why
});

function toRow(p: Doc<"plannedShifts">) {
  return {
    _id: p._id,
    employeeId: p.employeeId,
    locationId: p.locationId,
    date: berlinDateKey(p.start),
    start: p.start,
    end: p.end,
    jobId: p.jobId,
    ...(p.openEnd ? { openEnd: true } : {}),
    ...(p.breakMin ? { breakMin: p.breakMin } : {}),
    absenceReason: p.absence?.reason,
  };
}

/** Planned shifts starting on these Berlin dates (inclusive), all places. */
async function plansBetween(ctx: QueryCtx, from: string, to: string) {
  const { start, end } = utcWindowForDates(from, to);
  const rows = await ctx.db
    .query("plannedShifts")
    .withIndex("by_start", (q) => q.gte("start", start).lt("start", end))
    .collect();
  return rows.filter((p) => {
    const d = berlinDateKey(p.start);
    return d >= from && d <= to;
  });
}

/**
 * One week of the rota for one place: the people who usually work there (plus anyone planned
 * there that week), their plans at this place, and their plans elsewhere (shown greyed out,
 * so nobody is planned in two places at once).
 */
export const week = query({
  args: { weekStart: v.string(), locationId: v.id("locations") },
  returns: v.object({
    days: v.array(v.string()),
    people: v.array(
      v.object({
        _id: v.id("employees"),
        name: v.string(),
        role: v.union(
          v.literal("admin"),
          v.literal("manager"),
          v.literal("worker"),
        ),
        homeLocationName: v.optional(v.string()),
        fromElsewhere: v.boolean(), // usually works at another place
        jobId: v.optional(v.id("jobs")), // their usual job
        note: v.optional(v.string()), // private note (admins and managers only)
        status: staffStatus, // working / on vacation / sick / day off / training
      }),
    ),
    // Every job (incl. archived ones still used by a plan this week), for names and grouping.
    jobs: v.array(
      v.object({
        _id: v.id("jobs"),
        name: v.string(),
        active: v.boolean(),
        locationId: v.optional(v.id("locations")),
        order: v.number(),
      }),
    ),
    plans: v.array(planRow),
    // Everyone active, so someone from the other place can be planned here too.
    staff: v.array(
      v.object({
        _id: v.id("employees"),
        name: v.string(),
        homeLocationName: v.optional(v.string()),
        placeIds: v.array(v.id("locations")), // every place they work at (placesOf)
        jobId: v.optional(v.id("jobs")),
        note: v.optional(v.string()), // private note (admins and managers only)
        status: staffStatus,
      }),
    ),
    elsewhere: v.array(
      v.object({ ...planRow.fields, locationName: v.string() }),
    ),
    // Only places with rooms (the Hotel) show the Rooms line; rooms = booked that night.
    hasRooms: v.boolean(),
    rooms: v.array(v.object({ date: v.string(), rooms: v.number() })),
    // What was really worked that week, all places (not removed shifts): shown next to the
    // plans (worked / missed / not planned) and used for the 10-hour flag. Managers see it
    // too, read-only (Nilesh, 2026-11-16: the whole workflow visible to admins and managers).
    worked: v.array(
      v.object({
        _id: v.id("shifts"),
        employeeId: v.id("employees"),
        date: v.string(),
        locationId: v.optional(v.id("locations")),
        locationName: v.optional(v.string()),
        clockIn: v.number(),
        clockOut: v.optional(v.number()),
        breaks: v.optional(v.array(v.object({ start: v.number(), end: v.optional(v.number()) }))),
        declaredBreakMin: v.optional(v.number()),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    await requirePlanner(ctx);
    if (!isDateKey(args.weekStart)) throw new ConvexError("Pick a valid week");
    const days = weekDateKeys(args.weekStart);
    if (days[0] !== args.weekStart)
      throw new ConvexError("A schedule week starts on Monday");

    const places = new Map(
      (await ctx.db.query("locations").collect()).map((l) => [l._id, l]),
    );
    const employees = await ctx.db.query("employees").collect(); // ~50 rows
    // Deactivated people and their plans aren't shown or counted (2026-11-15). Their future
    // plans are deleted when they're deactivated; past ones stay in the database, hidden.
    const activeIds = new Set(employees.filter((e) => e.active).map((e) => e._id));
    const all = (await plansBetween(ctx, days[0], days[6])).filter((p) =>
      activeIds.has(p.employeeId),
    );
    const here = all.filter((p) => p.locationId === args.locationId);
    const hasRooms = places.get(args.locationId)?.hasRooms === true;
    const rooms = hasRooms
      ? await ctx.db
          .query("roomCounts")
          .withIndex("by_location_date", (q) =>
            q
              .eq("locationId", args.locationId)
              .gte("date", days[0])
              .lte("date", days[6]),
          )
          .collect()
      : [];

    const { start: wStart, end: wEnd } = utcWindowForDates(days[0], days[6]);
    const worked = (
      await ctx.db
        .query("shifts")
        .withIndex("by_clockIn", (q) => q.gte("clockIn", wStart).lt("clockIn", wEnd))
        .collect()
    ).filter((s) => {
      const d = berlinDateKey(s.clockIn);
      return !s.voided && d >= days[0] && d <= days[6] && activeIds.has(s.employeeId);
    });
    // Anyone who worked here that week is listed too, even if not planned or usually elsewhere.
    const plannedHere = new Set([
      ...here.map((p) => p.employeeId),
      ...worked.filter((s) => s.locationId === args.locationId).map((s) => s.employeeId),
    ]);
    const people = employees
      .filter(
        (e) =>
          e.active &&
          (placesOf(e).includes(args.locationId) || plannedHere.has(e._id)),
      )
      .map((e) => ({
        _id: e._id,
        name: e.name,
        role: e.role,
        homeLocationName:
          e.homeLocationId !== undefined
            ? places.get(e.homeLocationId)?.name
            : undefined,
        fromElsewhere: !placesOf(e).includes(args.locationId),
        jobId: e.jobId,
        note: e.note,
        status: e.status ?? ("working" as const),
      }))
      // Managers first, then workers; people from another place at the end.
      .sort(
        (a, b) =>
          Number(a.fromElsewhere) - Number(b.fromElsewhere) ||
          Number(a.role === "worker") - Number(b.role === "worker") ||
          a.name.localeCompare(b.name),
      );
    const jobs = (await ctx.db.query("jobs").collect()).map((j) => ({
      _id: j._id,
      name: j.name,
      active: j.active,
      locationId: j.locationId,
      order: j.order,
    }));

    return {
      days,
      people,
      jobs,
      plans: here.map(toRow).sort((a, b) => a.start - b.start),
      staff: employees
        .filter((e) => e.active)
        .map((e) => ({
          _id: e._id,
          name: e.name,
          homeLocationName:
            e.homeLocationId !== undefined
              ? places.get(e.homeLocationId)?.name
              : undefined,
          placeIds: placesOf(e),
          jobId: e.jobId,
          note: e.note,
          status: e.status ?? ("working" as const),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      // Everyone's plans at the other places (not only this list's), so the plan dialog can
      // show who is already busy that day.
      elsewhere: all
        .filter((p) => p.locationId !== args.locationId)
        .map((p) => ({
          ...toRow(p),
          locationName: places.get(p.locationId)?.name ?? "Other place",
        })),
      hasRooms,
      rooms: rooms.map((r) => ({ date: r.date, rooms: r.rooms })),
      worked: worked
        .map((s) => ({
          _id: s._id,
          employeeId: s.employeeId,
          date: berlinDateKey(s.clockIn),
          locationId: s.locationId,
          locationName: s.locationId ? places.get(s.locationId)?.name : undefined,
          clockIn: s.clockIn,
          clockOut: s.clockOut,
          breaks: s.breaks?.map((b) => ({ start: b.start, end: b.end })),
          declaredBreakMin: s.declaredBreakMin,
        }))
        .sort((a, b) => a.clockIn - b.clockIn),
    };
  },
});

/**
 * Booked rooms for one night at a place with rooms (the Hotel), typed in on the Schedule so
 * housekeeping and breakfast can be planned against it. `rooms` left out or null = not set.
 */
export const setRooms = mutation({
  args: {
    locationId: v.id("locations"),
    date: v.string(), // Berlin date "YYYY-MM-DD"
    rooms: v.optional(v.union(v.number(), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePlanner(ctx);
    if (!isDateKey(args.date)) throw new ConvexError("Pick a valid day");
    const place = await ctx.db.get(args.locationId);
    if (place === null || !place.active)
      throw new ConvexError("That place doesn't exist any more");
    if (place.hasRooms !== true)
      throw new ConvexError(`${place.name} has no rooms to count`);
    const rooms = args.rooms ?? null;
    if (rooms !== null && (!Number.isInteger(rooms) || rooms < 0 || rooms > 999))
      throw new ConvexError("Enter a whole number of rooms from 0 to 999");
    const existing = await ctx.db
      .query("roomCounts")
      .withIndex("by_location_date", (q) =>
        q.eq("locationId", place._id).eq("date", args.date),
      )
      .unique();
    if (rooms === null) {
      if (existing) await ctx.db.delete(existing._id);
      return null;
    }
    const row = { rooms, updatedBy: me._id, updatedAt: Date.now() };
    if (existing) await ctx.db.patch(existing._id, row);
    else
      await ctx.db.insert("roomCounts", {
        locationId: place._id,
        date: args.date,
        ...row,
      });
    return null;
  },
});

/**
 * Month view of the schedule for one place: every planned shift between two Berlin dates
 * (at most 6 weeks, i.e. the weeks a month grid shows), with the person's name and the job.
 */
export const month = query({
  args: { from: v.string(), to: v.string(), locationId: v.id("locations") },
  returns: v.object({
    plans: v.array(
      v.object({
        _id: v.id("plannedShifts"),
        employeeId: v.id("employees"),
        locationId: v.id("locations"),
        date: v.string(),
        start: v.number(),
        end: v.number(),
        name: v.string(),
        jobName: v.optional(v.string()),
        openEnd: v.optional(v.boolean()),
        breakMin: v.optional(v.number()),
        status: staffStatus, // the person's status now (it has no dates yet)
        absenceReason: v.optional(v.string()), // marked "Not coming"
      }),
    ),
    // What was worked at this place in the same days (not removed), so the month can colour
    // planned shifts worked / missed and list worked shifts nobody planned.
    worked: v.array(
      v.object({
        _id: v.id("shifts"),
        employeeId: v.id("employees"),
        name: v.string(),
        date: v.string(),
        locationId: v.optional(v.id("locations")),
        clockIn: v.number(),
        clockOut: v.optional(v.number()),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    await requirePlanner(ctx);
    if (!isDateKey(args.from) || !isDateKey(args.to))
      throw new ConvexError("Pick valid dates");
    const span = daysBetween(args.from, args.to);
    if (span < 0 || span > 42) throw new ConvexError("Pick at most 6 weeks");
    const plans = (await plansBetween(ctx, args.from, args.to)).filter(
      (p) => p.locationId === args.locationId,
    );
    const people = new Map<Id<"employees">, Doc<"employees"> | null>();
    const jobs = new Map(
      (await ctx.db.query("jobs").collect()).map((j) => [j._id, j.name]),
    );
    const rows = [];
    for (const p of plans) {
      if (!people.has(p.employeeId))
        people.set(p.employeeId, await ctx.db.get(p.employeeId));
      const person = people.get(p.employeeId);
      if (!person?.active) continue; // deactivated: not shown (2026-11-15)
      rows.push({
        _id: p._id,
        employeeId: p.employeeId,
        locationId: p.locationId,
        date: berlinDateKey(p.start),
        start: p.start,
        end: p.end,
        name: person.name,
        jobName: p.jobId ? jobs.get(p.jobId) : undefined,
        ...(p.openEnd ? { openEnd: true } : {}),
        ...(p.breakMin ? { breakMin: p.breakMin } : {}),
        status: person.status ?? ("working" as const),
        absenceReason: p.absence?.reason,
      });
    }
    const { start: wStart, end: wEnd } = utcWindowForDates(args.from, args.to);
    const workedRows = [];
    for (const s of await ctx.db
      .query("shifts")
      .withIndex("by_clockIn", (q) => q.gte("clockIn", wStart).lt("clockIn", wEnd))
      .collect()) {
      const d = berlinDateKey(s.clockIn);
      if (s.voided || d < args.from || d > args.to) continue;
      if (s.locationId !== undefined && s.locationId !== args.locationId) continue;
      if (!people.has(s.employeeId)) people.set(s.employeeId, await ctx.db.get(s.employeeId));
      const person = people.get(s.employeeId);
      if (!person?.active) continue;
      workedRows.push({
        _id: s._id,
        employeeId: s.employeeId,
        name: person.name,
        date: d,
        locationId: s.locationId,
        clockIn: s.clockIn,
        clockOut: s.clockOut,
      });
    }
    return {
      plans: rows.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name)),
      worked: workedRows.sort((a, b) => a.clockIn - b.clockIn),
    };
  },
});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Admin dashboard: everything planned for `date` (the page sends its Berlin date, so the
 * result moves on at midnight; a query doesn't re-run as time passes), plus yesterday's
 * night shifts that run past midnight. For each plan: did they tap in for it at all
 * (`tappedInFor`). The page flags "Not clocked in" once the start is 15 min past, unless an
 * admin marked them "Not coming" (`absence`); that time check lives on the page too.
 * "In now" comes from `shifts.openNow` on the page, so the tag uses the same 12h rule as the
 * In now list.
 */
export const today = query({
  args: { date: v.string() },
  returns: v.array(
    v.object({
      ...planRow.fields,
      name: v.string(),
      locationName: v.string(),
      jobName: v.optional(v.string()),
      tappedIn: v.boolean(),
      status: staffStatus,
      absence: v.optional(v.object({ reason: v.string(), byName: v.string() })),
    }),
  ),
  handler: async (ctx, args) => {
    // Planners: managers see "Not clocked in" on their Schedule (2026-11-21); flags only (rule 5).
    await requirePlanner(ctx);
    if (!isDateKey(args.date)) throw new ConvexError("Pick a valid day");
    const date = args.date;
    const midnight = berlinToUtc(date, "00:00") ?? 0; // Berlin never skips midnight
    // From yesterday too: night shifts still running after midnight (a no-show must not
    // vanish at 00:00), and each person's earlier plans for the gap rule in tappedInFor.
    const around = await plansBetween(ctx, addDays(date, -1), date);
    const plans = around.filter(
      (p) => berlinDateKey(p.start) === date || p.end > midnight,
    );
    const rows = [];
    for (const p of plans) {
      const employee = await ctx.db.get(p.employeeId);
      if (!employee?.active) continue; // deactivated: not shown (2026-11-15)
      const place = await ctx.db.get(p.locationId);
      const job = p.jobId ? await ctx.db.get(p.jobId) : null;
      const nearby = await ctx.db
        .query("shifts")
        .withIndex("by_employee_clockIn", (q) =>
          q
            .eq("employeeId", p.employeeId)
            .gte("clockIn", p.start - DAY_MS)
            .lt("clockIn", p.end),
        )
        .collect();
      rows.push({
        ...toRow(p),
        name: employee.name,
        locationName: place?.name ?? "Other place",
        jobName: job?.name,
        tappedIn: tappedInFor(
          p,
          nearby,
          around.filter(
            (q) => q.employeeId === p.employeeId && q._id !== p._id,
          ),
        ),
        status: employee.status ?? ("working" as const),
        absence: p.absence && {
          reason: p.absence.reason,
          byName: (await ctx.db.get(p.absence.markedBy))?.name ?? "Unknown",
        },
      });
    }
    return rows.sort((a, b) => a.start - b.start);
  },
});

/**
 * "Not coming today" on the dashboard (sick, no-show…): marks a planned shift as an absence
 * with a reason, or clears it again (reason left out = Undo). Plans only, never worked hours.
 */
export const setAbsence = mutation({
  args: { id: v.id("plannedShifts"), reason: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const plan = await ctx.db.get(args.id);
    if (plan === null)
      throw new ConvexError(
        "Someone just removed this planned shift. Close and look again.",
      );
    if (args.reason === undefined) {
      await ctx.db.patch(plan._id, { absence: undefined });
      return null;
    }
    const reason = args.reason.trim();
    if (reason.length < 3 || reason.length > 200)
      throw new ConvexError("Write a short reason (at least 3 characters)");
    await ctx.db.patch(plan._id, {
      absence: { reason, markedBy: admin._id, markedAt: Date.now() },
    });
    return null;
  },
});

// ---------- A worker's calendar ("My hours") ----------

const calendarResult = v.object({
  planned: v.array(
    v.object({
      _id: v.id("plannedShifts"),
      date: v.string(), // Berlin start date
      start: v.number(),
      end: v.number(),
      locationId: v.id("locations"),
      locationName: v.optional(v.string()),
      jobName: v.optional(v.string()),
      openEnd: v.optional(v.boolean()),
      breakMin: v.optional(v.number()),
    }),
  ),
  worked: v.array(
    v.object({
      _id: v.id("shifts"),
      date: v.string(),
      clockIn: v.number(),
      clockOut: v.optional(v.number()),
      locationId: v.optional(v.id("locations")),
      locationName: v.optional(v.string()),
      breaks: v.optional(
        v.array(v.object({ start: v.number(), end: v.optional(v.number()) })),
      ),
      declaredBreakMin: v.optional(v.number()),
    }),
  ),
  // Their own long-day checks in the range (a day over 10h that an admin confirmed). The
  // calendar marks a day over 10h red only while no check covers its finished total.
  dayChecks: v.array(
    v.object({ date: v.string(), confirmedTotalMs: v.optional(v.number()) }),
  ),
  // Their next few planned shifts (may be in a later month). The page picks "Next shift"
  // itself with its own clock, because a query result isn't re-run just as time passes.
  upcoming: v.array(
    v.object({
      start: v.number(),
      end: v.number(),
      locationName: v.optional(v.string()),
      jobName: v.optional(v.string()),
      openEnd: v.optional(v.boolean()),
      breakMin: v.optional(v.number()),
    }),
  ),
});

/** Planned + worked shifts of one person between two Berlin dates (at most 6 weeks). */
async function calendarFor(
  ctx: QueryCtx,
  employeeId: Id<"employees">,
  from: string,
  to: string,
) {
  if (!isDateKey(from) || !isDateKey(to))
    throw new ConvexError("Pick valid dates");
  const span = daysBetween(from, to);
  if (span < 0 || span > 42) throw new ConvexError("Pick at most 6 weeks");
  const { start, end } = utcWindowForDates(from, to);
  const places = new Map(
    (await ctx.db.query("locations").collect()).map((l) => [l._id, l.name]),
  );
  const jobs = new Map(
    (await ctx.db.query("jobs").collect()).map((j) => [j._id, j.name]),
  );
  const inRange = (ms: number) => {
    const d = berlinDateKey(ms);
    return d >= from && d <= to;
  };

  const plans = await ctx.db
    .query("plannedShifts")
    .withIndex("by_employee_start", (q) =>
      q.eq("employeeId", employeeId).gte("start", start).lt("start", end),
    )
    .collect();
  const shifts = await ctx.db
    .query("shifts")
    .withIndex("by_employee_clockIn", (q) =>
      q.eq("employeeId", employeeId).gte("clockIn", start).lt("clockIn", end),
    )
    .collect();
  // Date.now() here is only a rough lower bound (it isn't stored). The result can stay
  // cached for hours, so start a day back and send several; the page skips started ones.
  const upcoming = await ctx.db
    .query("plannedShifts")
    .withIndex("by_employee_start", (q) =>
      q
        .eq("employeeId", employeeId)
        .gt("start", Date.now() - 24 * 60 * 60 * 1000),
    )
    .take(12);
  const checks = await ctx.db
    .query("dayChecks")
    .withIndex("by_employee_date", (q) =>
      q.eq("employeeId", employeeId).gte("date", from).lte("date", to),
    )
    .collect();

  return {
    planned: plans
      // A shift marked "Not coming" (swapped, sick…) isn't theirs to work any more.
      .filter((p) => inRange(p.start) && p.absence === undefined)
      .map((p) => ({
        _id: p._id,
        date: berlinDateKey(p.start),
        start: p.start,
        end: p.end,
        locationId: p.locationId,
        locationName: places.get(p.locationId),
        jobName: p.jobId ? jobs.get(p.jobId) : undefined,
        ...(p.openEnd ? { openEnd: true } : {}),
        ...(p.breakMin ? { breakMin: p.breakMin } : {}),
      })),
    dayChecks: checks.map((c) => ({
      date: c.date,
      confirmedTotalMs: c.confirmedTotalMs,
    })),
    worked: shifts
      .filter((s) => !s.voided && inRange(s.clockIn))
      .map((s) => ({
        _id: s._id,
        date: berlinDateKey(s.clockIn),
        clockIn: s.clockIn,
        clockOut: s.clockOut,
        locationId: s.locationId,
        locationName: s.locationId ? places.get(s.locationId) : undefined,
        breaks: s.breaks?.map((b) => ({ start: b.start, end: b.end })),
        declaredBreakMin: s.declaredBreakMin,
      })),
    upcoming: upcoming
      .filter((p) => p.absence === undefined)
      .map((p) => ({
        start: p.start,
        end: p.end,
        locationName: places.get(p.locationId),
        jobName: p.jobId ? jobs.get(p.jobId) : undefined,
        ...(p.openEnd ? { openEnd: true } : {}),
        ...(p.breakMin ? { breakMin: p.breakMin } : {}),
      })),
  };
}

/**
 * The signed-in person's own calendar: what's planned for them (Schedule) and what they
 * worked (taps). Workers only ever see themselves (rule 5). Live: a manager's change on the
 * Schedule shows up here straight away.
 */
export const myCalendar = query({
  args: { from: v.string(), to: v.string() },
  returns: calendarResult,
  handler: async (ctx, args) => {
    const me = await requireEmployee(ctx);
    return await calendarFor(ctx, me._id, args.from, args.to);
  },
});

// ---------- Changing the rota ----------

const planInput = {
  employeeId: v.id("employees"),
  date: v.string(), // Berlin date the shift starts
  start: v.string(), // "HH:mm"
  end: v.string(), // "HH:mm"; at or before start = ends the next day (night shift)
  jobId: v.optional(v.id("jobs")), // job for this shift; left out = no job
  // End not fixed ("17:00–open"); `end` is then the expected end (planned hours, checks).
  openEnd: v.optional(v.boolean()),
  // Planned unpaid break in minutes (0, 15, 30, 45 or 60); planned hours subtract it.
  breakMin: v.optional(v.number()),
};

/** A planned break: one of the choices, and shorter than the shift. 0 = none (not stored). */
function checkBreakMin(
  minutes: number | undefined,
  times: { start: number; end: number },
): number | undefined {
  if (minutes === undefined || minutes === 0) return undefined;
  if (!(PLANNED_BREAK_CHOICES as readonly number[]).includes(minutes))
    throw new ConvexError("Planned break: pick none, 15, 30, 45 or 60 minutes");
  if (minutes * 60_000 >= times.end - times.start)
    throw new ConvexError("Planned break: it must be shorter than the shift");
  return minutes;
}

async function checkJob(ctx: MutationCtx, id: Id<"jobs"> | undefined) {
  if (id === undefined) return undefined;
  const job = await ctx.db.get(id);
  if (job === null) throw new ConvexError("That job doesn't exist any more");
  return job._id;
}

/** Turns the typed day + times into UTC ms and checks them. */
async function checkPlan(
  ctx: MutationCtx,
  args: {
    employeeId: Id<"employees">;
    locationId: Id<"locations">;
    date: string;
    start: string;
    end: string;
  },
  exceptId?: Id<"plannedShifts">,
): Promise<{ start: number; end: number }> {
  if (!isDateKey(args.date)) throw new ConvexError("Pick a valid day");
  if (!isTimeString(args.start) || !isTimeString(args.end))
    throw new ConvexError("Enter start and end times like 09:00");
  const employee = await ctx.db.get(args.employeeId);
  if (employee === null) throw new ConvexError("Choose who works this shift");
  if (!employee.active)
    throw new ConvexError(
      `${employee.name} is deactivated. Choose someone else, or remove this shift.`,
    );
  const place = await ctx.db.get(args.locationId);
  // A change (exceptId set) keeps the plan's own place, so a place that was deactivated
  // later doesn't lock its plans: they can still be handed over or moved.
  if (place === null || (!place.active && exceptId === undefined))
    throw new ConvexError("That place doesn't exist any more");

  const endDate = args.end <= args.start ? addDays(args.date, 1) : args.date;
  const start = berlinToUtc(args.date, args.start);
  const end = berlinToUtc(endDate, args.end);
  if (start === null || end === null)
    throw new ConvexError(
      "That time doesn't exist that night (the clocks change). Pick another time.",
    );
  if (end - start > MAX_PLANNED)
    throw new ConvexError("A shift can be at most 16 hours");

  // Nobody can be planned twice at the same time (at any place).
  const nearby = await ctx.db
    .query("plannedShifts")
    .withIndex("by_employee_start", (q) =>
      q
        .eq("employeeId", args.employeeId)
        .gte("start", start - MAX_PLANNED)
        .lt("start", end),
    )
    .collect();
  const clash = nearby.find(
    (p) => p._id !== exceptId && p.start < end && start < p.end,
  );
  if (clash) {
    const where = (await ctx.db.get(clash.locationId))?.name ?? "another place";
    throw new ConvexError(
      `${employee.name} already has a shift then: ${formatTime(clash.start)}–${formatTime(clash.end)} at ${where}. Change that one or pick other times.`,
    );
  }
  return { start, end };
}

/**
 * Plan a shift for someone at a place. With `second`, a break shift: two shifts the same day
 * (e.g. 10:00–14:00, then 17:00–21:00), both with the same job, saved together or not at all.
 * Errors then start with "First part:" or "Second part:" so the dialog can show them there.
 */
export const add = mutation({
  args: {
    ...planInput,
    locationId: v.id("locations"),
    second: v.optional(
      v.object({
        start: v.string(), // "HH:mm", the same day as the first part
        end: v.string(),
        openEnd: v.optional(v.boolean()),
      }),
    ),
  },
  returns: v.id("plannedShifts"),
  handler: async (ctx, args) => {
    const me = await requirePlanner(ctx);
    const { second, ...first } = args;
    const part = async (label: string, run: () => Promise<{ start: number; end: number }>) => {
      try {
        return await run();
      } catch (err) {
        if (second !== undefined && err instanceof ConvexError && typeof err.data === "string")
          throw new ConvexError(`${label}: ${err.data}`);
        throw err;
      }
    };
    const a = await part("First part", () => checkPlan(ctx, first));
    const b =
      second === undefined
        ? null
        : await part("Second part", () =>
            checkPlan(ctx, { ...first, start: second.start, end: second.end }),
          );
    if (b !== null && b.start < a.end)
      throw new ConvexError(
        "Second part: it has to start after the first part ends (after the break)",
      );
    const jobId = await checkJob(ctx, args.jobId);
    // A break shift's two parts already have their break between them.
    const breakMin = b === null ? checkBreakMin(args.breakMin, a) : undefined;
    const insert = (times: { start: number; end: number }, openEnd?: boolean) =>
      ctx.db.insert("plannedShifts", {
        employeeId: args.employeeId,
        locationId: args.locationId,
        start: times.start,
        end: times.end,
        jobId,
        ...(openEnd ? { openEnd: true } : {}),
        updatedBy: me._id,
        updatedAt: Date.now(),
      });
    const id = await insert(a, args.openEnd);
    if (breakMin !== undefined) await ctx.db.patch(id, { breakMin });
    if (b !== null) await insert(b, second?.openEnd);
    const planned = { employeeId: args.employeeId, locationId: args.locationId };
    await notifyPlan(ctx, "planned", { ...planned, ...a, openEnd: args.openEnd }, me);
    if (b !== null)
      await notifyPlan(ctx, "planned", { ...planned, ...b, openEnd: second?.openEnd }, me);
    return id;
  },
});

/** Change a planned shift (person, day or times). The place stays the same. */
export const update = mutation({
  args: { id: v.id("plannedShifts"), ...planInput },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePlanner(ctx);
    const plan = await ctx.db.get(args.id);
    if (plan === null)
      throw new ConvexError(
        "Someone just removed this planned shift. Close and look again.",
      );
    const { start, end } = await checkPlan(
      ctx,
      { ...args, locationId: plan.locationId },
      plan._id,
    );
    // "Not coming" belonged to that person on that day: handing the shift over or moving
    // it clears it, so the new person's (or new day's) no-show is caught again.
    const handedOverOrMoved =
      args.employeeId !== plan.employeeId || start !== plan.start;
    await ctx.db.patch(plan._id, {
      employeeId: args.employeeId,
      start,
      end,
      openEnd: args.openEnd ? true : undefined,
      breakMin: checkBreakMin(args.breakMin, { start, end }),
      ...(handedOverOrMoved ? { absence: undefined } : {}),
      jobId: await checkJob(ctx, args.jobId),
      updatedBy: me._id,
      updatedAt: Date.now(),
    });
    // The bell: handed over = gone for one person, new for the other; otherwise only a new
    // day or new times are news (a job or break change isn't).
    const after = { employeeId: args.employeeId, locationId: plan.locationId, start, end, openEnd: args.openEnd };
    if (args.employeeId !== plan.employeeId) {
      await notifyPlan(ctx, "removed", plan, me);
      await notifyPlan(ctx, "planned", after, me);
    } else if (start !== plan.start || end !== plan.end || !!args.openEnd !== !!plan.openEnd) {
      await notifyPlan(ctx, "changed", after, me);
    }
    return null;
  },
});

/**
 * Move a planned shift to another place (it was planned at the wrong one). Only the place
 * changes: same person, day and times, so the clash check in `checkPlan` (per person, across
 * every place) has nothing new to catch. A no-show mark stays: it's about the person and day.
 */
export const changePlace = mutation({
  args: { id: v.id("plannedShifts"), locationId: v.id("locations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePlanner(ctx);
    const plan = await ctx.db.get(args.id);
    if (plan === null)
      throw new ConvexError(
        "Someone just removed this planned shift. Close and look again.",
      );
    if (plan.locationId === args.locationId) return null;
    const place = await ctx.db.get(args.locationId);
    if (place === null || !place.active)
      throw new ConvexError("That place doesn't exist any more");
    await ctx.db.patch(plan._id, {
      locationId: args.locationId,
      updatedBy: me._id,
      updatedAt: Date.now(),
    });
    await notifyPlan(ctx, "changed", { ...plan, locationId: args.locationId }, me);
    return null;
  },
});

/**
 * Remove a planned shift. Plans are not worked hours, so they are really deleted; rule 6
 * (never hard-delete) is about the `shifts` table, which this never touches.
 */
export const remove = mutation({
  args: { id: v.id("plannedShifts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePlanner(ctx);
    const plan = await ctx.db.get(args.id);
    if (plan !== null) {
      await ctx.db.delete(plan._id);
      await notifyPlan(ctx, "removed", plan, me);
    }
    return null;
  },
});

/**
 * Status and private note of one person, saved together in one transaction, so it's never
 * half saved. Used by the Schedule's "Status & note" dialog (managers and admins).
 */
export const setStatusAndNote = mutation({
  // Each left out = unchanged (the dialog sends only what was edited).
  args: {
    id: v.id("employees"),
    status: v.optional(staffStatus),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requirePlanner(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null)
      throw new ConvexError("This person isn't on the list any more");
    // Same rules as employees.setNote: trimmed, max 500 characters, empty = no note.
    const patch: Partial<Doc<"employees">> = {};
    if (args.status !== undefined) patch.status = args.status;
    if (args.note !== undefined) {
      const note = args.note.trim();
      if (note.length > 500)
        throw new ConvexError("Keep the note under 500 characters");
      patch.note = note === "" ? undefined : note;
    }
    await ctx.db.patch(employee._id, patch);
    return null;
  },
});

/**
 * Planned shifts between two dates for the Timesheet's "Planned" column (all places, admin
 * only). Deactivated people are left out, as on the Schedule. Plans marked "Not coming" are
 * kept, with their reason, so the Timesheet can say why nothing was worked.
 */
export const plannedRange = query({
  args: {
    from: v.string(),
    to: v.string(),
    employeeId: v.optional(v.id("employees")),
    employeeIds: v.optional(v.array(v.id("employees"))), // several people (wins over employeeId)
    locationId: v.optional(v.id("locations")),
  },
  returns: v.array(
    v.object({
      _id: v.id("plannedShifts"),
      employeeId: v.id("employees"),
      name: v.string(),
      locationId: v.id("locations"),
      locationName: v.optional(v.string()),
      date: v.string(),
      start: v.number(),
      end: v.number(),
      openEnd: v.optional(v.boolean()),
      breakMin: v.optional(v.number()),
      absenceReason: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    // Admins: everyone. Everyone else: only their own plans (own timesheet, 2026-11-17).
    const me = await requireEmployee(ctx);
    if (me.role !== "admin") args = { ...args, employeeId: me._id, employeeIds: undefined };
    const picked =
      args.employeeIds !== undefined && args.employeeIds.length > 0
        ? new Set<string>(args.employeeIds)
        : args.employeeId !== undefined
          ? new Set<string>([args.employeeId])
          : undefined;
    if (!isDateKey(args.from) || !isDateKey(args.to))
      throw new ConvexError("Pick valid dates");
    const span = daysBetween(args.from, args.to);
    if (span < 0) throw new ConvexError("The start date must be before the end date");
    if (span >= 93) throw new ConvexError("Pick a range of 3 months or less");
    const { start, end } = utcWindowForDates(args.from, args.to);
    const plans = (
      await ctx.db
        .query("plannedShifts")
        .withIndex("by_start", (q) => q.gte("start", start).lt("start", end))
        .collect()
    ).filter((p) => {
      const d = berlinDateKey(p.start);
      return (
        d >= args.from &&
        d <= args.to &&
        (picked === undefined || picked.has(p.employeeId)) &&
        (args.locationId === undefined || p.locationId === args.locationId)
      );
    });
    const people = new Map(
      (await ctx.db.query("employees").collect()).map((e) => [e._id, e]),
    );
    const places = new Map(
      (await ctx.db.query("locations").collect()).map((l) => [l._id, l.name]),
    );
    const out = [];
    for (const p of plans) {
      const emp = people.get(p.employeeId);
      if (!emp || !emp.active) continue;
      out.push({
        _id: p._id,
        employeeId: p.employeeId,
        name: emp.name,
        locationId: p.locationId,
        locationName: places.get(p.locationId),
        date: berlinDateKey(p.start),
        start: p.start,
        end: p.end,
        ...(p.openEnd ? { openEnd: true } : {}),
        ...(p.breakMin ? { breakMin: p.breakMin } : {}),
        ...(p.absence ? { absenceReason: p.absence.reason } : {}),
      });
    }
    return out.sort((a, b) => a.start - b.start);
  },
});

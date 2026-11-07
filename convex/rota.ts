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
        active: v.boolean(), // false = deactivated, but still has plans here this week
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
        jobId: v.optional(v.id("jobs")),
        status: staffStatus,
      }),
    ),
    elsewhere: v.array(
      v.object({ ...planRow.fields, locationName: v.string() }),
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
    const all = await plansBetween(ctx, days[0], days[6]);
    const here = all.filter((p) => p.locationId === args.locationId);

    const employees = await ctx.db.query("employees").collect(); // ~50 rows
    const plannedHere = new Set(here.map((p) => p.employeeId));
    const people = employees
      .filter(
        (e) =>
          (e.active && placesOf(e).includes(args.locationId)) ||
          plannedHere.has(e._id),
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
        active: e.active,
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
          jobId: e.jobId,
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
    };
  },
});

/**
 * Month view of the schedule for one place: every planned shift between two Berlin dates
 * (at most 6 weeks, i.e. the weeks a month grid shows), with the person's name and the job.
 */
export const month = query({
  args: { from: v.string(), to: v.string(), locationId: v.id("locations") },
  returns: v.array(
    v.object({
      _id: v.id("plannedShifts"),
      employeeId: v.id("employees"),
      date: v.string(),
      start: v.number(),
      end: v.number(),
      name: v.string(),
      jobName: v.optional(v.string()),
      status: staffStatus, // the person's status now (it has no dates yet)
      active: v.boolean(),
    }),
  ),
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
      rows.push({
        _id: p._id,
        employeeId: p.employeeId,
        date: berlinDateKey(p.start),
        start: p.start,
        end: p.end,
        name: person?.name ?? "Unknown",
        jobName: p.jobId ? jobs.get(p.jobId) : undefined,
        status: person?.status ?? ("working" as const),
        active: person?.active ?? false,
      });
    }
    return rows.sort(
      (a, b) => a.start - b.start || a.name.localeCompare(b.name),
    );
  },
});

/** A tap this long before the planned start still counts as clocking in for that plan. */
const EARLY_TAP_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Admin dashboard: everything planned for today, with whether that person is clocked in now
 * and whether they tapped in for this plan at all (any shift starting from 2h before the
 * planned start until its end, or a shift that started earlier today and was still running at
 * the planned start, e.g. someone who came in 3h early). The page flags "Not clocked in" once the start is 15 min past, unless an
 * admin marked them "Not coming" (`absence`); the time check lives on the page because a
 * query doesn't re-run as time passes.
 */
export const today = query({
  args: {},
  returns: v.array(
    v.object({
      ...planRow.fields,
      name: v.string(),
      locationName: v.string(),
      jobName: v.optional(v.string()),
      inNow: v.boolean(),
      tappedIn: v.boolean(),
      active: v.boolean(),
      status: staffStatus,
      absence: v.optional(v.object({ reason: v.string(), byName: v.string() })),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const date = berlinDateKey(Date.now()); // a query only uses this to pick the day
    const plans = await plansBetween(ctx, date, date);
    const rows = [];
    for (const p of plans) {
      const employee = await ctx.db.get(p.employeeId);
      const place = await ctx.db.get(p.locationId);
      const job = p.jobId ? await ctx.db.get(p.jobId) : null;
      const open = await ctx.db
        .query("shifts")
        .withIndex("by_employee_open", (q) =>
          q.eq("employeeId", p.employeeId).eq("clockOut", undefined),
        )
        .collect();
      const forThisPlan = await ctx.db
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
        name: employee?.name ?? "Unknown",
        locationName: place?.name ?? "Other place",
        jobName: job?.name,
        inNow: open.some((s) => !s.voided),
        // From 2h before the start, or earlier today if still in at the planned start.
        tappedIn: forThisPlan.some(
          (s) =>
            !s.voided &&
            (s.clockIn >= p.start - EARLY_TAP_MS ||
              (berlinDateKey(s.clockIn) === date &&
                (s.clockOut === undefined || s.clockOut > p.start))),
        ),
        active: employee?.active ?? false,
        status: employee?.status ?? ("working" as const),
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
    if (plan === null) throw new ConvexError("Someone just removed this planned shift. Close and look again.");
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
      locationName: v.optional(v.string()),
      jobName: v.optional(v.string()),
    }),
  ),
  worked: v.array(
    v.object({
      _id: v.id("shifts"),
      date: v.string(),
      clockIn: v.number(),
      clockOut: v.optional(v.number()),
      locationName: v.optional(v.string()),
    }),
  ),
  // Their next few planned shifts (may be in a later month). The page picks "Next shift"
  // itself with its own clock, because a query result isn't re-run just as time passes.
  upcoming: v.array(
    v.object({
      start: v.number(),
      end: v.number(),
      locationName: v.optional(v.string()),
      jobName: v.optional(v.string()),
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

  return {
    planned: plans
      .filter((p) => inRange(p.start))
      .map((p) => ({
        _id: p._id,
        date: berlinDateKey(p.start),
        start: p.start,
        end: p.end,
        locationName: places.get(p.locationId),
        jobName: p.jobId ? jobs.get(p.jobId) : undefined,
      })),
    worked: shifts
      .filter((s) => !s.voided && inRange(s.clockIn))
      .map((s) => ({
        _id: s._id,
        date: berlinDateKey(s.clockIn),
        clockIn: s.clockIn,
        clockOut: s.clockOut,
        locationName: s.locationId ? places.get(s.locationId) : undefined,
      })),
    upcoming: upcoming.map((p) => ({
      start: p.start,
      end: p.end,
      locationName: places.get(p.locationId),
      jobName: p.jobId ? jobs.get(p.jobId) : undefined,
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
};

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
  if (place === null || !place.active)
    throw new ConvexError("That place doesn't exist any more");

  const endDate = args.end <= args.start ? addDays(args.date, 1) : args.date;
  const start = berlinToUtc(args.date, args.start);
  const end = berlinToUtc(endDate, args.end);
  if (start === null || end === null)
    throw new ConvexError("That time doesn't exist that night (the clocks change). Pick another time.");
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

/** Plan a shift for someone at a place. */
export const add = mutation({
  args: { ...planInput, locationId: v.id("locations") },
  returns: v.id("plannedShifts"),
  handler: async (ctx, args) => {
    const me = await requirePlanner(ctx);
    const { start, end } = await checkPlan(ctx, args);
    return await ctx.db.insert("plannedShifts", {
      employeeId: args.employeeId,
      locationId: args.locationId,
      start,
      end,
      jobId: await checkJob(ctx, args.jobId),
      updatedBy: me._id,
      updatedAt: Date.now(),
    });
  },
});

/** Change a planned shift (person, day or times). The place stays the same. */
export const update = mutation({
  args: { id: v.id("plannedShifts"), ...planInput },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requirePlanner(ctx);
    const plan = await ctx.db.get(args.id);
    if (plan === null) throw new ConvexError("Someone just removed this planned shift. Close and look again.");
    const { start, end } = await checkPlan(
      ctx,
      { ...args, locationId: plan.locationId },
      plan._id,
    );
    await ctx.db.patch(plan._id, {
      employeeId: args.employeeId,
      start,
      end,
      jobId: await checkJob(ctx, args.jobId),
      updatedBy: me._id,
      updatedAt: Date.now(),
    });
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
    await requirePlanner(ctx);
    const plan = await ctx.db.get(args.id);
    if (plan !== null) await ctx.db.delete(plan._id);
    return null;
  },
});

/**
 * Remove several planned shifts at once, e.g. the leftover plans of someone who was
 * deactivated. Same rule as `remove`: plans only, never worked shifts.
 */
export const removeMany = mutation({
  args: { ids: v.array(v.id("plannedShifts")) },
  returns: v.number(),
  handler: async (ctx, args) => {
    await requirePlanner(ctx);
    if (args.ids.length > 100)
      throw new ConvexError("Remove at most 100 shifts at once");
    let removed = 0;
    for (const id of args.ids) {
      const plan = await ctx.db.get(id);
      if (plan === null) continue;
      await ctx.db.delete(plan._id);
      removed++;
    }
    return removed;
  },
});

/**
 * Status and private note of one person, saved together in one transaction, so it's never
 * half saved. Used by the Schedule's "Status & note" dialog (managers and admins).
 */
export const setStatusAndNote = mutation({
  args: { id: v.id("employees"), status: staffStatus, note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requirePlanner(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null)
      throw new ConvexError("This person isn't on the list any more");
    // Same rules as employees.setNote: trimmed, max 500 characters, empty = no note.
    const note = args.note.trim();
    if (note.length > 500)
      throw new ConvexError("Keep the note under 500 characters");
    await ctx.db.patch(employee._id, {
      status: args.status,
      note: note === "" ? undefined : note,
    });
    return null;
  },
});

import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { addDays, berlinDateKey, berlinToUtc } from "../lib/time";

// Sample data for LOCAL SCREENSHOTS ONLY (scripts/screenshots.mjs, docs/screenshots.md).
// It wipes every table and refills it, so it refuses to run anywhere but a throwaway local
// backend: the deployment must be on this machine (127.0.0.1 / localhost) AND trust only a
// sign-in issuer on this machine (the screenshot script's own; on the cloud deployments
// CLERK_JWT_ISSUER_DOMAIN is Clerk's https address). Internal: browsers can't call it.
//
// Times are relative to "now", so the dashboard always shows the same situations:
// people in now, a forgotten clock-out, an over-10h day, someone planned but not clocked in,
// someone off sick, plus planned and worked shifts for last week, this week and next week.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** Fixed sticker tokens, so the script can open /tap?t=… without asking the database. */
const LOCAL_TOKENS = {
  Gasthaus: "localGasthausTapToken0001",
  Hotel: "localHotelTapToken000000001",
} as const;

type Place = keyof typeof LOCAL_TOKENS;
type Role = "admin" | "manager" | "worker";
type Status = "working" | "vacation" | "sick" | "off" | "training";

type Person = {
  key: string;
  name: string;
  role: Role;
  places: Place[];
  job: string;
  status?: Status;
  /** Usual shift (Berlin wall clock) and the weekdays they're off (0 = Monday). */
  start: string;
  end: string;
  daysOff: number[];
};

const JOBS: { name: string; place: Place }[] = [
  { name: "Head Chef", place: "Gasthaus" },
  { name: "Chef", place: "Gasthaus" },
  { name: "Support Chef", place: "Gasthaus" },
  { name: "Dish Washing", place: "Gasthaus" },
  { name: "Service", place: "Gasthaus" },
  { name: "Reception", place: "Hotel" },
  { name: "Housekeeping", place: "Hotel" },
  { name: "Breakfast service", place: "Hotel" },
  { name: "Office", place: "Hotel" },
];

// Emails are made up (@example.com); sign-in in local mode uses `local:<email>` as the id.
const PEOPLE: Person[] = [
  {
    key: "admin",
    name: "Katharina Berg",
    role: "admin",
    places: ["Gasthaus", "Hotel"],
    job: "Office",
    start: "09:00",
    end: "17:00",
    daysOff: [5, 6],
  },
  {
    key: "manager",
    name: "Stefan Maier",
    role: "manager",
    places: ["Gasthaus"],
    job: "Head Chef",
    start: "10:00",
    end: "18:30",
    daysOff: [0, 1],
  },
  {
    key: "leon",
    name: "Leon Fischer",
    role: "worker",
    places: ["Gasthaus"],
    job: "Chef",
    start: "11:00",
    end: "19:30",
    daysOff: [1, 2],
  },
  {
    key: "noha",
    name: "Noha Haddad",
    role: "worker",
    places: ["Gasthaus"],
    job: "Support Chef",
    start: "08:00",
    end: "16:00",
    daysOff: [2, 3],
  },
  {
    key: "mandala",
    name: "Mandala Rai",
    role: "worker",
    places: ["Gasthaus", "Hotel"],
    job: "Dish Washing",
    start: "16:00",
    end: "23:00",
    daysOff: [3, 4],
  },
  {
    key: "dev",
    name: "Dev Patel",
    role: "worker",
    places: ["Gasthaus"],
    job: "Dish Washing",
    start: "17:00",
    end: "23:30",
    daysOff: [0, 4],
  },
  {
    key: "quina",
    name: "Quina Santos",
    role: "worker",
    places: ["Gasthaus"],
    job: "Service",
    start: "16:00",
    end: "23:15",
    daysOff: [1, 5],
  },
  {
    key: "renn",
    name: "Renn Weber",
    role: "worker",
    places: ["Hotel"],
    job: "Breakfast service",
    start: "06:30",
    end: "14:30",
    daysOff: [2, 6],
  },
  {
    key: "sabrina",
    name: "Sabrina Wolf",
    role: "worker",
    places: ["Hotel"],
    job: "Reception",
    start: "14:00",
    end: "22:00",
    daysOff: [3, 6],
  },
  {
    key: "angie",
    name: "Angie Braun",
    role: "worker",
    places: ["Hotel"],
    job: "Housekeeping",
    status: "sick",
    start: "08:00",
    end: "15:00",
    daysOff: [0, 6],
  },
];

function emailOf(p: Person) {
  return `${p.key}@example.com`;
}

/** Small deterministic jitter (minutes) so worked times look real: -4..+6. */
function jitter(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 11) - 4) * MINUTE;
}

function at(date: string, time: string): number {
  const ms = berlinToUtc(date, time);
  if (ms === null) throw new Error(`Bad Berlin time ${date} ${time}`);
  return ms;
}

/** Monday of the Berlin week containing `date` ("YYYY-MM-DD"). */
function mondayOf(date: string): string {
  return addDays(date, -weekdayOf(date));
}

/** 0 = Monday … 6 = Sunday. 1970-01-01 was a Thursday (3). */
function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) / 86400000 + 3) % 7;
}

function roundToQuarter(ms: number) {
  return Math.floor(ms / (15 * MINUTE)) * 15 * MINUTE;
}

function assertLocal() {
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/;
  const backendIsLocal = local.test(process.env.CONVEX_CLOUD_URL ?? "");
  const issuerIsLocal = local.test(process.env.CLERK_JWT_ISSUER_DOMAIN ?? "");
  if (!backendIsLocal || !issuerIsLocal) {
    throw new Error(
      "localSeed only runs on a local screenshot backend (scripts/screenshots.mjs).",
    );
  }
}

/**
 * Changes a shift behind the page's back (as if the person tapped or another admin saved),
 * for the "changed while you were editing" screenshot: the shift that started at this
 * Berlin date + time gets a clock-out `minutes` later. Local screenshot backend only.
 */
export const nudge = internalMutation({
  args: { date: v.string(), time: v.string(), minutes: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    assertLocal();
    const clockIn = at(args.date, args.time);
    const shift = await ctx.db
      .query("shifts")
      .withIndex("by_clockIn", (q) => q.eq("clockIn", clockIn))
      .first();
    if (!shift || shift.clockOut === undefined)
      throw new Error("No such closed shift");
    await ctx.db.patch(shift._id, {
      clockOut: shift.clockOut + args.minutes * MINUTE,
    });
    return null;
  },
});

export const seed = internalMutation({
  args: {
    // Optional extra state for one screenshot: the signed-in worker (Sabrina) already has an
    // open shift at this place, started this many minutes ago (tap "other place" / double tap).
    workerOpenAt: v.optional(
      v.object({
        place: v.union(v.literal("Gasthaus"), v.literal("Hotel")),
        minutesAgo: v.number(),
      }),
    ),
    // Sabrina's open shift (workerOpenAt) has a break that started this many minutes ago
    // (the tap then ends it: "Break over").
    workerBreakMinutesAgo: v.optional(v.number()),
    // Replace the worker's plans today with these (minutes from now; negative = in the past),
    // e.g. a split day with a break, for the "planned break" note when clocking out.
    workerPlans: v.optional(
      v.array(v.object({ startMin: v.number(), endMin: v.number() })),
    ),
    // Stefan (manager) has been in this many minutes instead of 10h 20m (= 9h 35m of work after
    // the legal 45-minute break, a heads-up; e.g. 700 = over 10h of work).
    managerOpenMinutes: v.optional(v.number()),
    // Edge cases for the dashboard and Schedule (edge-case review 2026-11-08):
    nightNoShow: v.optional(v.boolean()), // Noha planned yesterday 23:00–07:00 at the Hotel, no tap
    cameAfterAll: v.optional(v.boolean()), // Mandala marked "Not coming" but tapped in anyway
    notComing: v.optional(v.boolean()), // Angie's plans today and in 2 days marked "Not coming: Sick"
    splitDay: v.optional(v.boolean()), // Renn has two plans today (Hotel morning, Gasthaus evening)
    // Leon worked 24.10.2026 22:00 – 25.10.2026 04:00 (the night the clocks go back).
    octoberNight: v.optional(v.boolean()),
    // Sabrina's calendar shows every day state (2026-11-17): a missed Gasthaus plan two days
    // ago, a forgotten clock-out 6 days ago, an unchecked day over 10h 8 days ago, and
    // upcoming plans at the Gasthaus as well as the Hotel.
    workerCalendar: v.optional(v.boolean()),
    // The "Phone battery dead" manual shift gets a change history (added, then edited).
    // Only for code that has `shifts.history` (2026-11-08 and later).
    history: v.optional(v.boolean()),
    // A quiet day (2026-11-21): no worked or planned shifts at all, for the empty Dashboard.
    empty: v.optional(v.boolean()),
  },
  returns: v.object({
    tokens: v.object({ Gasthaus: v.string(), Hotel: v.string() }),
    emails: v.object({
      admin: v.string(),
      manager: v.string(),
      worker: v.string(),
    }),
  }),
  handler: async (ctx, args) => {
    assertLocal();

    // Wipe everything (throwaway local database).
    for (const table of [
      "dayChecks",
      "roomCounts",
      "plannedShifts",
      "shifts",
      "employees",
      "jobs",
      "locations",
    ] as const) {
      for (const row of await ctx.db.query(table).collect()) {
        await ctx.db.delete(row._id);
      }
    }

    const now = Date.now();
    const today = berlinDateKey(now);
    const yesterday = addDays(today, -1);

    const placeIds = {} as Record<Place, Id<"locations">>;
    for (const place of ["Gasthaus", "Hotel"] as Place[]) {
      placeIds[place] = await ctx.db.insert("locations", {
        name: place,
        tagToken: LOCAL_TOKENS[place],
        active: true,
        ...(place === "Hotel" ? { hasRooms: true } : {}),
      });
    }

    const jobIds = new Map<string, Id<"jobs">>();
    for (const [order, job] of JOBS.entries()) {
      jobIds.set(
        job.name,
        await ctx.db.insert("jobs", {
          name: job.name,
          locationId: placeIds[job.place],
          order,
          active: true,
        }),
      );
    }

    const ids = new Map<string, Id<"employees">>();
    for (const p of PEOPLE) {
      const email = emailOf(p);
      const locationIds = p.places.map((pl) => placeIds[pl]);
      ids.set(
        p.key,
        await ctx.db.insert("employees", {
          name: p.name,
          email,
          clerkId: `local:${email}`,
          role: p.role,
          active: true,
          homeLocationId: locationIds[0],
          locationIds,
          status: p.status,
          jobId: jobIds.get(p.job),
          note: p.key === "quina" ? "No late shifts on Fridays." : undefined,
        }),
      );
    }
    const adminId = ids.get("admin")!;

    // Days replaced by the hand-made situations below ("key|date").
    const someDay = addDays(today, -3);
    const manualDay = addDays(today, -4);
    const skipWorked = new Set([`sabrina|${someDay}`, `manager|${manualDay}`]);

    // Plans: last week to the end of next week, from each person's usual pattern.
    // Worked shifts: every planned day before today (with a little jitter), except sick days.
    const from = addDays(mondayOf(today), -7);
    // Booked Hotel rooms per night: busier at weekends; the last days of next week are
    // not typed in yet, so the Schedule shows "–" there.
    const ROOMS_BY_WEEKDAY = [14, 12, 16, 19, 27, 31, 22]; // Mon … Sun
    for (let i = 0; i < 18; i++) {
      const date = addDays(from, i);
      await ctx.db.insert("roomCounts", {
        locationId: placeIds.Hotel,
        date,
        rooms: ROOMS_BY_WEEKDAY[i % 7] + (i >= 7 && i < 14 ? 2 : 0),
        updatedBy: ids.get("manager")!,
        updatedAt: now,
      });
    }
    for (let i = 0; i < 21; i++) {
      const date = addDays(from, i);
      for (const p of PEOPLE) {
        if (p.daysOff.includes(weekdayOf(date))) continue;
        if (date === today) continue; // today's plans are below
        if (date === yesterday && (p.key === "dev" || p.key === "noha"))
          continue;
        const start = at(date, p.start);
        const end = at(date, p.end);
        const employeeId = ids.get(p.key)!;
        const locationId = placeIds[p.places[0]];
        await ctx.db.insert("plannedShifts", {
          employeeId,
          locationId,
          start,
          end,
          jobId: jobIds.get(p.job),
          // Planned breaks (2026-11-15): Leon and Renn get 30 min on their long shifts.
          ...((p.key === "leon" || p.key === "renn") && end - start >= 7 * HOUR
            ? { breakMin: 30 }
            : {}),
          updatedBy: adminId,
          updatedAt: now,
        });
        if (skipWorked.has(`${p.key}|${date}`)) continue;
        if (
          date < today &&
          !(p.status === "sick" && date >= addDays(today, -2))
        ) {
          const clockIn = start + jitter(`${p.key}${date}in`);
          await ctx.db.insert("shifts", {
            employeeId,
            locationId,
            clockIn,
            clockOut: end + jitter(`${p.key}${date}out`),
            source: "nfc",
            // Breaks (2026-11-15): Leon taps a 7-minute smoke break and a 30-minute meal
            // break; Renn a 15-minute break; Quina tapped none and said "30 min" at
            // clock-out. Everyone else tapped none: the legal minimum comes off.
            ...(p.key === "leon"
              ? {
                  breaks: [
                    { start: clockIn + 2 * HOUR, end: clockIn + 2 * HOUR + 7 * MINUTE },
                    { start: clockIn + 4 * HOUR, end: clockIn + 4.5 * HOUR },
                  ],
                }
              : p.key === "renn"
                ? { breaks: [{ start: clockIn + 3 * HOUR, end: clockIn + 3.25 * HOUR }] }
                : p.key === "quina"
                  ? { declaredBreakMin: 30 }
                  : {}),
          });
        }
      }
    }

    // Hand-made rows below. Run after midnight, some of them start yesterday and would overlap
    // that person's regular shift from the loop above; the loop's row is dropped at the end.
    const handMade: {
      table: "shifts" | "plannedShifts";
      key: string;
      from: number;
      to: number;
    }[] = [];
    const plan = async (
      key: string,
      place: Place,
      start: number,
      end: number,
      openEnd?: boolean,
    ) => {
      const p = PEOPLE.find((x) => x.key === key)!;
      handMade.push({ table: "plannedShifts", key, from: start, to: end });
      return await ctx.db.insert("plannedShifts", {
        employeeId: ids.get(key)!,
        locationId: placeIds[place],
        start,
        end,
        ...(openEnd ? { openEnd: true } : {}),
        jobId: jobIds.get(p.job),
        updatedBy: adminId,
        updatedAt: now,
      });
    };
    const work = async (
      key: string,
      place: Place,
      clockIn: number,
      clockOut?: number,
      breaks?: { start: number; end?: number }[],
    ) => {
      handMade.push({
        table: "shifts",
        key,
        from: clockIn,
        to: clockOut ?? now,
      });
      return await ctx.db.insert("shifts", {
        employeeId: ids.get(key)!,
        locationId: placeIds[place],
        clockIn,
        clockOut,
        source: "nfc",
        ...(breaks ? { breaks } : {}),
      });
    };

    // In now: Leon and Quina at the Gasthaus, Renn at the Hotel (planned and tapped in).
    // Quina's end isn't fixed ("…–open", 2026-11-15).
    for (const [key, place, hoursAgo, length, openEnd] of [
      ["leon", "Gasthaus", 3, 8, false],
      ["quina", "Gasthaus", 2, 7, true],
      ["renn", "Hotel", 4, 8, false],
    ] as const) {
      const start = roundToQuarter(now - hoursAgo * HOUR);
      await plan(key, place, start, start + length * HOUR, openEnd);
      // Renn is on a break right now (tapped "Start break" 12 minutes ago).
      await work(
        key,
        place,
        start + jitter(`${key}now`),
        undefined,
        key === "renn" ? [{ start: now - 12 * MINUTE }] : undefined,
      );
    }

    // Heads-up: Stefan has been in at the Gasthaus for 10h 20m, no break tapped: 9h 35m of
    // work after the legal 45 minutes (live warning from 9h 30m of work).
    {
      const start = now - (args.managerOpenMinutes ?? 10 * 60 + 20) * MINUTE;
      await plan(
        "manager",
        "Gasthaus",
        roundToQuarter(start),
        roundToQuarter(start) + 10 * HOUR,
      );
      await work("manager", "Gasthaus", start);
    }

    // Forgotten clock-out: Dev tapped in ~20 hours ago and never tapped out (> 12h = flagged).
    {
      const start = roundToQuarter(now - 20 * HOUR);
      await plan("dev", "Gasthaus", start, start + 6.5 * HOUR);
      await work("dev", "Gasthaus", start + 2 * MINUTE);
    }

    // Over 10 hours yesterday: Noha worked 07:55–19:10 (11h 15m), not confirmed yet.
    await plan(
      "noha",
      "Gasthaus",
      at(yesterday, "08:00"),
      at(yesterday, "16:00"),
    );
    await work(
      "noha",
      "Gasthaus",
      at(yesterday, "07:55"),
      at(yesterday, "19:10"),
    );

    // Planned but not clocked in: Mandala's Hotel shift started 40 minutes ago, no tap.
    const absence = (reason: string) => ({
      reason,
      markedBy: adminId,
      markedAt: now - 30 * MINUTE,
    });
    {
      const start = roundToQuarter(now - 40 * MINUTE);
      const planId = await plan("mandala", "Hotel", start, start + 6 * HOUR);
      if (args.cameAfterAll) {
        // Marked "Not coming", then she turned up and tapped in after all.
        await ctx.db.patch(planId, { absence: absence("Sick") });
        await work("mandala", "Hotel", start + 25 * MINUTE);
      }
    }

    // Sick: Angie is marked Sick and was planned today (shows as "Marked Sick").
    {
      const start = roundToQuarter(now - 1 * HOUR);
      const planId = await plan("angie", "Hotel", start, start + 7 * HOUR);
      if (args.notComing) {
        await ctx.db.patch(planId, { absence: absence("Sick") });
        const later = await ctx.db
          .query("plannedShifts")
          .withIndex("by_employee_start", (q) =>
            q.eq("employeeId", ids.get("angie")!).gt("start", now + 24 * HOUR),
          )
          .first();
        if (later) await ctx.db.patch(later._id, { absence: absence("Sick") });
      }
    }

    // A night shift planned yesterday that nobody tapped in for (still running after midnight).
    if (args.nightNoShow) {
      await plan("noha", "Hotel", at(yesterday, "23:00"), at(today, "07:00"));
    }

    // Split day today: Renn at the Hotel in the morning and the Gasthaus in the evening.
    if (args.splitDay) {
      await plan("renn", "Hotel", at(today, "06:30"), at(today, "10:30"));
      await plan("renn", "Gasthaus", at(today, "17:00"), at(today, "21:00"));
    }

    if (args.octoberNight) {
      await work(
        "leon",
        "Gasthaus",
        at("2026-10-24", "22:00"),
        at("2026-10-25", "04:00"),
      );
    }

    // Later today: Sabrina at reception (or, for one screenshot, already clocked in).
    if (args.workerOpenAt) {
      await work(
        "sabrina",
        args.workerOpenAt.place,
        now - args.workerOpenAt.minutesAgo * MINUTE,
        undefined,
        args.workerBreakMinutesAgo !== undefined
          ? [{ start: now - args.workerBreakMinutesAgo * MINUTE }]
          : undefined,
      );
    }
    if (args.workerPlans) {
      for (const p of args.workerPlans) {
        await plan(
          "sabrina",
          "Hotel",
          now + p.startMin * MINUTE,
          now + p.endMin * MINUTE,
        );
      }
    } else {
      const start = roundToQuarter(now + 2 * HOUR);
      await plan("sabrina", "Hotel", start, start + 8 * HOUR);
    }

    // Break shift and open ends (2026-11-15), on Friday of this week so the Schedule shows
    // them: Stefan (Head Chef) 10:00–14:00 + 17:00–21:00, Leon 18:00–open at the Gasthaus;
    // Sabrina 17:00–open at the Hotel tomorrow (her calendar and Next shift).
    {
      const fri = addDays(mondayOf(today), 4);
      if (fri !== today) {
        // Their usual plans that day go first (same start minute would look hand-made).
        for (const key of ["manager", "leon"]) {
          const usual = await ctx.db
            .query("plannedShifts")
            .withIndex("by_employee_start", (q) =>
              q
                .eq("employeeId", ids.get(key)!)
                .gte("start", at(fri, "00:00"))
                .lt("start", at(addDays(fri, 1), "00:00")),
            )
            .collect();
          for (const r of usual) await ctx.db.delete(r._id);
        }
        await plan("manager", "Gasthaus", at(fri, "10:00"), at(fri, "14:00"));
        await plan("manager", "Gasthaus", at(fri, "17:00"), at(fri, "21:00"));
        await plan("leon", "Gasthaus", at(fri, "18:00"), at(fri, "22:00"), true);
      }
      const tomorrow = addDays(today, 1);
      await plan("sabrina", "Hotel", at(tomorrow, "17:00"), at(tomorrow, "21:00"), true);
    }

    if (args.workerCalendar) {
      const d = (n: number) => addDays(today, n);
      await plan("sabrina", "Gasthaus", at(d(-2), "09:00"), at(d(-2), "12:30")); // missed
      // Never clocked out. Saved with an end first, so only that day's shift is replaced
      // (an open row would drop every later loop shift up to now), then the end is removed.
      const open = await work("sabrina", "Hotel", at(d(-6), "13:58"), at(d(-6), "22:00"));
      await ctx.db.patch(open, { clockOut: undefined });
      await work("sabrina", "Hotel", at(d(-8), "08:00"), at(d(-8), "19:30")); // over 10h
      await plan("sabrina", "Gasthaus", at(d(3), "10:00"), at(d(3), "14:00"));
      await plan("sabrina", "Gasthaus", at(d(5), "18:00"), at(d(5), "22:00"));
    }

    // An edited and a manual shift from earlier this week or last week, for the audit notes.
    const edited = await work(
      "sabrina",
      "Hotel",
      at(someDay, "14:02"),
      at(someDay, "22:10"),
    );
    await ctx.db.patch(edited, {
      originalClockIn: at(someDay, "14:02"),
      originalClockOut: at(someDay, "23:58"),
      editedBy: adminId,
      editedAt: now - 2 * 24 * HOUR,
      editReason: "Forgot to clock out",
    });
    const manual = await ctx.db.insert("shifts", {
      employeeId: ids.get("manager")!,
      locationId: placeIds.Gasthaus,
      clockIn: at(manualDay, "10:00"),
      clockOut: at(manualDay, "18:30"),
      source: "manual",
      editedBy: adminId,
      editedAt: now - 3 * 24 * HOUR,
      editReason: "Phone battery dead",
    });
    if (args.history) {
      // Added by hand, later corrected: two entries, so "All changes (2)" shows.
      await ctx.db.patch(manual, {
        originalClockIn: at(manualDay, "10:00"),
        originalClockOut: at(manualDay, "18:00"),
        editedAt: now - 2 * 24 * HOUR,
        editReason: "Stayed for the delivery",
        history: [
          {
            action: "add",
            by: adminId,
            at: now - 3 * 24 * HOUR,
            reason: "Phone battery dead",
            clockIn: at(manualDay, "10:00"),
            clockOut: at(manualDay, "18:00"),
          },
          {
            action: "edit",
            by: adminId,
            at: now - 2 * 24 * HOUR,
            reason: "Stayed for the delivery",
            clockIn: at(manualDay, "10:00"),
            clockOut: at(manualDay, "18:30"),
          },
        ],
      } as Partial<Doc<"shifts">>); // `history` exists from 2026-11-08 on
    }

    // Drop loop rows that overlap a hand-made row of the same person (see `handMade`).
    for (const h of handMade) {
      const employeeId = ids.get(h.key)!;
      if (h.table === "shifts") {
        const rows = await ctx.db
          .query("shifts")
          .withIndex("by_employee_clockIn", (q) =>
            q
              .eq("employeeId", employeeId)
              .gte("clockIn", h.from - 20 * HOUR)
              .lt("clockIn", h.to),
          )
          .collect();
        for (const r of rows) {
          const isHandMade = handMade.some(
            (o) =>
              o.table === "shifts" && o.key === h.key && o.from === r.clockIn,
          );
          if (isHandMade) continue;
          if (
            (r.clockOut ?? now) > h.from &&
            r.source === "nfc" &&
            r.editedBy === undefined
          )
            await ctx.db.delete(r._id);
        }
      } else {
        const rows = await ctx.db
          .query("plannedShifts")
          .withIndex("by_employee_start", (q) =>
            q
              .eq("employeeId", employeeId)
              .gte("start", h.from - 20 * HOUR)
              .lt("start", h.to),
          )
          .collect();
        for (const r of rows) {
          const isHandMade = handMade.some(
            (o) =>
              o.table === "plannedShifts" &&
              o.key === h.key &&
              o.from === r.start,
          );
          if (!isHandMade && r.end > h.from) await ctx.db.delete(r._id);
        }
      }
    }

    if (args.empty) {
      for (const r of await ctx.db.query("shifts").collect()) await ctx.db.delete(r._id);
      for (const r of await ctx.db.query("plannedShifts").collect()) await ctx.db.delete(r._id);
    }

    const byKey = (k: string) => emailOf(PEOPLE.find((p) => p.key === k)!);
    return {
      tokens: { ...LOCAL_TOKENS },
      emails: {
        admin: byKey("admin"),
        manager: byKey("manager"),
        worker: byKey("sabrina"),
      },
    };
  },
});

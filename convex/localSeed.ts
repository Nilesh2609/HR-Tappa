import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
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
  { key: "admin", name: "Katharina Berg", role: "admin", places: ["Gasthaus", "Hotel"], job: "Office", start: "09:00", end: "17:00", daysOff: [5, 6] },
  { key: "manager", name: "Stefan Maier", role: "manager", places: ["Gasthaus"], job: "Head Chef", start: "10:00", end: "18:30", daysOff: [0, 1] },
  { key: "leon", name: "Leon Fischer", role: "worker", places: ["Gasthaus"], job: "Chef", start: "11:00", end: "19:30", daysOff: [1, 2] },
  { key: "noha", name: "Noha Haddad", role: "worker", places: ["Gasthaus"], job: "Support Chef", start: "08:00", end: "16:00", daysOff: [2, 3] },
  { key: "mandala", name: "Mandala Rai", role: "worker", places: ["Gasthaus", "Hotel"], job: "Dish Washing", start: "16:00", end: "23:00", daysOff: [3, 4] },
  { key: "dev", name: "Dev Patel", role: "worker", places: ["Gasthaus"], job: "Dish Washing", start: "17:00", end: "23:30", daysOff: [0, 4] },
  { key: "quina", name: "Quina Santos", role: "worker", places: ["Gasthaus"], job: "Service", start: "16:00", end: "23:15", daysOff: [1, 5] },
  { key: "renn", name: "Renn Weber", role: "worker", places: ["Hotel"], job: "Breakfast service", start: "06:30", end: "14:30", daysOff: [2, 6] },
  { key: "sabrina", name: "Sabrina Wolf", role: "worker", places: ["Hotel"], job: "Reception", start: "14:00", end: "22:00", daysOff: [3, 6] },
  { key: "angie", name: "Angie Braun", role: "worker", places: ["Hotel"], job: "Housekeeping", status: "sick", start: "08:00", end: "15:00", daysOff: [0, 6] },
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
  },
  returns: v.object({
    tokens: v.object({ Gasthaus: v.string(), Hotel: v.string() }),
    emails: v.object({ admin: v.string(), manager: v.string(), worker: v.string() }),
  }),
  handler: async (ctx, args) => {
    const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/;
    const backendIsLocal = local.test(process.env.CONVEX_CLOUD_URL ?? "");
    const issuerIsLocal = local.test(process.env.CLERK_JWT_ISSUER_DOMAIN ?? "");
    if (!backendIsLocal || !issuerIsLocal) {
      throw new Error(
        "localSeed only runs on a local screenshot backend (scripts/screenshots.mjs).",
      );
    }

    // Wipe everything (throwaway local database).
    for (const table of [
      "dayChecks",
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
    for (let i = 0; i < 21; i++) {
      const date = addDays(from, i);
      for (const p of PEOPLE) {
        if (p.daysOff.includes(weekdayOf(date))) continue;
        if (date === today) continue; // today's plans are below
        if (date === yesterday && (p.key === "dev" || p.key === "noha")) continue;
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
          updatedBy: adminId,
          updatedAt: now,
        });
        if (skipWorked.has(`${p.key}|${date}`)) continue;
        if (date < today && !(p.status === "sick" && date >= addDays(today, -2))) {
          await ctx.db.insert("shifts", {
            employeeId,
            locationId,
            clockIn: start + jitter(`${p.key}${date}in`),
            clockOut: end + jitter(`${p.key}${date}out`),
            source: "nfc",
          });
        }
      }
    }

    const plan = async (key: string, place: Place, start: number, end: number) => {
      const p = PEOPLE.find((x) => x.key === key)!;
      await ctx.db.insert("plannedShifts", {
        employeeId: ids.get(key)!,
        locationId: placeIds[place],
        start,
        end,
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
    ) =>
      await ctx.db.insert("shifts", {
        employeeId: ids.get(key)!,
        locationId: placeIds[place],
        clockIn,
        clockOut,
        source: "nfc",
      });

    // In now: Leon and Quina at the Gasthaus, Renn at the Hotel (planned and tapped in).
    for (const [key, place, hoursAgo, length] of [
      ["leon", "Gasthaus", 3, 8],
      ["quina", "Gasthaus", 2, 7],
      ["renn", "Hotel", 4, 8],
    ] as const) {
      const start = roundToQuarter(now - hoursAgo * HOUR);
      await plan(key, place, start, start + length * HOUR);
      await work(key, place, start + jitter(`${key}now`));
    }

    // Heads-up: Stefan has been in at the Gasthaus for 9h 40m (live warning from 9h 30m).
    {
      const start = now - (9 * 60 + 40) * MINUTE;
      await plan("manager", "Gasthaus", roundToQuarter(start), roundToQuarter(start) + 10 * HOUR);
      await work("manager", "Gasthaus", start);
    }

    // Forgotten clock-out: Dev tapped in ~20 hours ago and never tapped out (> 12h = flagged).
    {
      const start = roundToQuarter(now - 20 * HOUR);
      await plan("dev", "Gasthaus", start, start + 6.5 * HOUR);
      await work("dev", "Gasthaus", start + 2 * MINUTE);
    }

    // Over 10 hours yesterday: Noha worked 07:55–19:10 (11h 15m), not confirmed yet.
    await plan("noha", "Gasthaus", at(yesterday, "08:00"), at(yesterday, "16:00"));
    await work("noha", "Gasthaus", at(yesterday, "07:55"), at(yesterday, "19:10"));

    // Planned but not clocked in: Mandala's Hotel shift started 40 minutes ago, no tap.
    {
      const start = roundToQuarter(now - 40 * MINUTE);
      await plan("mandala", "Hotel", start, start + 6 * HOUR);
    }

    // Sick: Angie is marked Sick and was planned today (shows as "Marked Sick").
    {
      const start = roundToQuarter(now - 1 * HOUR);
      await plan("angie", "Hotel", start, start + 7 * HOUR);
    }

    // Later today: Sabrina at reception (or, for one screenshot, already clocked in).
    if (args.workerOpenAt) {
      await work(
        "sabrina",
        args.workerOpenAt.place,
        now - args.workerOpenAt.minutesAgo * MINUTE,
      );
    }
    {
      const start = roundToQuarter(now + 2 * HOUR);
      await plan("sabrina", "Hotel", start, start + 8 * HOUR);
    }

    // An edited and a manual shift from earlier this week or last week, for the audit notes.
    const edited = await work("sabrina", "Hotel", at(someDay, "14:02"), at(someDay, "22:10"));
    await ctx.db.patch(edited, {
      originalClockIn: at(someDay, "14:02"),
      originalClockOut: at(someDay, "23:58"),
      editedBy: adminId,
      editedAt: now - 2 * 24 * HOUR,
      editReason: "Forgot to clock out",
    });
    await ctx.db.insert("shifts", {
      employeeId: ids.get("manager")!,
      locationId: placeIds.Gasthaus,
      clockIn: at(manualDay, "10:00"),
      clockOut: at(manualDay, "18:30"),
      source: "manual",
      editedBy: adminId,
      editedAt: now - 3 * 24 * HOUR,
      editReason: "Phone battery dead",
    });

    const byKey = (k: string) => emailOf(PEOPLE.find((p) => p.key === k)!);
    return {
      tokens: { ...LOCAL_TOKENS },
      emails: { admin: byKey("admin"), manager: byKey("manager"), worker: byKey("sabrina") },
    };
  },
});

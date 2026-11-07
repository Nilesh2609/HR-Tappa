import { v } from "convex/values";
import { internalMutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  addDays,
  berlinDateKey,
  berlinToUtc,
  daysBetween,
  weekDateKeys,
} from "../lib/time";
import { getCurrentEmployee } from "./lib/auth";
import { randomTagToken } from "./lib/tokens";

// Demo data for the TEST (dev) database: two places (Gasthaus, Hotel), their jobs, managers
// and workers for each, three weeks of realistic shifts and two weeks of schedule (with people
// covering other jobs and places). Internal, so browsers can't call it.
//
//   npx convex run demo:refresh
//
// Safe to run again: it first removes the previous fake people (emails ending @example.com)
// and their shifts, then creates everything fresh, so "In now" matches the current time.
// It hard-deletes fake rows, which the app itself never does (rule 6). That's why it refuses
// to run on the production database.

const PRODUCTION_DEPLOYMENT = "savory-gull-454";
const FAKE_EMAIL = "@example.com";
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAYS_BACK = 20; // three weeks including today

type Place = "Gasthaus" | "Hotel" | "Office";
type Pattern =
  "office" | "kitchen" | "lunch" | "evening" | "early" | "late" | "night";

/** Start and end (Berlin wall clock) of each kind of shift. Night ends the next day. */
const PATTERNS: Record<
  Pattern,
  { start: string; end: string; nextDay?: boolean }
> = {
  office: { start: "09:00", end: "17:30" },
  kitchen: { start: "10:00", end: "19:30" },
  lunch: { start: "10:00", end: "15:30" },
  evening: { start: "16:00", end: "23:15" },
  early: { start: "06:30", end: "14:45" },
  late: { start: "14:00", end: "22:15" },
  night: { start: "22:00", end: "06:30", nextDay: true },
};

type Job =
  | "Head Chef"
  | "Chef"
  | "Support Chef"
  | "Dish Washing"
  | "Service"
  | "Reception"
  | "Housekeeping"
  | "Hotel kitchen"
  | "Breakfast service"
  | "Office"
  | "Hausmeister";

/** The Hotel Rennschuh jobs (same list as `jobs.seedStandard`), with the place they belong to. */
const JOBS: { name: Job; place: Place }[] = [
  { name: "Head Chef", place: "Gasthaus" },
  { name: "Chef", place: "Gasthaus" },
  { name: "Support Chef", place: "Gasthaus" },
  { name: "Dish Washing", place: "Gasthaus" },
  { name: "Service", place: "Gasthaus" },
  { name: "Reception", place: "Hotel" },
  { name: "Housekeeping", place: "Hotel" },
  { name: "Hotel kitchen", place: "Hotel" },
  { name: "Breakfast service", place: "Hotel" },
  { name: "Office", place: "Hotel" },
  { name: "Hausmeister", place: "Hotel" },
];

type Person = {
  name: string;
  role: "admin" | "manager" | "worker";
  home: Place;
  job?: Job; // missing = no usual job yet
  pattern: Pattern;
  active?: false;
  also?: Place[]; // other places they work at (shown as extra tags)
  status?: "vacation" | "sick" | "off" | "training"; // missing = working
};

/** A split day: morning in the Hotel, evening in the Gasthaus (Nilesh, 2026-11-07). */
const SPLIT_DAY: { place: Place; job: Job; start: string; end: string }[] = [
  { place: "Hotel", job: "Breakfast service", start: "08:00", end: "13:00" },
  { place: "Gasthaus", job: "Service", start: "18:00", end: "22:00" },
];

const NOTES: Record<string, string> = {
  Oliver: "Orders fish and vegetables on Tuesdays. Plan him in early that day.",
  Mandala: "Prefers evening shifts. No shifts on Sunday mornings.",
  Noha: "Learning on the grill. Pair with Oliver or Stefan.",
  "Hannah Wolf": "Can help in the Hotel kitchen at breakfast.",
  Katharina: "Owner.",
};

// Gasthaus: Nilesh's real team list (2026-11-06), with made-up emails. Hotel: example staff.
// Admins besides Nilesh: Katharina (owner) and Maya, who only work in the Office, and Oliver
// (Gasthaus). Gasthaus managers: Stefan and Martin. Hotel managers: Sabrina and Angie.
// Receptionists are workers (job "Reception"). Nilesh, Mandala and Renn work at both places.
const PEOPLE: Person[] = [
  {
    name: "Maya",
    role: "admin",
    home: "Office",
    job: "Office",
    pattern: "office",
  },
  {
    name: "Katharina",
    role: "admin",
    home: "Office",
    job: "Office",
    pattern: "office",
  },
  // Gasthaus
  {
    name: "Oliver",
    role: "admin", // Head Chef and admin of the Gasthaus (Nilesh, 2026-11-07)
    home: "Gasthaus",
    job: "Head Chef",
    pattern: "kitchen",
  },
  {
    name: "Stefan",
    role: "manager", // Gasthaus manager (Nilesh, 2026-11-07)
    home: "Gasthaus",
    job: "Chef",
    pattern: "evening",
  },
  {
    name: "Leon",
    role: "worker",
    home: "Gasthaus",
    job: "Chef",
    pattern: "lunch",
  },
  {
    name: "Noha",
    role: "worker",
    home: "Gasthaus",
    job: "Support Chef",
    pattern: "lunch",
  },
  {
    name: "Mandala",
    role: "worker",
    home: "Gasthaus",
    also: ["Hotel"],
    job: "Dish Washing",
    pattern: "evening",
  },
  {
    name: "Dev",
    role: "worker",
    home: "Gasthaus",
    job: "Dish Washing",
    pattern: "lunch",
    status: "sick",
  },
  {
    name: "Martin",
    role: "manager", // Gasthaus manager (Nilesh, 2026-11-07)
    home: "Gasthaus",
    job: "Service",
    pattern: "evening",
  },
  {
    name: "Quina",
    role: "worker",
    home: "Gasthaus",
    job: "Service",
    pattern: "lunch",
    status: "vacation",
  },
  {
    name: "Renn",
    role: "worker",
    home: "Gasthaus",
    also: ["Hotel"],
    job: "Service",
    pattern: "evening",
  },
  {
    name: "Jana Lange",
    role: "worker",
    home: "Gasthaus",
    job: "Service",
    pattern: "lunch",
    active: false,
  },
  // Hotel
  // Hotel managers who also work in the Office.
  {
    name: "Sabrina",
    role: "manager",
    home: "Hotel",
    also: ["Office"],
    pattern: "office",
  },
  {
    name: "Angie",
    role: "manager",
    home: "Hotel",
    also: ["Office"],
    pattern: "late",
  },
  {
    name: "Marie Koch",
    role: "worker",
    home: "Hotel",
    job: "Reception",
    pattern: "early",
  },
  {
    name: "Ivan Petrov",
    role: "worker",
    home: "Hotel",
    job: "Reception",
    pattern: "night",
  },
  {
    name: "Hannah Wolf",
    role: "worker",
    home: "Hotel",
    job: "Housekeeping",
    pattern: "early",
  },
  {
    name: "Lea Klein",
    role: "worker",
    home: "Hotel",
    job: "Housekeeping",
    pattern: "early",
    status: "training",
  },
  {
    name: "Aylin Öztürk",
    role: "worker",
    home: "Hotel",
    job: "Housekeeping",
    pattern: "early",
  },
  {
    name: "Noah Schäfer",
    role: "worker",
    home: "Hotel",
    job: "Hotel kitchen",
    pattern: "early",
  },
  {
    name: "Clara Jung",
    role: "worker",
    home: "Hotel",
    job: "Breakfast service",
    pattern: "early",
  },
  {
    name: "Moritz Weiß",
    role: "worker",
    home: "Hotel",
    job: "Hausmeister",
    pattern: "office",
  },
];

/** "Moritz Weiß" → "moritz.weiss@example.com" */
function emailFor(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, ".");
  return `${ascii}${FAKE_EMAIL}`;
}

/** Small repeatable "random" number 0…n-1, so the data looks natural but is the same each run. */
function jitter(a: number, b: number, n: number): number {
  return Math.abs((a * 7919 + b * 104729 + 13) % n);
}

async function placeNamed(
  ctx: MutationCtx,
  name: Place,
): Promise<Id<"locations">> {
  const all = await ctx.db.query("locations").collect();
  const found = all.find(
    (l) => l.active && l.name.toLowerCase() === name.toLowerCase(),
  );
  if (found) return found._id;
  // The old test seed called the only place "Main entrance": reuse it as the Gasthaus.
  const old = all.find((l) => l.active && l.name === "Main entrance");
  if (old && name === "Gasthaus") {
    await ctx.db.patch(old._id, { name });
    return old._id;
  }
  return await ctx.db.insert("locations", {
    name,
    tagToken: randomTagToken(),
    active: true,
  });
}

function isProduction(): boolean {
  return (process.env.CONVEX_CLOUD_URL ?? "").includes(PRODUCTION_DEPLOYMENT);
}

/**
 * Is this the test site? Then admins see the temporary demo tabs (Admin / Manager / Workers).
 * Decided by the database, not the browser, so the live site can never show them.
 */
export const enabled = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const me = await getCurrentEmployee(ctx); // signed-in admins only
    return !isProduction() && me !== null && me.active && me.role === "admin";
  },
});

export const refresh = internalMutation({
  args: {},
  returns: v.object({
    removedPeople: v.number(),
    people: v.number(),
    shifts: v.number(),
    plannedShifts: v.number(),
    gasthausTapPath: v.string(),
    hotelTapPath: v.string(),
  }),
  handler: async (ctx) => {
    if (isProduction()) {
      throw new Error(
        "Demo data is for the test database only, not production.",
      );
    }
    const now = Date.now(); // server time (rule 1)

    // 1. Remove the previous fake people and all their shifts.
    const fake = (await ctx.db.query("employees").collect()).filter((e) =>
      e.email.endsWith(FAKE_EMAIL),
    );
    for (const e of fake) {
      const shifts = await ctx.db
        .query("shifts")
        .withIndex("by_employee_clockIn", (q) => q.eq("employeeId", e._id))
        .collect();
      for (const s of shifts) await ctx.db.delete(s._id);
      const plans = await ctx.db
        .query("plannedShifts")
        .withIndex("by_employee_start", (q) => q.eq("employeeId", e._id))
        .collect();
      for (const pl of plans) await ctx.db.delete(pl._id);
      const checks = await ctx.db
        .query("dayChecks")
        .withIndex("by_employee_date", (q) => q.eq("employeeId", e._id))
        .collect();
      for (const c of checks) await ctx.db.delete(c._id);
      await ctx.db.delete(e._id);
    }
    // The whole test schedule is rebuilt below.
    for (const pl of await ctx.db.query("plannedShifts").collect())
      await ctx.db.delete(pl._id);

    // 2. Places and jobs.
    const places: Record<Place, Id<"locations">> = {
      Gasthaus: await placeNamed(ctx, "Gasthaus"),
      Hotel: await placeNamed(ctx, "Hotel"),
      Office: await placeNamed(ctx, "Office"),
    };
    const existingJobs = (await ctx.db.query("jobs").collect()).filter(
      (j) => j.active,
    );
    const jobIds = new Map<Job, Id<"jobs">>();
    for (const [order, j] of JOBS.entries()) {
      const found = existingJobs.find(
        (e) => e.name.toLowerCase() === j.name.toLowerCase(),
      );
      jobIds.set(
        j.name,
        found?._id ??
          (await ctx.db.insert("jobs", {
            name: j.name,
            locationId: places[j.place],
            order,
            active: true,
          })),
      );
    }
    const job = (name: Job) => jobIds.get(name)!;

    // The real people on the test database (e.g. Nilesh) become admins, so the demo tabs show.
    // Nilesh is on the Gasthaus list as Dish Washing.
    for (const e of await ctx.db.query("employees").collect()) {
      if (e.email.endsWith(FAKE_EMAIL)) continue;
      await ctx.db.patch(e._id, {
        ...(e.role === "manager" ? { role: "admin" as const } : {}),
        ...(e.email === "nileshsuvarna4@gmail.com"
          ? {
              // Nilesh works in the Gasthaus and the Hotel.
              homeLocationId: places.Gasthaus,
              locationIds: [places.Gasthaus, places.Hotel],
              jobId: job("Dish Washing"),
            }
          : {}),
      });
    }

    // 3. People.
    const ids = new Map<string, Id<"employees">>();
    for (const p of PEOPLE) {
      ids.set(
        p.name,
        await ctx.db.insert("employees", {
          name: p.name,
          email: emailFor(p.name),
          role: p.role,
          active: p.active ?? true,
          homeLocationId: places[p.home],
          locationIds: [p.home, ...(p.also ?? [])].map((pl) => places[pl]),
          status: p.status,
          jobId: p.job ? job(p.job) : undefined,
          note: NOTES[p.name],
        }),
      );
    }
    const id = (name: string) => ids.get(name)!;
    const oliver = id("Oliver"); // Gasthaus admin
    const sabrina = id("Sabrina"); // Hotel manager

    // 4. Shifts: each person works 5 days out of 7 (different days off), with a few minutes
    //    of natural variation. Nothing in the future; a shift running right now stays open.
    const today = berlinDateKey(now);
    let count = 0;
    const insert = async (shift: {
      employeeId: Id<"employees">;
      locationId?: Id<"locations">;
      clockIn: number;
      clockOut?: number;
      source?: "nfc" | "manual";
      editedBy?: Id<"employees">;
      editedAt?: number;
      editReason?: string;
      originalClockIn?: number;
      originalClockOut?: number;
      voided?: boolean;
    }) => {
      count++;
      return await ctx.db.insert("shifts", { source: "nfc", ...shift });
    };

    for (const [i, p] of PEOPLE.entries()) {
      const pattern = PATTERNS[p.pattern];
      for (let back = DAYS_BACK; back >= 0; back--) {
        if ((back + i) % 7 < 2) continue; // two days off a week
        if (p.active === false && back < 12) continue; // left the job 12 days ago
        if (p.name === "Martin" && back <= 1) continue; // see "forgot to clock out" below
        const date = addDays(today, -back);
        const inMs =
          berlinToUtc(date, pattern.start)! +
          (jitter(i, back, 15) - 7) * MINUTE;
        let outMs =
          berlinToUtc(pattern.nextDay ? addDays(date, 1) : date, pattern.end)! +
          (jitter(back, i, 25) - 5) * MINUTE;
        // Over the 10-hour limit (ArbZG §3): Oliver stayed late twice. 2 days ago still needs
        // a check on the dashboard; 3 days ago was confirmed by Katharina.
        if (p.name === "Oliver" && (back === 2 || back === 3))
          outMs = berlinToUtc(date, back === 2 ? "21:10" : "20:40")!;
        if (inMs > now) continue; // hasn't started yet
        // Renn works a split day every third day: breakfast in the Hotel 08:00–13:00, then
        // service in the Gasthaus 18:00–22:00. Two taps in, two taps out, at two stickers.
        if (p.name === "Renn" && back % 3 === 1) {
          for (const part of SPLIT_DAY) {
            const a =
              berlinToUtc(date, part.start)! +
              (jitter(i, back, 9) - 4) * MINUTE;
            const b =
              berlinToUtc(date, part.end)! + (jitter(back, i, 11) - 3) * MINUTE;
            if (a > now) continue;
            await insert({
              employeeId: id(p.name),
              locationId: places[part.place],
              clockIn: a,
              clockOut: b <= now ? b : undefined,
            });
          }
          continue;
        }
        // Mandala (Gasthaus) also works in the Hotel kitchen: she taps the Hotel sticker.
        const at =
          p.name === "Mandala" && back % 4 === 0
            ? places.Hotel
            : places[p.home];
        const shiftId = await insert({
          employeeId: id(p.name),
          locationId: at,
          clockIn: inMs,
          clockOut: outMs <= now ? outMs : undefined, // still working → open
        });

        // Renn stayed late 3 days ago and tapped out too early: the manager corrected it.
        if (p.name === "Renn" && back === 3 && outMs <= now) {
          await ctx.db.patch(shiftId, {
            originalClockIn: inMs,
            originalClockOut: outMs,
            clockOut: outMs + 45 * MINUTE,
            editedBy: oliver,
            editedAt: outMs + 10 * HOUR,
            editReason: "Stayed for a private party, tapped out too early",
          });
        }
        // Leon tapped twice 2 days ago: the duplicate was voided (rule 6).
        if (p.name === "Leon" && back === 2) {
          await insert({
            employeeId: id(p.name),
            locationId: at,
            clockIn: inMs + MINUTE,
            clockOut: inMs + 2 * MINUTE,
            voided: true,
            editedBy: oliver,
            editedAt: inMs + 3 * HOUR,
            editReason: "Duplicate tap",
            originalClockIn: inMs + MINUTE,
            originalClockOut: inMs + 2 * MINUTE,
          });
        }
      }
    }

    // Oliver's long day 3 days ago was checked and confirmed (the one 2 days ago wasn't yet).
    await ctx.db.insert("dayChecks", {
      employeeId: oliver,
      date: addDays(today, -3),
      reason: "Private party",
      confirmedBy: id("Katharina"),
      confirmedAt: now - 2 * 24 * HOUR,
    });

    // Marie's phone was dead 5 days ago: the manager added her shift from the paper sheet.
    const marieDay = addDays(today, -5);
    await insert({
      employeeId: id("Marie Koch"),
      locationId: places.Hotel,
      clockIn: berlinToUtc(marieDay, "06:30")!,
      clockOut: berlinToUtc(marieDay, "14:30")!,
      source: "manual",
      editedBy: sabrina,
      editedAt: berlinToUtc(marieDay, "15:10")!,
      editReason: "Phone battery dead, added from paper sheet",
    });
    // (Skip her tapped shift that day if the pattern made one: remove the overlap.)
    const marieTapped = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) =>
        q
          .eq("employeeId", id("Marie Koch"))
          .gte("clockIn", berlinToUtc(marieDay, "00:00")!)
          .lt("clockIn", berlinToUtc(addDays(marieDay, 1), "00:00")!),
      )
      .collect();
    for (const s of marieTapped) {
      if (s.source === "nfc") {
        await ctx.db.delete(s._id);
        count--;
      }
    }

    // Martin forgot to clock out: open for 14h, so the dashboard flags it (rule 9).
    await insert({
      employeeId: id("Martin"),
      locationId: places.Gasthaus,
      clockIn: now - 14 * HOUR - 20 * MINUTE,
    });

    // 5. The rota: this week and the next three weeks, following each person's usual pattern and days
    //    off (so the past days of this week match what they actually worked). Overlaps, as in
    //    real life: Mandala (Dish Washing, Gasthaus) works in the Hotel kitchen every 4th day;
    //    Hannah (Housekeeping) helps in the Hotel kitchen every 5th day.
    // This week and the next three, so the Schedule's Month view and the worker calendar
    // have something to show ahead.
    const rotaDays = [0, 7, 14, 21].flatMap((d) =>
      weekDateKeys(addDays(today, d)),
    );
    let planned = 0;
    const mod = (a: number, n: number) => ((a % n) + n) % n;
    for (const [i, p] of PEOPLE.entries()) {
      if (p.active === false) continue;
      const pattern = PATTERNS[p.pattern];
      for (const date of rotaDays) {
        const back = daysBetween(date, today); // 0 = today, negative = future
        if (mod(back + i, 7) < 2) continue; // days off
        // Away (vacation, sick…): nothing planned from today on.
        if (p.status !== undefined && p.status !== "training" && back <= 0)
          continue;
        // Renn's split day (see above): two planned shifts at two places, two jobs.
        if (p.name === "Renn" && mod(back, 3) === 1) {
          for (const part of SPLIT_DAY) {
            await ctx.db.insert("plannedShifts", {
              employeeId: id(p.name),
              locationId: places[part.place],
              jobId: job(part.job),
              start: berlinToUtc(date, part.start)!,
              end: berlinToUtc(date, part.end)!,
              updatedBy: oliver,
              updatedAt: now,
            });
            planned++;
          }
          continue;
        }
        const mandalaHelps = p.name === "Mandala" && mod(back, 4) === 0;
        const hannahHelps = p.name === "Hannah Wolf" && mod(back, 5) === 0;
        await ctx.db.insert("plannedShifts", {
          employeeId: id(p.name),
          locationId: mandalaHelps ? places.Hotel : places[p.home],
          jobId:
            mandalaHelps || hannahHelps
              ? job("Hotel kitchen")
              : p.job
                ? job(p.job)
                : undefined,
          start: berlinToUtc(date, pattern.start)!,
          end: berlinToUtc(
            pattern.nextDay ? addDays(date, 1) : date,
            pattern.end,
          )!,
          updatedBy: p.home === "Gasthaus" ? oliver : sabrina,
          updatedAt: now,
        });
        planned++;
      }
    }

    const tokens = await Promise.all([
      ctx.db.get(places.Gasthaus),
      ctx.db.get(places.Hotel),
    ]);
    return {
      removedPeople: fake.length,
      people: PEOPLE.length,
      shifts: count,
      plannedShifts: planned,
      gasthausTapPath: `/tap?t=${tokens[0]!.tagToken}`,
      hotelTapPath: `/tap?t=${tokens[1]!.tagToken}`,
    };
  },
});

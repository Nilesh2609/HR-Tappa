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

// Demo data for the TEST (dev) database: two places (Gasthaus, Hotel), managers and workers
// for each, and three weeks of realistic shifts. Internal, so browsers can't call it.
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

type Place = "Gasthaus" | "Hotel";
type Pattern = "office" | "lunch" | "evening" | "early" | "late" | "night";

/** Start and end (Berlin wall clock) of each kind of shift. Night ends the next day. */
const PATTERNS: Record<
  Pattern,
  { start: string; end: string; nextDay?: boolean }
> = {
  office: { start: "09:00", end: "17:30" },
  lunch: { start: "10:00", end: "15:30" },
  evening: { start: "16:00", end: "23:15" },
  early: { start: "06:30", end: "14:45" },
  late: { start: "14:00", end: "22:15" },
  night: { start: "22:00", end: "06:30", nextDay: true },
};

type Person = {
  name: string;
  role: "manager" | "worker";
  home: Place;
  pattern: Pattern;
  active?: false;
};

const PEOPLE: Person[] = [
  // Gasthaus
  {
    name: "Sabine Krüger",
    role: "manager",
    home: "Gasthaus",
    pattern: "office",
  },
  {
    name: "Lena Fischer",
    role: "worker",
    home: "Gasthaus",
    pattern: "evening",
  },
  { name: "Jonas Wagner", role: "worker", home: "Gasthaus", pattern: "lunch" },
  {
    name: "Mehmet Demir",
    role: "worker",
    home: "Gasthaus",
    pattern: "evening",
  },
  { name: "Sofia Rossi", role: "worker", home: "Gasthaus", pattern: "lunch" },
  { name: "Lukas Braun", role: "worker", home: "Gasthaus", pattern: "evening" },
  {
    name: "Mia Zimmermann",
    role: "worker",
    home: "Gasthaus",
    pattern: "lunch",
  },
  {
    name: "Paul Schröder",
    role: "worker",
    home: "Gasthaus",
    pattern: "evening",
  },
  { name: "Elif Kaya", role: "worker", home: "Gasthaus", pattern: "lunch" },
  {
    name: "Jana Lange",
    role: "worker",
    home: "Gasthaus",
    pattern: "lunch",
    active: false,
  },
  // Hotel
  { name: "Thomas Neumann", role: "manager", home: "Hotel", pattern: "office" },
  { name: "Katrin Vogel", role: "manager", home: "Hotel", pattern: "late" },
  { name: "Marie Koch", role: "worker", home: "Hotel", pattern: "early" },
  { name: "Felix Richter", role: "worker", home: "Hotel", pattern: "late" },
  { name: "Hannah Wolf", role: "worker", home: "Hotel", pattern: "early" },
  { name: "Noah Schäfer", role: "worker", home: "Hotel", pattern: "late" },
  { name: "Lea Klein", role: "worker", home: "Hotel", pattern: "early" },
  { name: "Ivan Petrov", role: "worker", home: "Hotel", pattern: "night" },
  { name: "Clara Jung", role: "worker", home: "Hotel", pattern: "early" },
  { name: "Moritz Weiß", role: "worker", home: "Hotel", pattern: "late" },
  { name: "Aylin Öztürk", role: "worker", home: "Hotel", pattern: "early" },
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
      await ctx.db.delete(e._id);
    }
    // The real people on the test database (e.g. Nilesh) become admins, so the demo tabs show.
    for (const e of await ctx.db.query("employees").collect()) {
      if (e.role === "manager") await ctx.db.patch(e._id, { role: "admin" });
    }

    // 2. Places.
    const places: Record<Place, Id<"locations">> = {
      Gasthaus: await placeNamed(ctx, "Gasthaus"),
      Hotel: await placeNamed(ctx, "Hotel"),
    };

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
        }),
      );
    }
    const id = (name: string) => ids.get(name)!;
    const sabine = id("Sabine Krüger");
    const thomas = id("Thomas Neumann");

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
        if (p.name === "Paul Schröder" && back <= 1) continue; // see "forgot to clock out" below
        const date = addDays(today, -back);
        const inMs =
          berlinToUtc(date, pattern.start)! +
          (jitter(i, back, 15) - 7) * MINUTE;
        const outMs =
          berlinToUtc(pattern.nextDay ? addDays(date, 1) : date, pattern.end)! +
          (jitter(back, i, 25) - 5) * MINUTE;
        if (inMs > now) continue; // hasn't started yet
        // Felix (Hotel) sometimes helps out in the Gasthaus: he taps the Gasthaus sticker.
        const at =
          p.name === "Felix Richter" && back % 4 === 0
            ? places.Gasthaus
            : places[p.home];
        const shiftId = await insert({
          employeeId: id(p.name),
          locationId: at,
          clockIn: inMs,
          clockOut: outMs <= now ? outMs : undefined, // still working → open
        });

        // Lena stayed late 3 days ago and forgot to tap out: the manager corrected it.
        if (p.name === "Lena Fischer" && back === 3 && outMs <= now) {
          await ctx.db.patch(shiftId, {
            originalClockIn: inMs,
            originalClockOut: outMs,
            clockOut: outMs + 45 * MINUTE,
            editedBy: sabine,
            editedAt: outMs + 10 * HOUR,
            editReason: "Stayed for a private party, tapped out too early",
          });
        }
        // Jonas tapped twice 2 days ago: the duplicate was voided (rule 6).
        if (p.name === "Jonas Wagner" && back === 2) {
          await insert({
            employeeId: id(p.name),
            locationId: at,
            clockIn: inMs + MINUTE,
            clockOut: inMs + 2 * MINUTE,
            voided: true,
            editedBy: sabine,
            editedAt: inMs + 3 * HOUR,
            editReason: "Duplicate tap",
            originalClockIn: inMs + MINUTE,
            originalClockOut: inMs + 2 * MINUTE,
          });
        }
      }
    }

    // Marie's phone was dead 5 days ago: the manager added her shift from the paper sheet.
    const marieDay = addDays(today, -5);
    await insert({
      employeeId: id("Marie Koch"),
      locationId: places.Hotel,
      clockIn: berlinToUtc(marieDay, "06:30")!,
      clockOut: berlinToUtc(marieDay, "14:30")!,
      source: "manual",
      editedBy: thomas,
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

    // Paul forgot to clock out: open for 14h, so the dashboard flags it (rule 9).
    await insert({
      employeeId: id("Paul Schröder"),
      locationId: places.Gasthaus,
      clockIn: now - 14 * HOUR - 20 * MINUTE,
    });

    // 5. The rota: this week and next week, following each person's usual pattern and days
    //    off (so the past days of this week match what they actually worked).
    const rotaDays = [
      ...weekDateKeys(today),
      ...weekDateKeys(addDays(today, 7)),
    ];
    let planned = 0;
    const mod = (a: number, n: number) => ((a % n) + n) % n;
    for (const [i, p] of PEOPLE.entries()) {
      if (p.active === false) continue;
      const pattern = PATTERNS[p.pattern];
      for (const date of rotaDays) {
        const back = daysBetween(date, today); // 0 = today, negative = future
        if (mod(back + i, 7) < 2) continue; // days off
        const at =
          p.name === "Felix Richter" && mod(back, 4) === 0
            ? places.Gasthaus
            : places[p.home];
        await ctx.db.insert("plannedShifts", {
          employeeId: id(p.name),
          locationId: at,
          start: berlinToUtc(date, pattern.start)!,
          end: berlinToUtc(
            pattern.nextDay ? addDays(date, 1) : date,
            pattern.end,
          )!,
          updatedBy: p.home === "Gasthaus" ? sabine : thomas,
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

// Shared set-up for the Convex regression tests (docs/testing.md).
// The file name has two dots on purpose: the Convex CLI skips such files, so this (and every
// *.test.ts) is never deployed. Only imported by tests.

import { convexTest } from "convex-test";
import { expect, vi } from "vitest";
import schema from "./schema";
import type { Id } from "./_generated/dataModel";
import { berlinToUtc } from "../lib/time";

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;

export const TOKENS = {
  gasthaus: "gasthausToken000000000001",
  hotel: "hotelToken00000000000001",
} as const;

/** A fresh in-memory backend (one per test, so tests never share data). */
export function newBackend() {
  return convexTest(schema);
}
export type Backend = ReturnType<typeof newBackend>;

type Role = "admin" | "manager" | "worker";

/**
 * The people and places most tests need. Everyone is already linked (clerkId set), the way
 * `employees.linkMe` leaves them after the first sign-in; `as(...)` signs in as them with
 * the identity fields the app reads (subject = Clerk id, email, emailVerified).
 */
export async function seed(t: Backend) {
  const ids = await t.run(async (ctx) => {
    const gasthaus = await ctx.db.insert("locations", {
      name: "Gasthaus",
      tagToken: TOKENS.gasthaus,
      active: true,
    });
    const hotel = await ctx.db.insert("locations", {
      name: "Hotel",
      tagToken: TOKENS.hotel,
      active: true,
      hasRooms: true,
    });
    const person = (key: string, name: string, role: Role) =>
      ctx.db.insert("employees", {
        name,
        email: `${key}@example.com`,
        clerkId: `clerk_${key}`,
        role,
        active: true,
        homeLocationId: gasthaus,
        locationIds: [gasthaus, hotel],
      });
    return {
      gasthaus,
      hotel,
      admin: await person("admin", "Katharina Admin", "admin"),
      manager: await person("manager", "Stefan Manager", "manager"),
      worker: await person("worker", "Leon Worker", "worker"),
      other: await person("other", "Noha Other", "worker"),
    };
  });
  const keyOf: Record<string, string> = {
    [ids.admin]: "admin",
    [ids.manager]: "manager",
    [ids.worker]: "worker",
    [ids.other]: "other",
  };
  const as = (id: Id<"employees">) => {
    const key = keyOf[id];
    return t.withIdentity({
      subject: `clerk_${key}`,
      email: `${key}@example.com`,
      emailVerified: true,
    });
  };
  return { ...ids, as };
}

/** Freeze the clock (Date only; convex-test's own timers keep running). */
export function setNow(ms: number) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ms);
}

/**
 * A fresh in-memory backend with the standard people and places, and the clock frozen at `nowMs`.
 * It is seeded at a fixed earlier time first: convex-test never lets a transaction's clock go
 * back before the last commit, so seeding at the real time (or at `nowMs` itself) would push
 * "now" past `nowMs` and the tests would only pass while the real date is before `nowMs`.
 */
export async function seededAt(nowMs: number) {
  setNow(Date.UTC(2026, 0, 1));
  const t = newBackend();
  const s = await seed(t);
  setNow(nowMs);
  return { t, s };
}

/** Move the frozen clock forward. */
export function advance(ms: number) {
  vi.setSystemTime(Date.now() + ms);
}

/**
 * "This server time, give or take a few ms". convex-test (like Convex) never lets a
 * transaction's clock go back before the last commit, so with a frozen clock a later call can
 * see `now + 1 ms` after several writes in the same millisecond.
 */
export function aboutNow(ms: number) {
  return expect.closeTo(ms, -2); // within 50 ms
}

/** UTC ms of a Berlin date + "HH:mm" (for setting up times in tests). */
export function berlin(date: string, time: string): number {
  const ms = berlinToUtc(date, time);
  if (ms === null) throw new Error(`No such Berlin time: ${date} ${time}`);
  return ms;
}

/** Insert a worked shift directly (bypasses the app's checks; for setting up a situation). */
export async function insertShift(
  t: Backend,
  employeeId: Id<"employees">,
  locationId: Id<"locations"> | undefined,
  clockIn: number,
  clockOut?: number,
  extra: {
    voided?: boolean;
    source?: "nfc" | "manual";
    breaks?: { start: number; end?: number }[];
    declaredBreakMin?: number;
  } = {},
) {
  return await t.run((ctx) =>
    ctx.db.insert("shifts", {
      employeeId,
      locationId,
      clockIn,
      clockOut,
      source: extra.source ?? "nfc",
      ...(extra.voided ? { voided: true } : {}),
      ...(extra.breaks ? { breaks: extra.breaks } : {}),
      ...(extra.declaredBreakMin !== undefined
        ? { declaredBreakMin: extra.declaredBreakMin }
        : {}),
    }),
  );
}

/** Insert a planned shift directly. */
export async function insertPlan(
  t: Backend,
  employeeId: Id<"employees">,
  locationId: Id<"locations">,
  start: number,
  end: number,
  by: Id<"employees">,
  absence?: string,
) {
  return await t.run((ctx) =>
    ctx.db.insert("plannedShifts", {
      employeeId,
      locationId,
      start,
      end,
      updatedBy: by,
      updatedAt: start,
      ...(absence
        ? { absence: { reason: absence, markedBy: by, markedAt: start } }
        : {}),
    }),
  );
}

/** Every shift row, straight from the database (including voided ones). */
export async function allShifts(t: Backend) {
  return await t.run((ctx) => ctx.db.query("shifts").collect());
}

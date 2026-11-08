import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  aboutNow,
  advance,
  allShifts,
  berlin,
  HOUR,
  insertShift,
  MINUTE,
  newBackend,
  seed,
  setNow,
  type Backend,
} from "./test.helpers";

// Hours page: edit / add / remove (rules 6, 7, 10), the hours list (rule 3) and the
// 10-hour check (rule 11).

const D = "2026-11-10";
const NOW = berlin("2026-11-11", "12:00");

let t: Backend;
let s: Awaited<ReturnType<typeof seed>>;
const admin = () => s.as(s.admin);
const wall = (time: string, date = D, first?: boolean) =>
  first === undefined ? { date, time } : { date, time, first };
const get = (id: Id<"shifts">) => t.run((ctx) => ctx.db.get(id));

beforeEach(async () => {
  t = newBackend();
  s = await seed(t);
  setNow(NOW);
});
afterEach(() => vi.useRealTimers());

/** A tapped shift 08:00:17–16:00:42 (taps have seconds). */
async function tapped(from = "08:00", to = "16:00", date = D) {
  const clockIn = berlin(date, from) + 17_000;
  const clockOut = berlin(date, to) + 42_000;
  const id = await insertShift(t, s.worker, s.gasthaus, clockIn, clockOut);
  return { id, clockIn, clockOut };
}

describe("rule 7: every edit keeps an audit trail", () => {
  it("first edit copies the originals; a second edit keeps them; who/when/why are set", async () => {
    const sh = await tapped();
    await admin().mutation(api.shifts.edit, {
      shiftId: sh.id,
      clockIn: wall("08:00"),
      clockOut: wall("15:00"),
      reason: "Left early",
      seen: { clockIn: sh.clockIn, clockOut: sh.clockOut },
    });
    let row = await get(sh.id);
    expect(row).toMatchObject({
      originalClockIn: sh.clockIn,
      originalClockOut: sh.clockOut,
      editedBy: s.admin,
      editedAt: NOW, // server time (rule 1)
      editReason: "Left early",
      clockOut: berlin(D, "15:00"),
    });
    // Untouched field keeps its seconds.
    expect(row?.clockIn).toBe(sh.clockIn);

    advance(HOUR);
    await admin().mutation(api.shifts.edit, {
      shiftId: sh.id,
      clockIn: wall("07:30"),
      clockOut: wall("15:00"),
      reason: "Came in early",
      seen: { clockIn: row!.clockIn, clockOut: row!.clockOut },
    });
    row = await get(sh.id);
    expect(row).toMatchObject({
      originalClockIn: sh.clockIn,
      originalClockOut: sh.clockOut,
      editedAt: NOW + HOUR,
      editReason: "Came in early",
      clockIn: berlin(D, "07:30"),
    });
    expect(row?.history?.map((h) => [h.action, h.reason])).toEqual([
      ["edit", "Left early"],
      ["edit", "Came in early"],
    ]);
  });

  it("an originally open shift keeps originalClockOut empty", async () => {
    setNow(berlin(D, "14:00"));
    const id = await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"));
    await admin().mutation(api.shifts.edit, {
      shiftId: id,
      clockIn: wall("08:00"),
      clockOut: wall("13:00"),
      reason: "Forgot to clock out",
      seen: { clockIn: berlin(D, "08:00") },
    });
    const row = await get(id);
    expect(row?.originalClockIn).toBe(berlin(D, "08:00"));
    expect(row?.originalClockOut).toBeUndefined();
    expect(row?.clockOut).toBe(berlin(D, "13:00"));
  });

  it("history: added by hand → edited → removed, all kept with names", async () => {
    const id = await admin().mutation(api.shifts.addManual, {
      employeeId: s.worker,
      locationId: s.gasthaus,
      clockIn: wall("08:00"),
      clockOut: wall("12:00"),
      reason: "Phone battery dead",
    });
    await admin().mutation(api.shifts.edit, {
      shiftId: id,
      clockIn: wall("08:00"),
      clockOut: wall("12:30"),
      reason: "Stayed longer",
      seen: { clockIn: berlin(D, "08:00"), clockOut: berlin(D, "12:00") },
    });
    await admin().mutation(api.shifts.voidShift, { shiftId: id, reason: "Duplicate" });
    const { rows } = await admin().query(api.shifts.list, { from: D, to: D });
    expect(rows[0].history).toEqual([
      expect.objectContaining({ action: "add", byName: "Katharina Admin", reason: "Phone battery dead", clockOut: berlin(D, "12:00") }),
      expect.objectContaining({ action: "edit", reason: "Stayed longer", clockOut: berlin(D, "12:30") }),
      expect.objectContaining({ action: "remove", reason: "Duplicate" }),
    ]);
    expect((await get(id))?.source).toBe("manual");
  });

  it("a stale dialog is refused instead of overwriting a newer tap", async () => {
    setNow(berlin(D, "14:00"));
    const id = await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"));
    // The worker taps out while the admin's dialog is open.
    await t.run((ctx) => ctx.db.patch(id, { clockOut: berlin(D, "13:59") }));
    await expect(
      admin().mutation(api.shifts.edit, {
        shiftId: id,
        clockIn: wall("07:00"),
        reason: "Came early",
        seen: { clockIn: berlin(D, "08:00") },
      }),
    ).rejects.toThrow(/changed while you were editing/);
    expect((await get(id))?.clockOut).toBe(berlin(D, "13:59"));
  });
});

describe("rule 6: remove never deletes", () => {
  it("voidShift keeps the row, marks it, copies originals; it's hidden from the worker and totals", async () => {
    const sh = await tapped();
    await admin().mutation(api.shifts.voidShift, { shiftId: sh.id, reason: "Duplicate" });
    const rows = await allShifts(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      voided: true,
      clockIn: sh.clockIn,
      clockOut: sh.clockOut,
      originalClockIn: sh.clockIn,
      editReason: "Duplicate",
      editedBy: s.admin,
    });
    expect(await s.as(s.worker).query(api.shifts.mine, {})).toEqual([]);
    const { rows: listed } = await admin().query(api.shifts.list, { from: D, to: D });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ voided: true, dayFinishedMs: 0 });
  });

  it("a removed shift can't be edited or removed again", async () => {
    const sh = await tapped();
    await admin().mutation(api.shifts.voidShift, { shiftId: sh.id, reason: "Duplicate" });
    await expect(
      admin().mutation(api.shifts.edit, {
        shiftId: sh.id,
        clockIn: wall("08:00"),
        clockOut: wall("15:00"),
        reason: "Oops",
        seen: { clockIn: sh.clockIn, clockOut: sh.clockOut },
      }),
    ).rejects.toThrow(/removed/);
    await expect(
      admin().mutation(api.shifts.voidShift, { shiftId: sh.id, reason: "Again" }),
    ).rejects.toThrow(/removed/);
  });

  it("a removed shift no longer blocks an overlapping one", async () => {
    const sh = await tapped();
    await admin().mutation(api.shifts.voidShift, { shiftId: sh.id, reason: "Wrong person" });
    await admin().mutation(api.shifts.addManual, {
      employeeId: s.worker,
      clockIn: wall("09:00"),
      clockOut: wall("17:00"),
      reason: "Real times",
    });
    expect(await allShifts(t)).toHaveLength(2);
  });
});

describe("rule 10: checks on edits and manual shifts", () => {
  const add = (clockIn: string, clockOut: string | undefined, reason = "Phone dead", date = D, outDate = D) =>
    admin().mutation(api.shifts.addManual, {
      employeeId: s.worker,
      locationId: s.gasthaus,
      clockIn: wall(clockIn, date),
      ...(clockOut ? { clockOut: wall(clockOut, outDate) } : {}),
      reason,
    });

  it("a reason of at least 3 characters (spaces don't count)", async () => {
    await expect(add("08:00", "12:00", "  ok ")).rejects.toThrow(/at least 3/);
    await expect(add("08:00", "12:00", "")).rejects.toThrow(/at least 3/);
    await expect(add("08:00", "12:00", "x".repeat(201))).rejects.toThrow(/under 200/);
    expect(await allShifts(t)).toHaveLength(0);
  });

  it("clock-out after clock-in, at most 16h", async () => {
    await expect(add("12:00", "12:00")).rejects.toThrow(/after clock-in/);
    await expect(add("12:00", "11:00")).rejects.toThrow(/after clock-in/);
    await expect(add("06:00", "22:01")).rejects.toThrow(/at most 16 hours/);
    await add("06:00", "22:00"); // exactly 16h is allowed
  });

  it("nothing in the future", async () => {
    await expect(add("13:00", undefined, "Phone dead", "2026-11-11")).rejects.toThrow(/future/);
    await expect(add("08:00", "13:00", "Phone dead", "2026-11-11", "2026-11-11")).rejects.toThrow(/future/);
  });

  it("an open shift only if it started at most 12h ago", async () => {
    await expect(add("08:00", undefined)).rejects.toThrow(/more than 12 hours ago/);
    await add("01:00", undefined, "Still here", "2026-11-11");
  });

  it("no overlap with another shift of the same person (any place)", async () => {
    await tapped("08:00", "16:00");
    await expect(add("15:00", "18:00")).rejects.toThrow(/overlaps/);
    await expect(add("07:00", "09:00")).rejects.toThrow(/overlaps/);
    await expect(add("09:00", "10:00")).rejects.toThrow(/overlaps/);
    // Another person at the same time is fine.
    await admin().mutation(api.shifts.addManual, {
      employeeId: s.other,
      clockIn: wall("09:00"),
      clockOut: wall("10:00"),
      reason: "Phone dead",
    });
  });

  it("a manual shift may start in the same minute a tap ended (seconds ignored)", async () => {
    // Tap-out at 13:00:42; admin types 13:00 for the next shift.
    await tapped("08:00", "13:00");
    await add("13:00", "17:00");
    expect(await allShifts(t)).toHaveLength(2);
  });

  it("at most one open shift each", async () => {
    setNow(berlin(D, "20:00"));
    await insertShift(t, s.worker, s.hotel, berlin(D, "06:00"));
    await expect(add("19:00", undefined)).rejects.toThrow(/clocked in on another shift|overlaps/);
  });

  it("edits pass the same checks", async () => {
    const a = await tapped("08:00", "12:00");
    await tapped("13:00", "17:00");
    await expect(
      admin().mutation(api.shifts.edit, {
        shiftId: a.id,
        clockIn: wall("08:00"),
        clockOut: wall("14:00"),
        reason: "Stayed",
        seen: { clockIn: a.clockIn, clockOut: a.clockOut },
      }),
    ).rejects.toThrow(/overlaps/);
    await expect(
      admin().mutation(api.shifts.edit, {
        shiftId: a.id,
        clockIn: wall("08:00"),
        clockOut: wall("12:00"),
        reason: "ok",
        seen: { clockIn: a.clockIn, clockOut: a.clockOut },
      }),
    ).rejects.toThrow(/at least 3/);
  });

  it("switching place in an edit isn't possible, and editing only the clock-out keeps the clock-in's seconds", async () => {
    const sh = await tapped("08:00", "16:00");
    await admin().mutation(api.shifts.edit, {
      shiftId: sh.id,
      clockIn: wall("08:00"),
      clockOut: wall("16:30"),
      reason: "Stayed longer",
      seen: { clockIn: sh.clockIn, clockOut: sh.clockOut },
    });
    const row = await get(sh.id);
    expect(row?.clockIn).toBe(sh.clockIn); // 08:00:17, not 08:00:00
    expect(row?.locationId).toBe(s.gasthaus);
  });
});

describe("clock changes in typed times (rule 2)", () => {
  it("October: 02:30 happens twice, so the admin must pick", async () => {
    const night = "2026-10-25";
    const add = (first?: boolean) =>
      admin().mutation(api.shifts.addManual, {
        employeeId: s.worker,
        clockIn: wall("22:00", "2026-10-24"),
        clockOut: wall("02:30", night, first),
        reason: "Night audit",
      });
    await expect(add()).rejects.toThrow(/happens twice/);
    const id = await add(true);
    const row = await get(id);
    expect(row?.clockOut).toBe(Date.parse("2026-10-25T00:30:00Z"));
    expect(row!.clockOut! - row!.clockIn).toBe(4.5 * HOUR);
  });

  it("October: the second 02:30 (winter time) is an hour later", async () => {
    const id = await admin().mutation(api.shifts.addManual, {
      employeeId: s.worker,
      clockIn: wall("22:00", "2026-10-24"),
      clockOut: wall("02:30", "2026-10-25", false),
      reason: "Night audit",
    });
    const row = await get(id);
    expect(row!.clockOut! - row!.clockIn).toBe(5.5 * HOUR);
  });

  it("March: 02:30 doesn't exist", async () => {
    await expect(
      admin().mutation(api.shifts.addManual, {
        employeeId: s.worker,
        clockIn: wall("02:30", "2026-03-29"),
        clockOut: wall("06:00", "2026-03-29"),
        reason: "Night audit",
      }),
    ).rejects.toThrow(/doesn't exist/);
  });
});

describe("hours list (rule 3)", () => {
  it("a night shift belongs to the day it started", async () => {
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "22:00"), berlin("2026-11-11", "06:00"));
    expect((await admin().query(api.shifts.list, { from: D, to: D })).rows).toHaveLength(1);
    expect(
      (await admin().query(api.shifts.list, { from: "2026-11-11", to: "2026-11-11" })).rows,
    ).toHaveLength(0);
  });

  it("filters by person and place; day totals still count every place", async () => {
    await insertShift(t, s.worker, s.hotel, berlin(D, "06:00"), berlin(D, "11:00"));
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "17:00"), berlin(D, "23:00"));
    await insertShift(t, s.other, s.gasthaus, berlin(D, "17:00"), berlin(D, "18:00"));
    const { rows } = await admin().query(api.shifts.list, {
      from: D,
      to: D,
      employeeId: s.worker,
      locationId: s.gasthaus,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ locationName: "Gasthaus", dayFinishedMs: 11 * HOUR });
  });

  it("doesn't depend on the current time (a query isn't re-run as time passes)", async () => {
    setNow(berlin(D, "20:00"));
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "06:00"), berlin(D, "12:00"));
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "13:00"));
    const a = await admin().query(api.shifts.list, { from: D, to: D });
    advance(3 * HOUR);
    const b = await admin().query(api.shifts.list, { from: D, to: D });
    expect(b).toEqual(a);
    expect(a.rows[1]).toMatchObject({ dayFinishedMs: 6 * HOUR, dayOpenSince: berlin(D, "13:00") });
  });

  it("refuses bad ranges", async () => {
    await expect(admin().query(api.shifts.list, { from: "2026-11-10", to: "2026-11-01" })).rejects.toThrow(/before the end/);
    await expect(admin().query(api.shifts.list, { from: "2026-01-01", to: "2026-06-01" })).rejects.toThrow(/3 months/);
    await expect(admin().query(api.shifts.list, { from: "", to: "2026-06-01" })).rejects.toThrow(/valid dates/);
  });

  it("more rows than one answer can hold → tooMany instead of an error", async () => {
    await t.run(async (ctx) => {
      const start = berlin("2026-10-01", "08:00");
      for (let i = 0; i < 8001; i++)
        await ctx.db.insert("shifts", {
          employeeId: s.worker,
          clockIn: start + i * MINUTE * 5,
          clockOut: start + i * MINUTE * 5 + MINUTE,
          source: "nfc",
        });
    });
    const r = await admin().query(api.shifts.list, { from: "2026-10-01", to: "2026-11-10" });
    expect(r).toEqual({ tooMany: true, rows: [] });
  });

  it("people who were deactivated can still get hours added (their hours stay)", async () => {
    await t.run((ctx) => ctx.db.patch(s.other, { active: false }));
    await admin().mutation(api.shifts.addManual, {
      employeeId: s.other,
      clockIn: wall("08:00"),
      clockOut: wall("12:00"),
      reason: "Last day",
    });
    expect(await allShifts(t)).toHaveLength(1);
  });
});

describe("rule 11: days over 10 hours are flagged, never cut", () => {
  async function longDay() {
    // Split day, two places: 06:00–11:00 Hotel + 13:00–19:00 Gasthaus = 11h.
    const a = await insertShift(t, s.worker, s.hotel, berlin(D, "06:00"), berlin(D, "11:00"));
    const b = await insertShift(t, s.worker, s.gasthaus, berlin(D, "13:00"), berlin(D, "19:00"));
    return { a, b };
  }
  const longDays = () => admin().query(api.shifts.longDays, { now: NOW });
  const confirm = (seenTotalMs: number, reason = "Private party") =>
    admin().mutation(api.shifts.confirmLongDay, { employeeId: s.worker, date: D, reason, seenTotalMs });

  it("listed as needs check; the shifts keep their real times", async () => {
    const { a, b } = await longDay();
    const days = await longDays();
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ date: D, totalMs: 11 * HOUR, name: "Leon Worker" });
    expect((await get(a))?.clockOut).toBe(berlin(D, "11:00"));
    expect((await get(b))?.clockOut).toBe(berlin(D, "19:00"));
  });

  it("exactly 10h is not over the limit", async () => {
    await insertShift(t, s.worker, s.hotel, berlin(D, "06:00"), berlin(D, "16:00"));
    expect(await longDays()).toEqual([]);
    await expect(confirm(10 * HOUR)).rejects.toThrow(/isn't over 10 hours/);
  });

  it("confirming with a reason stores who/when/why/total and clears it", async () => {
    await longDay();
    await expect(confirm(11 * HOUR, "ok")).rejects.toThrow(/at least 3/);
    await confirm(11 * HOUR);
    expect(await longDays()).toEqual([]);
    const check = await t.run((ctx) => ctx.db.query("dayChecks").first());
    expect(check).toMatchObject({
      employeeId: s.worker,
      date: D,
      reason: "Private party",
      confirmedBy: s.admin,
      confirmedAt: aboutNow(NOW),
      confirmedTotalMs: 11 * HOUR,
    });
    const { rows } = await admin().query(api.shifts.list, { from: D, to: D });
    expect(rows[0].dayCheck).toEqual({ reason: "Private party", byName: "Katharina Admin" });
  });

  it("refused when the total changed since the dialog showed it", async () => {
    await longDay();
    await expect(confirm(10.5 * HOUR)).rejects.toThrow(/changed while you were looking/);
  });

  it("refused while a shift of that day is still running", async () => {
    setNow(berlin(D, "21:00"));
    await longDay();
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "20:00"));
    await expect(confirm(11 * HOUR)).rejects.toThrow(/still clocked in/);
    // …and the dashboard leaves the running day out until they clock out.
    expect(await admin().query(api.shifts.longDays, { now: berlin(D, "21:00") })).toEqual([]);
  });

  it("a confirmed day that later gets longer needs checking again", async () => {
    await longDay();
    await confirm(11 * HOUR);
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "20:00"), berlin(D, "21:00"));
    const days = await longDays();
    expect(days).toHaveLength(1);
    expect(days[0].totalMs).toBe(12 * HOUR);
    const { rows } = await admin().query(api.shifts.list, { from: D, to: D });
    expect(rows.every((r) => r.dayCheck === undefined)).toBe(true);
    // A shorter day stays confirmed.
    await confirm(12 * HOUR);
    const extra = (await allShifts(t)).find((x) => x.clockIn === berlin(D, "20:00"))!;
    await admin().mutation(api.shifts.voidShift, { shiftId: extra._id, reason: "Duplicate" });
    expect(await longDays()).toEqual([]);
  });

  it("an old confirmation without a stored total counts as needs check", async () => {
    await longDay();
    await t.run((ctx) =>
      ctx.db.insert("dayChecks", {
        employeeId: s.worker,
        date: D,
        reason: "Event",
        confirmedBy: s.admin,
        confirmedAt: NOW - HOUR,
      }),
    );
    expect(await longDays()).toHaveLength(1);
  });

  it("removed shifts don't count towards the day", async () => {
    const { b } = await longDay();
    await admin().mutation(api.shifts.voidShift, { shiftId: b, reason: "Duplicate" });
    expect(await longDays()).toEqual([]);
  });
});

describe("known bugs (it.fails = the bug is still there; remove .fails once fixed)", () => {
  // BUG (found 2026-11-08, Low): shifts.longDays loads a UTC window that starts at noon UTC
  // on the day 31 days back (utcWindowForDates(today-30, today) reaches one day further), but
  // never filters the rows back to the 31 dates. That oldest day is then judged on only its
  // shifts after 14:00 Berlin (summer): with 06:00–08:00 + 14:30–01:30 it shows "11h" although the day
  // is 13h, and "Review day" can never confirm it (confirmLongDay sees 13h → "changed while
  // you were looking"). Fix: skip dates before addDays(today, -30), like shifts.list does.
  it.fails("longDays shows each day with its full total (oldest day of the window)", async () => {
    const old = "2026-10-11"; // today (2026-11-11) minus 31 days
    await insertShift(t, s.worker, s.gasthaus, berlin(old, "06:00"), berlin(old, "08:00"));
    await insertShift(t, s.worker, s.gasthaus, berlin(old, "14:30"), berlin("2026-10-12", "01:30"));
    const days = await admin().query(api.shifts.longDays, { now: NOW });
    expect(days.length).toBeGreaterThan(0); // listed (the bug), so check the total…
    for (const d of days) {
      const detail = await admin().query(api.shifts.dayDetail, { employeeId: d.employeeId, date: d.date });
      expect(d.totalMs).toBe(detail?.totalMs);
    }
  });
});

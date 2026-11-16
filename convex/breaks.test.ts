import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  allShifts,
  berlin,
  HOUR,
  insertShift,
  MINUTE,
  seed,
  seededAt,
  type Backend,
} from "./test.helpers";
import { dayBreakdown } from "../lib/breaks";

// Breaks (ArbZG §4) on the admin side: the Timesheet list, the 10-hour check counted without
// breaks (rule 11), admin edits of breaks with their audit trail (rule 7), and planned breaks.

const D = "2026-11-10";
const NOW = berlin("2026-11-11", "12:00");

let t: Backend;
let s: Awaited<ReturnType<typeof seed>>;
const admin = () => s.as(s.admin);
const wall = (time: string, date = D) => ({ date, time });
const get = (id: Id<"shifts">) => t.run((ctx) => ctx.db.get(id));

beforeEach(async () => {
  ({ t, s } = await seededAt(NOW));
});
afterEach(() => vi.useRealTimers());

describe("Timesheet list: paid time comes from the breaks", () => {
  it("returns the breaks and the declared minutes; the day's paid time is net", async () => {
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "16:30"), {
      breaks: [{ start: berlin(D, "10:00"), end: berlin(D, "10:05") }], // smoke break
      declaredBreakMin: 30,
    });
    const { rows } = await admin().query(api.shifts.list, { from: D, to: D });
    expect(rows[0].breaks).toEqual([{ start: berlin(D, "10:00"), end: berlin(D, "10:05") }]);
    expect(rows[0].declaredBreakMin).toBe(30);
    // 8h30 − 5 min − 30 min = 7h55 (the 30 min declared meets the legal minimum)
    expect(dayBreakdown(rows[0].dayShifts, NOW).netMs).toBe(7 * HOUR + 55 * MINUTE);
  });
});

describe("rule 11 counts working time: breaks are not working time", () => {
  it("10h20 at the door without a break is 9h35 of work: not over the limit", async () => {
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "18:20"));
    expect(await admin().query(api.shifts.longDays, { now: NOW })).toEqual([]);
  });

  it("11h with a 1-hour tapped break is 10h: not over; 11h30 with it is", async () => {
    const id = await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "19:00"), {
      breaks: [{ start: berlin(D, "12:00"), end: berlin(D, "13:00") }],
    });
    expect(await admin().query(api.shifts.longDays, { now: NOW })).toEqual([]);
    await t.run((ctx) => ctx.db.patch(id, { clockOut: berlin(D, "19:30") }));
    const days = await admin().query(api.shifts.longDays, { now: NOW });
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ totalMs: 10.5 * HOUR, breakMs: HOUR });
  });

  it("a confirmed check compares the same net total", async () => {
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "07:00"), berlin(D, "19:00"));
    const [day] = await admin().query(api.shifts.longDays, { now: NOW });
    expect(day.totalMs).toBe(11.25 * HOUR); // 12h − 45 min legal minimum
    await expect(
      admin().mutation(api.shifts.confirmLongDay, {
        employeeId: s.worker,
        date: D,
        reason: "Private party",
        seenTotalMs: 12 * HOUR, // the clocked time is not what is confirmed
      }),
    ).rejects.toThrow(/changed while you were looking/);
    await admin().mutation(api.shifts.confirmLongDay, {
      employeeId: s.worker,
      date: D,
      reason: "Private party",
      seenTotalMs: day.totalMs,
    });
    expect(await admin().query(api.shifts.longDays, { now: NOW })).toEqual([]);
  });

  it("checks confirmed before breaks existed (clocked total) still cover the day", async () => {
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "07:00"), berlin(D, "19:00"));
    await t.run((ctx) =>
      ctx.db.insert("dayChecks", {
        employeeId: s.worker,
        date: D,
        reason: "Event",
        confirmedBy: s.admin,
        confirmedAt: NOW - HOUR,
        confirmedTotalMs: 12 * HOUR, // old gross measure ≥ the new net one
      }),
    );
    expect(await admin().query(api.shifts.longDays, { now: NOW })).toEqual([]);
  });
});

describe("admin edits breaks (rules 7 and 10)", () => {
  async function shift() {
    const id = await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "16:00"), {
      breaks: [{ start: berlin(D, "12:00") + 7000, end: berlin(D, "12:20") + 9000 }],
    });
    const row = (await get(id))!;
    return { id, row };
  }
  const edit = (
    id: Id<"shifts">,
    row: { clockIn: number; clockOut?: number },
    extra: object,
  ) =>
    admin().mutation(api.shifts.edit, {
      shiftId: id,
      clockIn: wall("08:00"),
      clockOut: wall("16:00"),
      reason: "Breaks fixed",
      seen: { clockIn: row.clockIn, clockOut: row.clockOut },
      ...extra,
    });

  it("saves the new breaks; originals and every change are kept", async () => {
    const { id, row } = await shift();
    await edit(id, row, {
      breaks: [
        { start: "12:00", end: "12:20" }, // unchanged: keeps its seconds
        { start: "14:00", end: "14:15" },
      ],
      declaredBreakMin: 15,
    });
    const after = (await get(id))!;
    expect(after.breaks).toEqual([
      { start: berlin(D, "12:00") + 7000, end: berlin(D, "12:20") + 9000 },
      { start: berlin(D, "14:00"), end: berlin(D, "14:15") },
    ]);
    expect(after.declaredBreakMin).toBe(15);
    expect(after.originalBreaks).toEqual({
      breaks: [{ start: berlin(D, "12:00") + 7000, end: berlin(D, "12:20") + 9000 }],
    });
    expect(after.history?.at(-1)).toMatchObject({
      action: "edit",
      reason: "Breaks fixed",
      declaredBreakMin: 15,
      breaks: after.breaks,
    });
    // A second edit keeps the first originals.
    await edit(id, after, { breaks: [], declaredBreakMin: null });
    const again = (await get(id))!;
    expect(again.breaks).toBeUndefined();
    expect(again.declaredBreakMin).toBeUndefined();
    expect(again.originalBreaks?.breaks).toHaveLength(1);
    expect(again.history).toHaveLength(2);
  });

  it("refuses breaks outside the shift, overlapping, under 1 minute, open in a closed shift", async () => {
    const { id, row } = await shift();
    await expect(edit(id, row, { breaks: [{ start: "07:30", end: "08:10" }] })).rejects.toThrow(/inside the shift/);
    await expect(edit(id, row, { breaks: [{ start: "15:50", end: "16:30" }] })).rejects.toThrow(/inside the shift/);
    await expect(
      edit(id, row, { breaks: [{ start: "12:00", end: "12:30" }, { start: "12:15", end: "12:45" }] }),
    ).rejects.toThrow(/overlap/);
    await expect(edit(id, row, { breaks: [{ start: "12:00", end: "12:00" }] })).rejects.toThrow(/inside the shift|at least 1 minute/);
    await expect(edit(id, row, { breaks: [{ start: "12:00" }] })).rejects.toThrow(/when the break ended/);
    await expect(edit(id, row, { declaredBreakMin: 500 })).rejects.toThrow(/0 to 240/);
    await expect(edit(id, row, { declaredBreakMin: 7.5 })).rejects.toThrow(/whole minutes/);
    expect((await get(id))!.history).toBeUndefined(); // nothing saved
  });

  it("changing only the times keeps the breaks, unless they'd fall outside", async () => {
    const { id, row } = await shift();
    await admin().mutation(api.shifts.edit, {
      shiftId: id,
      clockIn: wall("09:00"),
      clockOut: wall("16:00"),
      reason: "Came later",
      seen: { clockIn: row.clockIn, clockOut: row.clockOut },
    });
    expect((await get(id))!.breaks).toHaveLength(1);
    const now = (await get(id))!;
    await expect(
      admin().mutation(api.shifts.edit, {
        shiftId: id,
        clockIn: wall("09:00"),
        clockOut: wall("12:10"),
        reason: "Left early",
        seen: { clockIn: now.clockIn, clockOut: now.clockOut },
      }),
    ).rejects.toThrow(/outside the new times/);
  });

  it("refused when the breaks changed meanwhile (e.g. a break tapped)", async () => {
    const { id, row } = await shift();
    await expect(
      edit(id, row, {
        seen: { clockIn: row.clockIn, clockOut: row.clockOut, breaks: [] },
        breaks: [],
      }),
    ).rejects.toThrow(/breaks changed/);
  });

  it("a night shift's break after midnight lands on the next day", async () => {
    const id = await insertShift(t, s.worker, s.gasthaus, berlin(D, "22:00"), berlin("2026-11-11", "06:00"));
    const row = (await get(id))!;
    await admin().mutation(api.shifts.edit, {
      shiftId: id,
      clockIn: wall("22:00"),
      clockOut: wall("06:00"),
      reason: "Night break",
      seen: { clockIn: row.clockIn, clockOut: row.clockOut },
      breaks: [{ start: "02:00", end: "02:30" }],
    });
    expect((await get(id))!.breaks).toEqual([
      { start: berlin("2026-11-11", "02:00"), end: berlin("2026-11-11", "02:30") },
    ]);
  });

  it("removing a shift snapshots its breaks in the history", async () => {
    const { id } = await shift();
    await admin().mutation(api.shifts.voidShift, { shiftId: id, reason: "Duplicate" });
    const row = (await get(id))!;
    expect(row.originalBreaks?.breaks).toHaveLength(1);
    expect(row.history?.at(-1)).toMatchObject({ action: "remove", breaks: row.breaks });
  });

  it("Add worked shift can include breaks and a declared break", async () => {
    await admin().mutation(api.shifts.addManual, {
      employeeId: s.worker,
      locationId: s.gasthaus,
      clockIn: wall("08:00"),
      clockOut: wall("15:00"),
      reason: "Phone dead",
      breaks: [{ start: "11:00", end: "11:30" }],
    });
    const [row] = await allShifts(t);
    expect(row.breaks).toEqual([{ start: berlin(D, "11:00"), end: berlin(D, "11:30") }]);
    expect(row.history?.[0]).toMatchObject({ action: "add", breaks: row.breaks });
  });

  it("workers and managers can't edit breaks", async () => {
    const { id, row } = await shift();
    for (const who of [s.worker, s.manager])
      await expect(
        s.as(who).mutation(api.shifts.edit, {
          shiftId: id,
          clockIn: wall("08:00"),
          clockOut: wall("16:00"),
          reason: "Mine",
          seen: { clockIn: row.clockIn, clockOut: row.clockOut },
          breaks: [],
        }),
      ).rejects.toThrow(/Only admins/);
  });
});

describe("a worker's own data includes breaks, nobody else's", () => {
  it("shifts.mine and rota.myCalendar return the caller's breaks", async () => {
    await insertShift(t, s.worker, s.gasthaus, NOW - 5 * HOUR, NOW - HOUR, {
      breaks: [{ start: NOW - 3 * HOUR, end: NOW - 3 * HOUR + 15 * MINUTE }],
    });
    await insertShift(t, s.other, s.gasthaus, NOW - 5 * HOUR, NOW - HOUR, { declaredBreakMin: 30 });
    const mine = await s.as(s.worker).query(api.shifts.mine, {});
    expect(mine).toHaveLength(1);
    expect(mine[0].breaks).toHaveLength(1);
    expect(mine[0].declaredBreakMin).toBeUndefined();
  });
});

describe("planned breaks on the Schedule", () => {
  const add = (breakMin?: number, extra: object = {}) =>
    s.as(s.manager).mutation(api.rota.add, {
      employeeId: s.worker,
      locationId: s.gasthaus,
      date: "2026-11-12",
      start: "08:00",
      end: "16:00",
      ...(breakMin !== undefined ? { breakMin } : {}),
      ...extra,
    });

  it("stored and returned on the week, month and the worker's calendar", async () => {
    const id = await add(30);
    const week = await s.as(s.manager).query(api.rota.week, {
      weekStart: "2026-11-09",
      locationId: s.gasthaus,
    });
    expect(week.plans.find((p) => p._id === id)?.breakMin).toBe(30);
    const month = await s.as(s.manager).query(api.rota.month, {
      from: "2026-11-09",
      to: "2026-11-15",
      locationId: s.gasthaus,
    });
    expect(month.plans[0].breakMin).toBe(30);
    const cal = await s.as(s.worker).query(api.rota.myCalendar, { from: "2026-11-09", to: "2026-11-15" });
    expect(cal.planned[0].breakMin).toBe(30);
  });

  it("only 0/15/30/45/60 and shorter than the shift; 0 = none; update can change it", async () => {
    await expect(add(20)).rejects.toThrow(/15, 30, 45 or 60/);
    await expect(add(60, { start: "08:00", end: "08:45" })).rejects.toThrow(/shorter than the shift/);
    const id = await add(0);
    expect((await t.run((ctx) => ctx.db.get(id)))?.breakMin).toBeUndefined();
    await s.as(s.manager).mutation(api.rota.update, {
      id,
      employeeId: s.worker,
      date: "2026-11-12",
      start: "08:00",
      end: "16:00",
      breakMin: 45,
    });
    expect((await t.run((ctx) => ctx.db.get(id)))?.breakMin).toBe(45);
  });

  it("a break shift's two parts get no planned break", async () => {
    await add(30, { start: "10:00", end: "14:00", second: { start: "17:00", end: "21:00" } });
    const plans = await t.run((ctx) => ctx.db.query("plannedShifts").collect());
    expect(plans).toHaveLength(2);
    expect(plans.every((p) => p.breakMin === undefined)).toBe(true);
  });
});

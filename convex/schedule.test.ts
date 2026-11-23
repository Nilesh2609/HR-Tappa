import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  allShifts,
  berlin,
  insertPlan,
  insertShift,
  seed,
  seededAt,
  setNow,
  type Backend,
} from "./test.helpers";

// Schedule (rota) and the dashboard's "Today's schedule" / "Not clocked in".

const D = "2026-11-10"; // a Tuesday
const NEXT = "2026-11-11";

let t: Backend;
let s: Awaited<ReturnType<typeof seed>>;
const admin = () => s.as(s.admin);
const manager = () => s.as(s.manager);
const getPlan = (id: Id<"plannedShifts">) => t.run((ctx) => ctx.db.get(id));
const today = (date: string) => admin().query(api.rota.today, { date });
const plan = (who: Id<"employees">, date: string, from: string, to: string, absence?: string) =>
  insertPlan(
    t,
    who,
    s.gasthaus,
    berlin(date, from),
    to > from ? berlin(date, to) : berlin(nextDay(date), to),
    s.manager,
    absence,
  );
const nextDay = (date: string) => (date === D ? NEXT : "2026-11-12");

beforeEach(async () => {
  ({ t, s } = await seededAt(berlin(D, "07:00")));
});
afterEach(() => vi.useRealTimers());

describe("planning rules (rota.add / update)", () => {
  const add = (over: Partial<{ employeeId: Id<"employees">; locationId: Id<"locations">; date: string; start: string; end: string }> = {}) =>
    manager().mutation(api.rota.add, {
      employeeId: s.worker,
      locationId: s.gasthaus,
      date: "2026-11-12",
      start: "08:00",
      end: "16:00",
      ...over,
    });

  it("times are Berlin wall-clock, converted on the server; end ≤ start = next day", async () => {
    const id = await add({ start: "22:00", end: "06:00" });
    const p = await getPlan(id);
    expect(p?.start).toBe(berlin("2026-11-12", "22:00"));
    expect(p?.end).toBe(berlin("2026-11-13", "06:00"));
  });

  it("at most 16h", async () => {
    await expect(add({ start: "06:00", end: "22:30" })).rejects.toThrow(/at most 16 hours/);
  });

  it("nobody is planned twice at the same time, at any place", async () => {
    await add();
    await expect(add({ locationId: s.hotel, start: "15:00", end: "20:00" })).rejects.toThrow(
      /already has a shift then: 08:00–16:00 at Gasthaus/,
    );
    // Split day: a second shift after the first is fine.
    await add({ locationId: s.hotel, start: "18:00", end: "22:00" });
  });

  it("a deactivated person can't be planned", async () => {
    await t.run((ctx) => ctx.db.patch(s.other, { active: false }));
    await expect(add({ employeeId: s.other })).rejects.toThrow(/deactivated/);
  });

  it("clock changes: a time that doesn't exist is refused", async () => {
    await expect(add({ date: "2026-03-29", start: "02:30", end: "08:00" })).rejects.toThrow(/clocks change/);
  });

  it("a plan at a place that was switched off later can still be changed (not added)", async () => {
    const id = await add();
    await t.run((ctx) => ctx.db.patch(s.gasthaus, { active: false }));
    await expect(add({ date: "2026-11-13" })).rejects.toThrow(/doesn't exist any more/);
    await manager().mutation(api.rota.update, {
      id,
      employeeId: s.other,
      date: "2026-11-12",
      start: "08:00",
      end: "16:00",
    });
    expect((await getPlan(id))?.employeeId).toBe(s.other);
  });

  it("plans never touch worked shifts; removing a plan really deletes only the plan", async () => {
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "06:00"), berlin(D, "06:30"));
    const id = await add();
    await manager().mutation(api.rota.remove, { id });
    expect(await getPlan(id)).toBeNull();
    expect(await allShifts(t)).toHaveLength(1);
  });

  it("a schedule week starts on Monday", async () => {
    await expect(
      manager().query(api.rota.week, { weekStart: D, locationId: s.gasthaus }),
    ).rejects.toThrow(/Monday/);
  });
});

describe("Not coming today (absence)", () => {
  async function absent() {
    const id = await plan(s.worker, D, "08:00", "16:00");
    await admin().mutation(api.rota.setAbsence, { id, reason: "Sick" });
    return id;
  }
  const update = (id: Id<"plannedShifts">, over: Record<string, unknown>) =>
    manager().mutation(api.rota.update, {
      id,
      employeeId: s.worker,
      date: D,
      start: "08:00",
      end: "16:00",
      ...over,
    });

  it("a reason is required; Undo clears it", async () => {
    const id = await plan(s.worker, D, "08:00", "16:00");
    await expect(admin().mutation(api.rota.setAbsence, { id, reason: "x" })).rejects.toThrow(/at least 3/);
    await admin().mutation(api.rota.setAbsence, { id, reason: "Sick" });
    expect((await getPlan(id))?.absence).toMatchObject({ reason: "Sick", markedBy: s.admin });
    await admin().mutation(api.rota.setAbsence, { id });
    expect((await getPlan(id))?.absence).toBeUndefined();
  });

  it("handing the shift to someone else clears it", async () => {
    const id = await absent();
    await update(id, { employeeId: s.other });
    expect((await getPlan(id))?.absence).toBeUndefined();
  });

  it("moving the start clears it", async () => {
    const id = await absent();
    await update(id, { start: "09:00" });
    expect((await getPlan(id))?.absence).toBeUndefined();
  });

  it("changing only the job or the end keeps it", async () => {
    const job = await t.run((ctx) => ctx.db.insert("jobs", { name: "Service", order: 0, active: true }));
    const id = await absent();
    await update(id, { jobId: job });
    await update(id, { jobId: job, end: "17:00" });
    expect((await getPlan(id))?.absence?.reason).toBe("Sick");
  });

  it("shows on the schedule week and month", async () => {
    await absent();
    const week = await manager().query(api.rota.week, { weekStart: "2026-11-09", locationId: s.gasthaus });
    expect(week.plans[0].absenceReason).toBe("Sick");
    const month = await manager().query(api.rota.month, { from: "2026-11-01", to: "2026-11-30", locationId: s.gasthaus });
    expect(month.plans[0].absenceReason).toBe("Sick");
    expect((await today(D))[0].absence).toEqual({ reason: "Sick", byName: "Katharina Admin" });
  });

  it("the worker's calendar hides it (not theirs to work any more)", async () => {
    await absent();
    await plan(s.worker, "2026-11-12", "08:00", "16:00");
    const cal = await s.as(s.worker).query(api.rota.myCalendar, { from: "2026-11-09", to: "2026-11-15" });
    expect(cal.planned.map((p) => p.date)).toEqual(["2026-11-12"]);
    expect(cal.upcoming).toHaveLength(1);
  });

  it("came after all: tapped in shows even when marked Not coming", async () => {
    await absent();
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:40"));
    const [row] = await today(D);
    expect(row).toMatchObject({ tappedIn: true, absence: { reason: "Sick" } });
  });
});

describe("dashboard: today's schedule (rota.today)", () => {
  it("uses the date the page sends, not the server clock (midnight rollover)", async () => {
    await plan(s.worker, NEXT, "08:00", "16:00");
    setNow(berlin(D, "23:59"));
    expect(await today(D)).toHaveLength(0);
    expect(await today(NEXT)).toHaveLength(1); // the page's date has moved on
    await expect(today("")).rejects.toThrow(/valid day/);
  });

  it("a night no-show doesn't vanish at midnight", async () => {
    await plan(s.worker, D, "23:00", "07:00");
    const rows = await today(NEXT);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ date: D, tappedIn: false });
  });

  it("a night shift tapped in before midnight counts as tapped in after midnight", async () => {
    await plan(s.worker, D, "23:00", "07:00");
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "22:55"));
    expect((await today(NEXT))[0].tappedIn).toBe(true);
  });

  it("yesterday's shifts that ended before midnight aren't listed", async () => {
    await plan(s.worker, D, "08:00", "16:00");
    expect(await today(NEXT)).toEqual([]);
  });

  it("split day: the morning tap doesn't count for the evening shift", async () => {
    await plan(s.worker, D, "08:00", "13:00");
    await plan(s.worker, D, "18:00", "22:00");
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "13:00"));
    const rows = await today(D);
    expect(rows.map((r) => r.tappedIn)).toEqual([true, false]);
  });

  it("forgot to clock out in the morning: the open shift doesn't count for the evening", async () => {
    await plan(s.worker, D, "08:00", "13:00");
    await plan(s.worker, D, "18:00", "22:00");
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"));
    expect((await today(D)).map((r) => r.tappedIn)).toEqual([true, false]);
  });

  it("back-to-back plans (gap under 1h): one open shift counts for both", async () => {
    await plan(s.worker, D, "08:00", "13:00");
    await plan(s.worker, D, "13:30", "17:00");
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"));
    expect((await today(D)).map((r) => r.tappedIn)).toEqual([true, true]);
  });

  it("a removed shift doesn't count as tapped in", async () => {
    await plan(s.worker, D, "08:00", "16:00");
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"), undefined, { voided: true });
    expect((await today(D))[0].tappedIn).toBe(false);
  });

  it("status comes along, so the page can show a heads-up", async () => {
    await plan(s.worker, D, "08:00", "16:00");
    await t.run((ctx) => ctx.db.patch(s.worker, { status: "sick" }));
    expect((await today(D))[0]).toMatchObject({ status: "sick" });
  });

  it("deactivated people's plans aren't listed (Today's schedule, Not clocked in)", async () => {
    await plan(s.worker, D, "08:00", "16:00");
    await plan(s.other, D, "08:00", "16:00");
    await t.run((ctx) => ctx.db.patch(s.worker, { active: false }));
    expect((await today(D)).map((r) => r.employeeId)).toEqual([s.other]);
  });
});

describe("deactivated people on the Schedule (2026-11-15)", () => {
  it("deactivating deletes their plans from now on only; worked shifts and past plans stay", async () => {
    // Now = D 07:00. A past plan (yesterday), one that already started today, and two future.
    const past = await plan(s.worker, "2026-11-09", "08:00", "16:00");
    const started = await plan(s.worker, D, "06:00", "10:00");
    const later = await plan(s.worker, D, "12:00", "16:00");
    const next = await plan(s.worker, NEXT, "08:00", "16:00");
    const others = await plan(s.other, NEXT, "08:00", "16:00");
    await insertShift(t, s.worker, s.gasthaus, berlin("2026-11-09", "08:00"), berlin("2026-11-09", "16:00"));
    const from = berlin(D, "07:00");
    expect(await admin().query(api.employees.plannedFrom, { id: s.worker, from })).toBe(2);
    expect(await admin().mutation(api.employees.setActive, { id: s.worker, active: false })).toBe(2);
    expect(await getPlan(past)).not.toBeNull();
    expect(await getPlan(started)).not.toBeNull();
    expect(await getPlan(later)).toBeNull();
    expect(await getPlan(next)).toBeNull();
    expect(await getPlan(others)).not.toBeNull();
    expect(await allShifts(t)).toHaveLength(1);
    // Reactivating restores nothing.
    expect(await admin().mutation(api.employees.setActive, { id: s.worker, active: true })).toBe(0);
    expect(await getPlan(next)).toBeNull();
  });

  it("week and month leave out deactivated people and their (past) plans; counts too", async () => {
    await plan(s.worker, "2026-11-09", "08:00", "16:00");
    await plan(s.other, "2026-11-09", "08:00", "16:00");
    await t.run((ctx) => ctx.db.patch(s.worker, { active: false }));
    const week = await manager().query(api.rota.week, { weekStart: "2026-11-09", locationId: s.gasthaus });
    expect(week.people.map((p) => p._id)).not.toContain(s.worker);
    expect(week.staff.map((p) => p._id)).not.toContain(s.worker);
    expect(week.plans.map((p) => p.employeeId)).toEqual([s.other]);
    const hotel = await manager().query(api.rota.week, { weekStart: "2026-11-09", locationId: s.hotel });
    expect(hotel.elsewhere.map((p) => p.employeeId)).toEqual([s.other]);
    const month = await manager().query(api.rota.month, { from: "2026-11-01", to: "2026-11-30", locationId: s.gasthaus });
    expect(month.plans.map((r) => r.employeeId)).toEqual([s.other]);
  });
});

describe("plan dialog data (rota.week staff)", () => {
  it("staff carry their places and note, so the dialog can say \"usually works at …\"", async () => {
    await t.run((ctx) => ctx.db.patch(s.worker, { note: "No late shifts", locationIds: [s.gasthaus] }));
    const week = await manager().query(api.rota.week, { weekStart: "2026-11-09", locationId: s.hotel });
    const w = week.staff.find((p) => p._id === s.worker);
    expect(w?.note).toBe("No late shifts");
    expect(w?.placeIds.length).toBeGreaterThan(0);
    expect(w?.placeIds).not.toContain(s.hotel);
  });
});

describe("status & note (rota.setStatusAndNote)", () => {
  it("only what was sent changes", async () => {
    await t.run((ctx) => ctx.db.patch(s.other, { status: "vacation", note: "Back Monday" }));
    await manager().mutation(api.rota.setStatusAndNote, { id: s.other, status: "sick" });
    let p = await t.run((ctx) => ctx.db.get(s.other));
    expect(p).toMatchObject({ status: "sick", note: "Back Monday" });
    await manager().mutation(api.rota.setStatusAndNote, { id: s.other, note: "  No Fridays " });
    p = await t.run((ctx) => ctx.db.get(s.other));
    expect(p).toMatchObject({ status: "sick", note: "No Fridays" });
    await manager().mutation(api.rota.setStatusAndNote, { id: s.other, note: "" });
    p = await t.run((ctx) => ctx.db.get(s.other));
    expect(p?.note).toBeUndefined();
    await expect(
      manager().mutation(api.rota.setStatusAndNote, { id: s.other, note: "x".repeat(501) }),
    ).rejects.toThrow(/under 500/);
  });
});

describe("week view", () => {
  it("lists this place's people (incl. someone planned here from elsewhere) and plans elsewhere", async () => {
    await t.run((ctx) => ctx.db.patch(s.other, { locationIds: [s.hotel], homeLocationId: s.hotel }));
    await plan(s.other, D, "08:00", "12:00"); // at Gasthaus (helping out)
    await insertPlan(t, s.worker, s.hotel, berlin(D, "18:00"), berlin(D, "22:00"), s.manager);
    const week = await manager().query(api.rota.week, { weekStart: "2026-11-09", locationId: s.gasthaus });
    const other = week.people.find((p) => p._id === s.other);
    expect(other).toMatchObject({ fromElsewhere: true });
    expect(week.elsewhere).toEqual([
      expect.objectContaining({ employeeId: s.worker, locationName: "Hotel" }),
    ]);
    expect(week.days).toHaveLength(7);
    expect(week.plans).toHaveLength(1);
  });
});

describe("booked rooms (rota.setRooms, Hotel only)", () => {
  const W = "2026-11-09"; // Monday of D's week
  const set = (rooms: number | null | undefined, over: Partial<{ locationId: Id<"locations">; date: string }> = {}) =>
    manager().mutation(api.rota.setRooms, { locationId: s.hotel, date: D, rooms, ...over });
  const weekOf = (locationId: Id<"locations">) =>
    manager().query(api.rota.week, { weekStart: W, locationId });

  it("set, change and clear; the week shows them for the Hotel only", async () => {
    await set(23);
    await set(0, { date: NEXT });
    expect((await weekOf(s.hotel)).rooms).toEqual([
      { date: D, rooms: 23 },
      { date: NEXT, rooms: 0 },
    ]);
    await set(25);
    await set(null, { date: NEXT });
    const hotel = await weekOf(s.hotel);
    expect(hotel.hasRooms).toBe(true);
    expect(hotel.rooms).toEqual([{ date: D, rooms: 25 }]);
    await set(undefined); // left out also clears
    expect((await weekOf(s.hotel)).rooms).toEqual([]);
    const gasthaus = await weekOf(s.gasthaus);
    expect(gasthaus).toMatchObject({ hasRooms: false, rooms: [] });
  });

  it("only whole numbers 0–999, a real date, and a place with rooms", async () => {
    await expect(set(-1)).rejects.toThrow(/0 to 999/);
    await expect(set(1000)).rejects.toThrow(/0 to 999/);
    await expect(set(2.5)).rejects.toThrow(/0 to 999/);
    await expect(set(5, { date: "2026-13-01" })).rejects.toThrow(/valid day/);
    await expect(set(5, { date: "10.11.2026" })).rejects.toThrow(/valid day/);
    await expect(set(5, { locationId: s.gasthaus })).rejects.toThrow(/no rooms/);
    expect(await t.run((ctx) => ctx.db.query("roomCounts").collect())).toEqual([]);
  });

  it("stores who changed it and when; workers can't set or read rooms", async () => {
    await set(12);
    const row = (await t.run((ctx) => ctx.db.query("roomCounts").collect()))[0];
    expect(row).toMatchObject({ locationId: s.hotel, date: D, rooms: 12, updatedBy: s.manager });
    const worker = s.as(s.worker);
    await expect(
      worker.mutation(api.rota.setRooms, { locationId: s.hotel, date: D, rooms: 3 }),
    ).rejects.toThrow();
    await expect(
      worker.query(api.rota.week, { weekStart: W, locationId: s.hotel }),
    ).rejects.toThrow();
    const cal = await worker.query(api.rota.myCalendar, { from: W, to: "2026-11-15" });
    expect(JSON.stringify(cal)).not.toMatch(/rooms/);
  });
});

describe("open end and break shifts (2026-11-15)", () => {
  const W = "2026-11-09";
  const base = {
    employeeId: undefined as unknown as Id<"employees">,
    date: "2026-11-12",
    start: "17:00",
    end: "21:00",
  };
  const add = (over: Record<string, unknown> = {}) =>
    manager().mutation(api.rota.add, {
      ...base,
      employeeId: s.worker,
      locationId: s.gasthaus,
      ...over,
    });
  const allPlans = () =>
    t.run((ctx) => ctx.db.query("plannedShifts").collect());

  it("open end: stored with the expected end, returned by week, month, today and the calendar", async () => {
    const id = await add({ openEnd: true });
    const p = await getPlan(id);
    expect(p?.openEnd).toBe(true);
    expect(p?.end).toBe(berlin("2026-11-12", "21:00")); // the estimate is kept for hours
    const week = await manager().query(api.rota.week, { weekStart: W, locationId: s.gasthaus });
    expect(week.plans[0].openEnd).toBe(true);
    const month = await manager().query(api.rota.month, { from: W, to: "2026-11-15", locationId: s.gasthaus });
    expect(month.plans[0].openEnd).toBe(true);
    const day = await admin().query(api.rota.today, { date: "2026-11-12" });
    expect(day[0].openEnd).toBe(true);
    const cal = await s.as(s.worker).query(api.rota.myCalendar, { from: W, to: "2026-11-15" });
    expect(cal.planned[0].openEnd).toBe(true);
    expect(cal.upcoming[0].openEnd).toBe(true);
  });

  it("open end still counts its expected end for overlaps; a fixed plan has no flag", async () => {
    await add({ openEnd: true });
    await expect(add({ start: "20:00", end: "23:00" })).rejects.toThrow(/already has a shift then/);
    const fixed = await add({ start: "06:00", end: "10:00" });
    expect((await getPlan(fixed))?.openEnd).toBeUndefined();
  });

  it("update sets and clears the open end", async () => {
    const id = await add();
    const update = (openEnd?: boolean) =>
      manager().mutation(api.rota.update, { id, ...base, employeeId: s.worker, ...(openEnd === undefined ? {} : { openEnd }) });
    await update(true);
    expect((await getPlan(id))?.openEnd).toBe(true);
    await update();
    expect((await getPlan(id))?.openEnd).toBeUndefined();
  });

  it("break shift: two plans the same day, same job, second may have an open end", async () => {
    const job = await t.run((ctx) => ctx.db.insert("jobs", { name: "Chef", order: 1, active: true }));
    await add({ start: "10:00", end: "14:00", jobId: job, second: { start: "17:00", end: "21:00", openEnd: true } });
    const plans = (await allPlans()).sort((a, b) => a.start - b.start);
    expect(plans).toHaveLength(2);
    expect(plans.map((p) => [p.start, p.end])).toEqual([
      [berlin("2026-11-12", "10:00"), berlin("2026-11-12", "14:00")],
      [berlin("2026-11-12", "17:00"), berlin("2026-11-12", "21:00")],
    ]);
    expect(plans.map((p) => p.jobId)).toEqual([job, job]);
    expect(plans.map((p) => p.openEnd)).toEqual([undefined, true]);
  });

  it("break shift: parts may not overlap each other or another plan; nothing is saved then", async () => {
    await expect(
      add({ start: "10:00", end: "14:00", second: { start: "13:00", end: "18:00" } }),
    ).rejects.toThrow(/Second part: it has to start after the first part ends/);
    await add({ start: "18:00", end: "22:00", locationId: s.hotel });
    await expect(
      add({ start: "10:00", end: "14:00", second: { start: "17:00", end: "21:00" } }),
    ).rejects.toThrow(/^.*Second part: .*already has a shift then: 18:00–22:00 at Hotel/);
    await expect(
      add({ start: "17:30", end: "19:00", second: { start: "20:00", end: "21:00" } }),
    ).rejects.toThrow(/First part: .*already has a shift then/);
    expect(await allPlans()).toHaveLength(1); // only the Hotel plan
  });
});

describe("change work place (rota.changePlace, 2026-11-23)", () => {
  it("moves only the place: same person, day, times and no-show mark", async () => {
    const id = await plan(s.worker, D, "10:00", "14:00", "Sick");
    const before = await getPlan(id);
    await manager().mutation(api.rota.changePlace, { id, locationId: s.hotel });
    const after = await getPlan(id);
    expect(after?.locationId).toBe(s.hotel);
    expect(after).toMatchObject({
      employeeId: before?.employeeId,
      start: before?.start,
      end: before?.end,
      updatedBy: s.manager,
    });
    expect(after?.absence?.reason).toBe("Sick");
  });

  it("only managers and admins can move a shift", async () => {
    const id = await plan(s.worker, D, "10:00", "14:00");
    await expect(
      s.as(s.worker).mutation(api.rota.changePlace, { id, locationId: s.hotel }),
    ).rejects.toThrow();
    expect((await getPlan(id))?.locationId).toBe(s.gasthaus);
  });

  it("can't move a shift to a deactivated place", async () => {
    const id = await plan(s.worker, D, "10:00", "14:00");
    await t.run((ctx) => ctx.db.patch(s.hotel, { active: false }));
    await expect(
      admin().mutation(api.rota.changePlace, { id, locationId: s.hotel }),
    ).rejects.toThrow(/doesn't exist any more/);
  });

  it("says so when the shift was removed meanwhile", async () => {
    const id = await plan(s.worker, D, "10:00", "14:00");
    await manager().mutation(api.rota.remove, { id });
    await expect(
      manager().mutation(api.rota.changePlace, { id, locationId: s.hotel }),
    ).rejects.toThrow(/just removed/);
  });
});

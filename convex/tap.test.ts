import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import {
  advance,
  allShifts,
  berlin,
  HOUR,
  insertPlan,
  insertShift,
  MINUTE,
  seed,
  seededAt,
  setNow,
  TOKENS,
  type Backend,
} from "./test.helpers";

// shifts.tap: the NFC sticker toggle (CLAUDE.md §3, rules 1, 8, 9, 11).
// Browser-only parts (no re-send when /tap remounts, ?t= cleared before sending, night wording
// on the receipt) live in components/TapScreen.tsx and aren't covered here (docs/testing.md).

const START = berlin("2026-11-10", "08:00");

let t: Backend;
let s: Awaited<ReturnType<typeof seed>>;
const tap = (args: Parameters<typeof tapArgs>[0] = {}) =>
  s.as(s.worker).mutation(api.shifts.tap, tapArgs(args));
function tapArgs(a: {
  token?: string;
  tapId?: string;
  confirm?: boolean;
  otherPlace?: "switch" | "clockOut";
  long?: "clockOut" | "newShift";
  act?: "startBreak" | "endBreak" | "clockOut";
}) {
  return { token: TOKENS.gasthaus, ...a };
}

beforeEach(async () => {
  ({ t, s } = await seededAt(START));
});
afterEach(() => vi.useRealTimers());

describe("toggle and server time (rule 1)", () => {
  it("clocks in, then out, at the server's clock", async () => {
    const a = await tap();
    expect(a).toMatchObject({ status: "clocked_in", at: START, locationName: "Gasthaus" });
    advance(8 * HOUR + 30 * 1000);
    // Clocked in: the tap asks "Start break or clock out?" and changes nothing yet.
    expect(await tap()).toMatchObject({ status: "choose", clockIn: START });
    const b = await tap({ act: "clockOut" });
    expect(b).toMatchObject({
      status: "clocked_out",
      clockIn: START,
      at: START + 8 * HOUR + 30 * 1000,
      // Working time: no break tapped, so the legal 30 minutes come off (lib/breaks.ts).
      dayTotalMs: 7.5 * HOUR + 30 * 1000,
      netMs: 7.5 * HOUR + 30 * 1000,
      legalMs: 30 * MINUTE,
      askBreak: true,
    });
    const [shift] = await allShifts(t);
    expect(shift).toMatchObject({
      clockIn: START,
      clockOut: START + 8 * HOUR + 30 * 1000,
      source: "nfc",
      locationId: s.gasthaus,
    });
  });

  it("refuses a time sent by the phone (no such argument)", async () => {
    await expect(
      s.as(s.worker).mutation(api.shifts.tap, {
        token: TOKENS.gasthaus,
        // @ts-expect-error -- the point: tap has no time argument
        at: START - 3 * HOUR,
      }),
    ).rejects.toThrow();
    expect(await allShifts(t)).toHaveLength(0);
  });

  it("unknown or switched-off sticker: invalid_tag, nothing saved", async () => {
    expect(await tap({ token: "nope" })).toEqual({ status: "invalid_tag" });
    await t.run((ctx) => ctx.db.patch(s.hotel, { active: false }));
    expect(await tap({ token: TOKENS.hotel })).toEqual({ status: "invalid_tag" });
    expect(await allShifts(t)).toHaveLength(0);
  });

  it("signed out, unknown or deactivated people can't tap (rule 4)", async () => {
    await expect(t.mutation(api.shifts.tap, { token: TOKENS.gasthaus })).rejects.toThrow();
    await expect(
      t
        .withIdentity({ subject: "clerk_stranger", email: "x@example.com" })
        .mutation(api.shifts.tap, { token: TOKENS.gasthaus }),
    ).rejects.toThrow(/not registered/);
    await t.run((ctx) => ctx.db.patch(s.worker, { active: false }));
    await expect(tap()).rejects.toThrow(/deactivated/);
    expect(await allShifts(t)).toHaveLength(0);
  });

  it("a removed (voided) open shift is ignored: the tap clocks in", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - HOUR, undefined, { voided: true });
    expect((await tap()).status).toBe("clocked_in");
  });
});

describe("double-tap guard (rule 8)", () => {
  it("a second tap within 2 minutes asks instead of toggling", async () => {
    await tap();
    advance(90 * 1000);
    const r = await tap();
    expect(r).toMatchObject({
      status: "confirm",
      wouldClock: "out",
      lastEventAt: START,
      lastPlaceName: "Gasthaus",
      minutesAgo: 1,
    });
    const [shift] = await allShifts(t);
    expect(shift.clockOut).toBeUndefined();
    // "Yes, clock out" sends confirm: true.
    const c = await tap({ confirm: true });
    expect(c.status).toBe("clocked_out");
  });

  it("also after a clock-out: tapping straight back in asks first", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 8 * HOUR, START - MINUTE);
    expect(await tap()).toMatchObject({ status: "confirm", wouldClock: "in" });
    expect(await allShifts(t)).toHaveLength(1);
  });

  it("at 2 minutes it no longer asks the double-tap question", async () => {
    await tap();
    advance(2 * MINUTE);
    expect((await tap()).status).toBe("choose");
  });
});

describe("clocked in at the other place", () => {
  beforeEach(async () => {
    await insertShift(t, s.worker, s.hotel, START - 3 * HOUR);
  });

  it("asks first and changes nothing, even right after the last tap", async () => {
    advance(-3 * HOUR + 30 * 1000); // 30 s after the Hotel tap: still not a double tap
    const r = await tap();
    expect(r).toMatchObject({
      status: "other_place",
      openPlaceName: "Hotel",
      hereName: "Gasthaus",
    });
    const [shift] = await allShifts(t);
    expect(shift.clockOut).toBeUndefined();
  });

  it('"Clock out of Hotel and clock in here": closes at server time, opens here', async () => {
    expect((await tap()).status).toBe("other_place");
    advance(20 * 1000); // the worker reads the question
    const r = await tap({ otherPlace: "switch" });
    expect(r).toMatchObject({
      status: "clocked_in",
      at: START + 20 * 1000,
      locationName: "Gasthaus",
      closedElsewhere: { locationName: "Hotel", clockIn: START - 3 * HOUR },
      earlierTodayMs: 3 * HOUR + 20 * 1000,
    });
    const rows = (await allShifts(t)).sort((a, b) => a.clockIn - b.clockIn);
    expect(rows[0]).toMatchObject({ locationId: s.hotel, clockOut: START + 20 * 1000 });
    expect(rows[1]).toMatchObject({ locationId: s.gasthaus, clockIn: START + 20 * 1000 });
    expect(rows[1].clockOut).toBeUndefined();
  });

  it('"Just clock out of Hotel": closes only that one', async () => {
    const r = await tap({ otherPlace: "clockOut" });
    expect(r).toMatchObject({
      status: "clocked_out",
      locationName: "Hotel",
      stickerName: "Gasthaus",
      at: START,
    });
    expect(await allShifts(t)).toHaveLength(1);
  });

  it("a late answer after the shift was already closed changes nothing", async () => {
    await t.run(async (ctx) => {
      const [only] = await ctx.db.query("shifts").collect();
      await ctx.db.patch(only._id, { clockOut: START - HOUR });
    });
    for (const otherPlace of ["switch", "clockOut"] as const) {
      expect(await tap({ otherPlace })).toMatchObject({ status: "unchanged", why: "changed" });
    }
    const rows = await allShifts(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].clockOut).toBe(START - HOUR);
  });
});

describe("long open shift: 12–16h asks, over 16h starts new (rule 9: never auto-close)", () => {
  it("up to 12h a tap asks break or clock out, as usual", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 12 * HOUR + MINUTE);
    expect(await tap()).toMatchObject({ status: "choose" });
    // 12h of work without a break: 45 minutes come off for the 10-hour count.
    const r = await tap({ act: "clockOut" });
    expect(r.status).toBe("clocked_out");
    // (± 1 ms: convex-test moves the clock on after a write)
    if (r.status === "clocked_out")
      expect(Math.abs(r.dayTotalMs - (11.25 * HOUR - MINUTE))).toBeLessThan(5);
  });

  it("12–16h: asks 'Clock out now?' and changes nothing", async () => {
    await insertShift(t, s.worker, s.hotel, START - 13 * HOUR);
    const r = await tap();
    expect(r).toMatchObject({
      status: "long_shift",
      at: START,
      openSince: START - 13 * HOUR,
      openPlaceName: "Hotel",
      hereName: "Gasthaus",
      samePlace: false,
    });
    const rows = await allShifts(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].clockOut).toBeUndefined();
  });

  it("12–16h at the same place: samePlace", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 14 * HOUR);
    expect(await tap()).toMatchObject({ status: "long_shift", samePlace: true });
  });

  it('answer "Clock out now": closes the long shift at server time (14h, flagged not cut)', async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 14 * HOUR);
    await tap();
    advance(10 * 1000);
    const r = await tap({ long: "clockOut" });
    expect(r).toMatchObject({
      status: "clocked_out",
      clockIn: START - 14 * HOUR,
      at: START + 10 * 1000,
      dayTotalMs: 13.25 * HOUR + 10 * 1000, // 14h, 45 min legal break off
    });
    const rows = await allShifts(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].clockOut).toBe(START + 10 * 1000);
  });

  it('answer "I forgot – start a new shift": old stays open, new one starts here', async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 15 * HOUR);
    const r = await tap({ long: "newShift" });
    expect(r).toMatchObject({
      status: "clocked_in",
      at: START,
      forgotClockOutSince: START - 15 * HOUR,
    });
    const rows = (await allShifts(t)).sort((a, b) => a.clockIn - b.clockIn);
    expect(rows).toHaveLength(2);
    expect(rows[0].clockOut).toBeUndefined(); // left for the manager
    expect(rows[1]).toMatchObject({ clockIn: START });
  });

  it("over 16h: new shift straight away, the old one stays open and flagged", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 16 * HOUR - MINUTE);
    const r = await tap();
    expect(r).toMatchObject({
      status: "clocked_in",
      forgotClockOutSince: START - 16 * HOUR - MINUTE,
    });
    const rows = (await allShifts(t)).sort((a, b) => a.clockIn - b.clockIn);
    expect(rows).toHaveLength(2);
    expect(rows[0].clockOut).toBeUndefined();
  });

  it("a late 'long' answer when there's no long shift any more changes nothing", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 3 * HOUR);
    for (const long of ["clockOut", "newShift"] as const)
      expect(await tap({ long })).toMatchObject({
        status: "unchanged",
        why: "changed",
        clockedInSince: START - 3 * HOUR,
        placeName: "Gasthaus",
      });
    const rows = await allShifts(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].clockOut).toBeUndefined();
  });

  it("a 'long' answer after it went over 16h changes nothing", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 15 * HOUR);
    await tap();
    advance(2 * HOUR); // phone left on the question
    expect(await tap({ long: "clockOut" })).toMatchObject({
      status: "unchanged",
      why: "changed",
    });
    expect((await allShifts(t))[0].clockOut).toBeUndefined();
  });
});

describe("tapId: a repeated request is never recorded twice", () => {
  it("same tapId after a clock-in: already saved, still one open shift", async () => {
    await tap({ tapId: "tap-1" });
    advance(5 * MINUTE); // "Try again" much later: would otherwise clock out
    expect(await tap({ tapId: "tap-1" })).toMatchObject({
      status: "unchanged",
      why: "already_saved",
      clockedInSince: START,
      placeName: "Gasthaus",
    });
    const rows = await allShifts(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].clockOut).toBeUndefined();
  });

  it("same tapId after a clock-out: doesn't clock in again", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 8 * HOUR);
    await tap({ tapId: "tap-out", act: "clockOut" });
    advance(5 * MINUTE);
    expect(await tap({ tapId: "tap-out", act: "clockOut" })).toMatchObject({
      status: "unchanged",
      why: "already_saved",
    });
    expect(await allShifts(t)).toHaveLength(1);
  });

  it("a new tapId toggles normally", async () => {
    await tap({ tapId: "a" });
    advance(5 * MINUTE);
    expect((await tap({ tapId: "b" })).status).toBe("choose");
    expect((await tap({ tapId: "b", act: "clockOut" })).status).toBe("clocked_out");
  });

  it("another person's tapId doesn't block this one", async () => {
    await s.as(s.other).mutation(api.shifts.tap, { token: TOKENS.gasthaus, tapId: "x" });
    expect((await tap({ tapId: "x" })).status).toBe("clocked_in");
  });
});

describe("clock-out over a planned break (split day)", () => {
  it("forgot to clock out between 13:00 and 18:00: the receipt mentions the break", async () => {
    const D = "2026-11-10";
    setNow(berlin(D, "18:30"));
    await insertPlan(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "13:00"), s.manager);
    await insertPlan(t, s.worker, s.gasthaus, berlin(D, "18:00"), berlin(D, "22:00"), s.manager);
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"));
    expect(await tap({ act: "clockOut" })).toMatchObject({
      status: "clocked_out",
      plannedBreak: { from: berlin(D, "13:00"), to: berlin(D, "18:00") },
    });
  });

  it("no note when the plans have no real gap, or the later one is 'Not coming'", async () => {
    const D = "2026-11-10";
    setNow(berlin(D, "18:30"));
    await insertPlan(t, s.worker, s.gasthaus, berlin(D, "08:00"), berlin(D, "13:00"), s.manager);
    await insertPlan(t, s.worker, s.gasthaus, berlin(D, "13:30"), berlin(D, "17:00"), s.manager);
    await insertPlan(t, s.worker, s.gasthaus, berlin(D, "18:00"), berlin(D, "22:00"), s.manager, "Swapped");
    await insertShift(t, s.worker, s.gasthaus, berlin(D, "08:00"));
    const r = await tap({ act: "clockOut" });
    expect(r.status).toBe("clocked_out");
    expect(r).not.toHaveProperty("plannedBreak");
  });
});

describe("10-hour day (rule 11): flagged, never cut", () => {
  it("split day over 10h: the clock-out keeps the real time and reports the day total", async () => {
    const D = "2026-11-10";
    await insertShift(t, s.worker, s.hotel, berlin(D, "06:00"), berlin(D, "12:00"));
    setNow(berlin(D, "14:00"));
    const a = await tap();
    expect(a).toMatchObject({ status: "clocked_in", earlierTodayMs: 6 * HOUR });
    setNow(berlin(D, "19:00"));
    const b = await tap({ act: "clockOut" });
    expect(b).toMatchObject({ status: "clocked_out", at: berlin(D, "19:00"), dayTotalMs: 11 * HOUR });
  });
});

describe("breaks on the sticker (ArbZG §4)", () => {
  it("Start break → the next tap ends it → Clock out; break time is unpaid", async () => {
    await tap({ tapId: "in" });
    advance(4 * HOUR);
    expect(await tap({ tapId: "q" })).toMatchObject({ status: "choose", workedMs: 4 * HOUR });
    advance(5 * 1000);
    expect(await tap({ tapId: "q", act: "startBreak" })).toMatchObject({
      status: "break_started",
      at: START + 4 * HOUR + 5000,
      placeName: "Gasthaus",
    });
    let [shift] = await allShifts(t);
    expect(shift.breaks).toEqual([{ start: START + 4 * HOUR + 5000, startTapId: "q" }]);
    expect(shift.clockOut).toBeUndefined();

    advance(30 * MINUTE);
    expect(await tap({ tapId: "end" })).toMatchObject({
      status: "break_ended",
      breakStart: START + 4 * HOUR + 5000,
      at: START + 4.5 * HOUR + 5000,
      breaksMs: 30 * MINUTE,
    });
    advance(4 * HOUR);
    const out = await tap({ tapId: "out", act: "clockOut" });
    expect(out).toMatchObject({
      status: "clocked_out",
      tappedBreakMs: 30 * MINUTE,
      legalMs: 0, // a 30-minute block already meets the minimum
      netMs: 8 * HOUR + 5000,
      askBreak: false,
    });
    [shift] = await allShifts(t);
    expect(shift.breaks?.[0].end).toBe(START + 4.5 * HOUR + 5000);
  });

  it("a second tap within 2 minutes of starting a break asks before ending it", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 3 * HOUR);
    await tap({ act: "startBreak" });
    advance(40 * 1000);
    expect(await tap()).toMatchObject({ status: "confirm", wouldClock: "end_break" });
    expect((await allShifts(t))[0].breaks?.[0].end).toBeUndefined();
    expect(await tap({ confirm: true })).toMatchObject({ status: "break_ended" });
  });

  it("clocking out while on a break ends the break at the clock-out time", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 7 * HOUR);
    await tap({ act: "startBreak" });
    advance(20 * MINUTE);
    const r = await tap({ act: "clockOut" });
    expect(r).toMatchObject({
      status: "clocked_out",
      endedBreakAt: START + 20 * MINUTE,
      tappedBreakMs: 20 * MINUTE,
    });
    const [shift] = await allShifts(t);
    expect(shift.clockOut).toBe(START + 20 * MINUTE);
    expect(shift.breaks).toEqual([{ start: START, end: START + 20 * MINUTE }]);
  });

  it("the long-shift and other-place answers also end an open break", async () => {
    await insertShift(t, s.worker, s.hotel, START - 2 * HOUR, undefined, {
      breaks: [{ start: START - 10 * MINUTE }],
    });
    expect((await tap()).status).toBe("other_place");
    await tap({ otherPlace: "clockOut" });
    const [shift] = await allShifts(t);
    expect(shift.breaks?.[0].end).toBe(shift.clockOut);
  });

  it("retry-safe: the same tapId never starts or ends a break twice", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 3 * HOUR);
    await tap({ tapId: "b1", act: "startBreak" });
    advance(10 * MINUTE);
    expect(await tap({ tapId: "b1", act: "startBreak" })).toMatchObject({
      status: "unchanged",
      why: "already_saved",
      onBreakSince: START,
    });
    await tap({ tapId: "b2" }); // ends it
    advance(5 * MINUTE);
    expect(await tap({ tapId: "b2" })).toMatchObject({ status: "unchanged", why: "already_saved" });
    const [shift] = await allShifts(t);
    expect(shift.breaks).toHaveLength(1);
    expect(shift.breaks?.[0].end).toBe(START + 10 * MINUTE);
  });

  it("late answers change nothing: break already started, no break to end, not clocked in", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 3 * HOUR, undefined, {
      breaks: [{ start: START - 10 * MINUTE }],
    });
    expect(await tap({ act: "startBreak" })).toMatchObject({ status: "unchanged", why: "changed" });
    await t.run(async (ctx) => {
      const [only] = await ctx.db.query("shifts").collect();
      await ctx.db.patch(only._id, { breaks: [{ start: START - 10 * MINUTE, end: START }] });
    });
    expect(await tap({ act: "endBreak" })).toMatchObject({ status: "unchanged", why: "changed" });
    await t.run(async (ctx) => {
      const [only] = await ctx.db.query("shifts").collect();
      await ctx.db.patch(only._id, { clockOut: START });
    });
    for (const act of ["startBreak", "endBreak", "clockOut"] as const)
      expect(await tap({ act })).toMatchObject({ status: "unchanged", why: "changed" });
    expect(await allShifts(t)).toHaveLength(1);
  });

  it("a break answer at the other place's sticker changes nothing", async () => {
    await insertShift(t, s.worker, s.hotel, START - 3 * HOUR);
    expect(await tap({ act: "startBreak" })).toMatchObject({ status: "unchanged", why: "changed" });
  });
});

describe('"Break taken?" after clock-out (declared break)', () => {
  async function clockedOut(hours: number) {
    await insertShift(t, s.worker, s.gasthaus, Date.now() - hours * HOUR);
    const r = await tap({ act: "clockOut" });
    if (r.status !== "clocked_out") throw new Error(`expected a clock-out: ${JSON.stringify(r)}`);
    return r;
  }
  const declare = (shiftId: string, minutes: number, who = s.worker) =>
    s.as(who).mutation(api.shifts.declareBreak, {
      shiftId: shiftId as never,
      minutes,
    });

  it("asked only over 6 hours with no tapped break", async () => {
    expect((await clockedOut(6)).askBreak).toBe(false);
    setNow(START + 7 * HOUR);
    const r = await clockedOut(7);
    expect(r.askBreak).toBe(true);
  });

  it("45 min declared: comes off in full; None keeps the legal 30", async () => {
    const r = await clockedOut(8);
    expect(await declare(r.shiftId, 45)).toMatchObject({ netMs: 7.25 * HOUR, legalMs: 0 });
    // They can change the answer within the window.
    advance(MINUTE);
    expect(await declare(r.shiftId, 0)).toMatchObject({ netMs: 7.5 * HOUR, legalMs: 30 * MINUTE });
    const [shift] = await allShifts(t);
    expect(shift.declaredBreakMin).toBe(0);
  });

  it("refused after 10 minutes, for other values, someone else's or an admin-changed shift", async () => {
    const r = await clockedOut(8);
    await expect(declare(r.shiftId, 20)).rejects.toThrow(/15, 30 or 45/);
    await expect(declare(r.shiftId, 30, s.other)).rejects.toThrow(/isn't there/);
    await expect(declare(r.shiftId, 30, s.admin)).rejects.toThrow(/isn't there/);
    advance(10 * MINUTE + 1000);
    await expect(declare(r.shiftId, 30)).rejects.toThrow(/too late/);
    expect((await allShifts(t))[0].declaredBreakMin).toBeUndefined();
  });

  it("refused on a still-open shift and after an admin edit", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 3 * HOUR);
    const [open] = await allShifts(t);
    await expect(declare(open._id, 30)).rejects.toThrow(/Clock out first/);
    await t.run((ctx) =>
      ctx.db.patch(open._id, { clockOut: START, editedBy: s.admin }),
    );
    await expect(declare(open._id, 30)).rejects.toThrow(/manager/);
  });
});

describe("forgot to tap in: \"Did you start earlier?\" (2026-11-20)", () => {
  const plan = () =>
    insertPlan(t, s.worker, s.gasthaus, START, START + 8 * HOUR, s.manager);

  it("asks only when the tap comes more than 15 min after a planned start here", async () => {
    await plan();
    setNow(START + 10 * MINUTE);
    const onTime = await tap();
    expect(onTime).toMatchObject({ status: "clocked_in" });
    expect("latePlanStart" in onTime && onTime.latePlanStart).toBeFalsy();
  });

  it("a late tap returns the planned start; the request changes nothing until an admin decides", async () => {
    await plan();
    setNow(START + 2 * HOUR);
    const r = await tap();
    expect(r).toMatchObject({ status: "clocked_in", latePlanStart: START });
    const shiftId = (r as unknown as { shiftId: never }).shiftId;
    await s.as(s.worker).mutation(api.shifts.claimStart, { shiftId, time: "08:00" });
    let [shift] = await allShifts(t);
    expect(shift.clockIn).toBe(START + 2 * HOUR); // rule 1: still the server's tap time
    expect(shift.startClaim).toMatchObject({ at: START, planStart: START });

    // Someone else can't ask for this shift; a time after the tap is refused.
    await expect(
      s.as(s.other).mutation(api.shifts.claimStart, { shiftId, time: "08:00" }),
    ).rejects.toThrow(/isn't there/);
    await expect(
      s.as(s.worker).mutation(api.shifts.claimStart, { shiftId, time: "11:00" }),
    ).rejects.toThrow();

    const pending = await s.as(s.admin).query(api.shifts.startRequests, { from: START - HOUR });
    expect(pending).toHaveLength(1);

    await s.as(s.admin).mutation(api.shifts.decideStart, {
      shiftId,
      approve: true,
      seenClockIn: START + 2 * HOUR,
      reason: "Forgot to tap in",
    });
    [shift] = await allShifts(t);
    expect(shift.clockIn).toBe(START);
    expect(shift.originalClockIn).toBe(START + 2 * HOUR); // rule 7
    expect(shift.editedBy).toBe(s.admin);
    expect(shift.history?.at(-1)).toMatchObject({ action: "edit", clockIn: START });
    expect(await s.as(s.admin).query(api.shifts.startRequests, { from: START - HOUR })).toHaveLength(0);
    // Decided: the worker can't ask again.
    await expect(
      s.as(s.worker).mutation(api.shifts.claimStart, { shiftId, time: "07:30" }),
    ).rejects.toThrow(/already looked/);
  });

  it("declining keeps the tap-in time and records the decision", async () => {
    await plan();
    setNow(START + HOUR);
    const r = await tap();
    const shiftId = (r as unknown as { shiftId: never }).shiftId;
    await s.as(s.worker).mutation(api.shifts.claimStart, { shiftId, time: "08:00" });
    await s.as(s.admin).mutation(api.shifts.decideStart, {
      shiftId,
      approve: false,
      seenClockIn: START + HOUR,
      reason: "",
    });
    const [shift] = await allShifts(t);
    expect(shift.clockIn).toBe(START + HOUR);
    expect(shift.editedBy).toBeUndefined();
    expect(shift.startClaim?.decided).toMatchObject({ approved: false, by: s.admin });
  });
});

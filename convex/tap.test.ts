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
  newBackend,
  seed,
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
}) {
  return { token: TOKENS.gasthaus, ...a };
}

beforeEach(async () => {
  t = newBackend();
  s = await seed(t);
  setNow(START);
});
afterEach(() => vi.useRealTimers());

describe("toggle and server time (rule 1)", () => {
  it("clocks in, then out, at the server's clock", async () => {
    const a = await tap();
    expect(a).toMatchObject({ status: "clocked_in", at: START, locationName: "Gasthaus" });
    advance(8 * HOUR + 30 * 1000);
    const b = await tap();
    expect(b).toMatchObject({
      status: "clocked_out",
      clockIn: START,
      at: START + 8 * HOUR + 30 * 1000,
      dayTotalMs: 8 * HOUR + 30 * 1000,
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

  it("at 2 minutes it toggles normally", async () => {
    await tap();
    advance(2 * MINUTE);
    expect((await tap()).status).toBe("clocked_out");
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
  it("up to 12h a tap simply clocks out", async () => {
    await insertShift(t, s.worker, s.gasthaus, START - 12 * HOUR);
    expect(await tap()).toMatchObject({ status: "clocked_out", dayTotalMs: 12 * HOUR });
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
      dayTotalMs: 14 * HOUR + 10 * 1000,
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
    await tap({ tapId: "tap-out" });
    advance(5 * MINUTE);
    expect(await tap({ tapId: "tap-out" })).toMatchObject({
      status: "unchanged",
      why: "already_saved",
    });
    expect(await allShifts(t)).toHaveLength(1);
  });

  it("a new tapId toggles normally", async () => {
    await tap({ tapId: "a" });
    advance(5 * MINUTE);
    expect((await tap({ tapId: "b" })).status).toBe("clocked_out");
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
    expect(await tap()).toMatchObject({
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
    const r = await tap();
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
    const b = await tap();
    expect(b).toMatchObject({ status: "clocked_out", at: berlin(D, "19:00"), dayTotalMs: 11 * HOUR });
  });
});

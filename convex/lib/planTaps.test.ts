import { describe, expect, it } from "vitest";
import { berlin } from "../test.helpers";
import { tappedInFor } from "./planTaps";

// Which worked shift counts as "tapped in" for a planned shift (dashboard "Not clocked in").

const D = "2026-11-10";
const plan = (from: string, to: string, date = D) => ({
  start: berlin(date, from),
  end: from < to ? berlin(date, to) : berlin("2026-11-11", to),
});

describe("tappedInFor", () => {
  const morning = plan("08:00", "16:00");

  it("no shift = not tapped in", () => {
    expect(tappedInFor(morning, [], [])).toBe(false);
  });

  it("an on-time or late tap counts; a tap after the planned end doesn't", () => {
    expect(tappedInFor(morning, [{ clockIn: berlin(D, "08:03") }], [])).toBe(true);
    expect(tappedInFor(morning, [{ clockIn: berlin(D, "11:00") }], [])).toBe(true);
    expect(tappedInFor(morning, [{ clockIn: berlin(D, "16:00") }], [])).toBe(false);
  });

  it("an early tap up to 2h before counts", () => {
    expect(tappedInFor(morning, [{ clockIn: berlin(D, "06:00") }], [])).toBe(true);
  });

  it("came in 3h early the same day and still in at the start: counts", () => {
    expect(tappedInFor(morning, [{ clockIn: berlin(D, "05:00") }], [])).toBe(true);
  });

  it("a removed shift never counts", () => {
    expect(
      tappedInFor(morning, [{ clockIn: berlin(D, "08:00"), voided: true }], []),
    ).toBe(false);
  });

  it("split day: the morning shift (clocked out) doesn't count for the evening plan", () => {
    const evening = plan("18:00", "22:00");
    const shifts = [{ clockIn: berlin(D, "08:00"), clockOut: berlin(D, "13:00") }];
    expect(tappedInFor(evening, shifts, [plan("08:00", "13:00")])).toBe(false);
    expect(tappedInFor(plan("08:00", "13:00"), shifts, [evening])).toBe(true);
  });

  it("forgot to clock out in the morning: still open doesn't count for the evening (gap >= 1h)", () => {
    const evening = plan("18:00", "22:00");
    const shifts = [{ clockIn: berlin(D, "08:00") }];
    expect(tappedInFor(evening, shifts, [plan("08:00", "13:00")])).toBe(false);
  });

  it("back-to-back plans with a gap under 1h: one open shift covers both", () => {
    const second = plan("13:30", "17:00");
    const shifts = [{ clockIn: berlin(D, "08:00") }];
    expect(tappedInFor(second, shifts, [plan("08:00", "13:00")])).toBe(true);
  });

  it("night shift: a tap before midnight counts after midnight too", () => {
    const night = plan("22:00", "06:00");
    expect(tappedInFor(night, [{ clockIn: berlin(D, "21:55") }], [])).toBe(true);
  });

  it("a shift from the day before (not within 2h) doesn't count", () => {
    expect(
      tappedInFor(morning, [{ clockIn: berlin("2026-11-09", "22:00") }], []),
    ).toBe(false);
    expect(
      tappedInFor(
        plan("00:30", "06:00"),
        [{ clockIn: berlin("2026-11-09", "23:00") }],
        [],
      ),
    ).toBe(true); // 1h30 early, across midnight: still within 2h
  });
});

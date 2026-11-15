import { describe, expect, it } from "vitest";
import {
  dayBreakdown,
  dayNetMs,
  legalTopUpMs,
  reachesAt,
  requiredBreakMs,
  shiftBreakdown,
} from "./breaks";

// Breaks (ArbZG §4): tapped, declared and the legal minimum, and paid time per shift and day.

const M = 60_000;
const H = 60 * M;
const T0 = Date.UTC(2026, 10, 10, 7, 0); // Tue 10.11.2026 08:00 Berlin

const shift = (hours: number, extra: object = {}) => ({
  clockIn: T0,
  clockOut: T0 + hours * H,
  ...extra,
});

describe("legal minimum (no breaks recorded)", () => {
  it("needs 30 min over 6h and 45 min over 9h of working time", () => {
    expect(requiredBreakMs(6 * H)).toBe(0);
    expect(requiredBreakMs(6 * H + 1)).toBe(30 * M);
    expect(requiredBreakMs(9 * H)).toBe(30 * M);
    expect(requiredBreakMs(9 * H + 1)).toBe(45 * M);
  });
  it("6h00 is paid in full", () => {
    expect(dayNetMs([shift(6)], T0 + 6 * H)).toBe(6 * H);
  });
  it("6h01 is paid 6h00 (never less than staying 6h00)", () => {
    expect(dayNetMs([{ clockIn: T0, clockOut: T0 + 6 * H + M }], 0)).toBe(6 * H);
  });
  it("6h30 → 6h00, 6h31 → 6h01, 7h → 6h30", () => {
    expect(dayNetMs([shift(6.5)], 0)).toBe(6 * H);
    expect(dayNetMs([{ clockIn: T0, clockOut: T0 + 6.5 * H + M }], 0)).toBe(6 * H + M);
    expect(dayNetMs([shift(7)], 0)).toBe(6.5 * H);
  });
  it("9h00 → 8h30, 9h01 → 8h31", () => {
    expect(dayNetMs([shift(9)], 0)).toBe(8.5 * H);
    expect(dayNetMs([{ clockIn: T0, clockOut: T0 + 9 * H + M }], 0)).toBe(8.5 * H + M);
  });
  it("9h45 → 9h00, 9h46 → 9h01, 11h → 10h15", () => {
    expect(dayNetMs([shift(9.75)], 0)).toBe(9 * H);
    expect(dayNetMs([{ clockIn: T0, clockOut: T0 + 9.75 * H + M }], 0)).toBe(9 * H + M);
    expect(dayNetMs([shift(11)], 0)).toBe(10.25 * H);
  });
  it("paid time never goes down when someone stays longer", () => {
    let last = 0;
    for (let m = 0; m <= 12 * 60; m += 1) {
      const paid = dayNetMs([{ clockIn: T0, clockOut: T0 + m * M }], 0);
      expect(paid).toBeGreaterThanOrEqual(last);
      last = paid;
    }
  });
  it("top-up is the smallest amount that satisfies the law", () => {
    expect(legalTopUpMs(8 * H, 0)).toBe(30 * M);
    expect(legalTopUpMs(8 * H, 15 * M)).toBe(15 * M);
    expect(legalTopUpMs(8 * H, 30 * M)).toBe(0);
    expect(legalTopUpMs(10 * H, 30 * M)).toBe(15 * M);
  });
});

describe("tapped and declared breaks", () => {
  it("a 15-min tapped break comes off and counts towards the 30 minutes", () => {
    const s = shift(8, { breaks: [{ start: T0 + 4 * H, end: T0 + 4 * H + 15 * M }] });
    const d = dayBreakdown([s], 0);
    // work 7h45, credit 15 → 15 more → paid 7h30
    expect(d.shifts[0].tappedMs).toBe(15 * M);
    expect(d.legalMs).toBe(15 * M);
    expect(d.netMs).toBe(7.5 * H);
  });
  it("a 5-min smoke break is unpaid but doesn't count towards the legal minimum", () => {
    const s = shift(8, { breaks: [{ start: T0 + 2 * H, end: T0 + 2 * H + 5 * M }] });
    const d = dayBreakdown([s], 0);
    expect(d.shifts[0].tappedMs).toBe(5 * M);
    expect(d.legalMs).toBe(30 * M);
    expect(d.netMs).toBe(8 * H - 35 * M);
  });
  it("breaks longer than the minimum come off in full", () => {
    const s = shift(8, { breaks: [{ start: T0 + 3 * H, end: T0 + 4 * H }] });
    expect(dayNetMs([s], 0)).toBe(7 * H);
  });
  it("a declared break counts like a tapped one; the legal minimum is still the floor", () => {
    expect(dayNetMs([shift(8, { declaredBreakMin: 45 })], 0)).toBe(7.25 * H);
    expect(dayNetMs([shift(8, { declaredBreakMin: 15 })], 0)).toBe(7.5 * H);
    expect(dayNetMs([shift(8, { declaredBreakMin: 0 })], 0)).toBe(7.5 * H);
  });
  it("an open break counts up to now and is reported", () => {
    const s = { clockIn: T0, breaks: [{ start: T0 + 2 * H }] };
    const b = shiftBreakdown(s, T0 + 2 * H + 10 * M);
    expect(b.openBreakSince).toBe(T0 + 2 * H);
    expect(b.tappedMs).toBe(10 * M);
    expect(b.netMs).toBe(2 * H);
  });
  it("breaks outside the shift are clipped", () => {
    const s = shift(4, { breaks: [{ start: T0 - H, end: T0 + 10 * M }] });
    expect(shiftBreakdown(s, 0).tappedMs).toBe(10 * M);
  });
  it("a forgotten open shift counts 0 with its breaks", () => {
    const s = { clockIn: T0, breaks: [{ start: T0 + H }] };
    const b = shiftBreakdown(s, T0 + 13 * H);
    expect(b.netMs).toBe(0);
    expect(b.openBreakSince).toBeUndefined();
  });
});

describe("split days", () => {
  it("a gap of 15 min or more between shifts is a break", () => {
    // 08–13 and 18–22: 9h of work, 5h gap → nothing more off
    const a = { clockIn: T0, clockOut: T0 + 5 * H };
    const b = { clockIn: T0 + 10 * H, clockOut: T0 + 14 * H };
    expect(dayNetMs([a, b], 0)).toBe(9 * H);
  });
  it("back-to-back shifts at two places count as one day", () => {
    const a = { clockIn: T0, clockOut: T0 + 4 * H };
    const b = { clockIn: T0 + 4 * H + 5 * M, clockOut: T0 + 8 * H + 5 * M };
    const d = dayBreakdown([a, b], 0);
    expect(d.legalMs).toBe(30 * M);
    expect(d.netMs).toBe(7.5 * H);
    // the top-up goes on one shift only
    expect(d.shifts.filter((s) => s.legalMs > 0)).toHaveLength(1);
  });
});

describe("when a running day reaches 10 hours", () => {
  it("steps over the legal-minimum plateau", () => {
    const s = { clockIn: T0 };
    const now = T0 + 9 * H;
    const at = reachesAt([s], now, 10 * H)!;
    // 10h of work with no break needs 45 min off → 10h45 after clock-in
    expect(at).toBe(T0 + 10.75 * H);
    expect(dayNetMs([s], at)).toBe(10 * H);
  });
  it("nothing running → no answer", () => {
    expect(reachesAt([shift(8)], T0 + 9 * H, 10 * H)).toBeUndefined();
  });
});

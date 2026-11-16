import { describe, expect, it } from "vitest";
import { calendarDayState, planOutcome, unplannedWork, workedFlags, type PlanLite, type WorkedLite } from "./scheduleStatus";
import { payPeriodEndingIn, payPeriodMonthOf } from "./time";

const H = 3_600_000;
const D0 = Date.UTC(2026, 10, 9, 8); // 09.11.2026 09:00 Berlin
const plan = (start: number, end: number, extra: Partial<PlanLite> = {}): PlanLite => ({
  _id: `p${start}`,
  employeeId: "e1",
  start,
  end,
  ...extra,
});
const shift = (clockIn: number, clockOut?: number): WorkedLite => ({
  _id: `s${clockIn}`,
  employeeId: "e1",
  date: "2026-11-09",
  clockIn,
  clockOut,
});

describe("what became of a planned shift", () => {
  const p = plan(D0, D0 + 8 * H);
  it("still ahead until 15 minutes after the start", () => {
    expect(planOutcome(p, [], [p], D0 - H)).toBe("upcoming");
    expect(planOutcome(p, [], [p], D0 + 10 * 60_000)).toBe("upcoming");
  });
  it("missed when nobody clocked in", () => {
    expect(planOutcome(p, [], [p], D0 + 20 * 60_000)).toBe("missed");
  });
  it("worked when a tap covers it", () => {
    expect(planOutcome(p, [shift(D0 + 4 * 60_000, D0 + 8 * H)], [p], D0 + 9 * H)).toBe("worked");
  });
  it("not coming wins, whatever else", () => {
    expect(planOutcome(plan(D0, D0 + 8 * H, { absenceReason: "Sick" }), [], [], D0 + 9 * H)).toBe("not_coming");
  });
});

describe("worked without a plan", () => {
  it("is listed; a covered shift is not", () => {
    const p = plan(D0, D0 + 8 * H);
    const covered = shift(D0, D0 + 8 * H);
    const extra = { ...shift(D0 + 20 * H, D0 + 22 * H), _id: "x" };
    expect(unplannedWork([covered, extra], [p]).map((s) => s._id)).toEqual(["x"]);
  });
});

describe("flags on a worked shift", () => {
  it("in now, forgot to clock out, over 10 hours", () => {
    expect(workedFlags(shift(D0), [shift(D0)], D0 + 3 * H)).toMatchObject({ inNow: true, noClockOut: false });
    expect(workedFlags(shift(D0), [shift(D0)], D0 + 13 * H)).toMatchObject({ inNow: false, noClockOut: true });
    const long = shift(D0, D0 + 11 * H);
    expect(workedFlags(long, [long], D0 + 12 * H).over10).toBe(true);
  });
});

describe("pay period (21st to 20th)", () => {
  it("November's period is 21.10. to 20.11.", () => {
    expect(payPeriodEndingIn("2026-11-01")).toEqual({ from: "2026-10-21", to: "2026-11-20" });
    expect(payPeriodEndingIn("2026-01-01")).toEqual({ from: "2025-12-21", to: "2026-01-20" });
  });
  it("the 20th belongs to the period that ends that day, the 21st to the next", () => {
    expect(payPeriodMonthOf("2026-11-16")).toBe("2026-11-01");
    expect(payPeriodMonthOf("2026-11-20")).toBe("2026-11-01");
    expect(payPeriodMonthOf("2026-11-21")).toBe("2026-12-01");
    expect(payPeriodMonthOf("2026-12-31")).toBe("2027-01-01");
  });
});

describe("place matters", () => {
  it("a shift at the Hotel is not the Gasthaus plan: the plan is missed, the work is unplanned", () => {
    const p = { ...plan(D0, D0 + 8 * H), locationId: "gasthaus" };
    const s = { ...shift(D0 + 60_000, D0 + 8 * H), locationId: "hotel" };
    expect(planOutcome(p, [s], [p], D0 + 9 * H)).toBe("missed");
    expect(unplannedWork([s], [p])).toHaveLength(1);
  });
  it("a shift with no place still counts anywhere", () => {
    const p = { ...plan(D0, D0 + 8 * H), locationId: "gasthaus" };
    expect(planOutcome(p, [shift(D0 + 60_000, D0 + 8 * H)], [p], D0 + 9 * H)).toBe("worked");
  });
});

describe("one state per calendar day", () => {
  const p = plan(D0, D0 + 4 * H, { locationId: "hotel" });
  const at = (s: WorkedLite, loc?: string): WorkedLite => ({ ...s, locationId: loc });
  it("empty without plans or shifts", () => {
    expect(calendarDayState([], [], undefined, D0).state).toBe("empty");
  });
  it("planned while the plan is still ahead", () => {
    expect(calendarDayState([p], [], undefined, D0 - H).state).toBe("planned");
  });
  it("good when every plan was worked at its place", () => {
    const r = calendarDayState([p], [at(shift(D0 - 60_000, D0 + 4 * H), "hotel")], undefined, D0 + 5 * H);
    expect(r).toEqual({ state: "good", issues: [] });
  });
  it("good when worked without a plan", () => {
    expect(calendarDayState([], [shift(D0, D0 + 4 * H)], undefined, D0 + 5 * H).state).toBe("good");
  });
  it("off (missed) when nobody clocked in, or only at another place", () => {
    expect(calendarDayState([p], [], undefined, D0 + H)).toEqual({ state: "off", issues: ["missed"] });
    const elsewhere = [at(shift(D0, D0 + 4 * H), "gasthaus")];
    expect(calendarDayState([p], elsewhere, undefined, D0 + 5 * H).issues).toEqual(["missed"]);
  });
  it("in (not red) while clocked in, off once the clock-out is forgotten", () => {
    const open = [at(shift(D0), "hotel")];
    expect(calendarDayState([p], open, undefined, D0 + 2 * H).state).toBe("in");
    expect(calendarDayState([p], open, undefined, D0 + 13 * H)).toEqual({ state: "off", issues: ["no_clock_out"] });
  });
  it("off when over 10 hours and not checked; good once a check covers it", () => {
    const long = [shift(D0, D0 + 11 * H)]; // 11h − 45 min legal break = 10h 15m
    expect(calendarDayState([], long, undefined, D0 + 12 * H)).toEqual({ state: "off", issues: ["over10"] });
    expect(calendarDayState([], long, { confirmedTotalMs: 10.25 * H }, D0 + 12 * H).state).toBe("good");
    expect(calendarDayState([], long, { confirmedTotalMs: 10 * H }, D0 + 12 * H).state).toBe("off");
    expect(calendarDayState([], long, {}, D0 + 12 * H).state).toBe("off"); // old check without a total
  });
});

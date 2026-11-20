import { describe, expect, it } from "vitest";
import {
  endTimeHint,
  minutesToTime,
  parseTimeInput,
  shortDuration,
  timeSteps,
  wallMinutesBetween,
} from "./timeInput";
import { formatPlannedTotal, planBreak, planRange, plannedTotal } from "./plan";
import { quickPicksFor } from "./quickPicks";

describe("typed times (TimeField)", () => {
  it.each([
    ["17", "17:00"],
    ["9", "09:00"],
    ["0", "00:00"],
    ["1730", "17:30"],
    ["930", "09:30"],
    ["0930", "09:30"],
    ["17:30", "17:30"],
    ["5:30", "05:30"],
    ["17.30", "17:30"],
    ["17h", "17:00"],
    ["17h30", "17:30"],
    [" 17 : 30 ", "17:30"],
    ["23:59", "23:59"],
  ])("%s → %s", (typed, want) => {
    expect(parseTimeInput(typed)).toBe(want);
  });

  it.each(["", "24", "2400", "24:00", "17:60", "1760", "abc", "17:3", "12345", "-1", "5pm"])(
    "%s is not a time",
    (typed) => {
      expect(parseTimeInput(typed)).toBeNull();
    },
  );

  it("lists the day in 15-minute steps", () => {
    const steps = timeSteps();
    expect(steps).toHaveLength(96);
    expect(steps[0]).toBe("00:00");
    expect(steps[1]).toBe("00:15");
    expect(steps.at(-1)).toBe("23:45");
    expect(minutesToTime(-15)).toBe("23:45");
    expect(minutesToTime(1440 + 60)).toBe("01:00");
  });

  it("end hints: duration, and +1 day when the end is at or before the start", () => {
    expect(wallMinutesBetween("17:00", "22:00")).toBe(300);
    expect(endTimeHint("17:00", "22:00")).toBe("5h");
    expect(endTimeHint("17:00", "21:30")).toBe("4h 30m");
    expect(endTimeHint("22:00", "06:00")).toBe("8h · +1 day");
    expect(endTimeHint("10:00", "10:00")).toBe("24h · +1 day");
    expect(shortDuration(45)).toBe("45m");
  });
});

describe("planned shifts on screen (lib/plan)", () => {
  const at = (h: number) => Date.UTC(2026, 10, 12, h - 1); // Berlin = UTC+1 in November
  it("an open end reads 'open'; totals with one are estimates", () => {
    expect(planRange({ start: at(17), end: at(21) })).toBe("17:00–21:00");
    expect(planRange({ start: at(17), end: at(21), openEnd: true })).toBe("17:00–open");
    const fixed = plannedTotal([{ start: at(10), end: at(14) }]);
    expect(formatPlannedTotal(fixed)).toBe("4h 0m");
    const est = plannedTotal([
      { start: at(10), end: at(14) },
      { start: at(17), end: at(21), openEnd: true },
    ]);
    expect(est).toEqual({ ms: 8 * 3600_000, estimate: true });
    expect(formatPlannedTotal(est)).toBe("~8h 0m");
  });

  it("planned breaks come off planned hours and read ' · 30m break'", () => {
    const t = plannedTotal([
      { start: at(8), end: at(16), breakMin: 30 },
      { start: at(17), end: at(21) },
    ]);
    expect(formatPlannedTotal(t)).toBe("11h 30m");
    expect(planBreak({ breakMin: 30 })).toBe(" · 30m break");
    expect(planBreak({})).toBe("");
  });

  it("quick picks: the same three at every place", () => {
    expect(quickPicksFor("Gasthaus").map((p) => p.label)).toEqual(["Morning", "Evening", "Break shift"]);
    expect(quickPicksFor(" gasthaus ")[2].parts).toHaveLength(2);
    // One set for every place since 2026-11-17.
    expect(quickPicksFor("Hotel").map((p) => p.label)).toEqual(["Morning", "Evening", "Break shift"]);
  });
});

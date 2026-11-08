import { describe, expect, it } from "vitest";
import {
  DAILY_LIMIT_MS,
  DAILY_WARN_MS,
  dailyLimitNote,
  dayTotalMs,
  dayWords,
  timeWords,
  workedMs,
} from "./worktime";

// Rule 11 (10-hour limit) and rule 9 (forgotten clock-out) as the shared helpers see them.

const H = 3_600_000;
const M = 60_000;
const NOW = Date.UTC(2026, 10, 10, 18, 0);

describe("worked time", () => {
  it("a finished shift counts its real length (never cut at 10h)", () => {
    expect(workedMs({ clockIn: NOW - 11 * H, clockOut: NOW }, NOW)).toBe(11 * H);
  });
  it("a running shift counts up to now", () => {
    expect(workedMs({ clockIn: NOW - 3 * H }, NOW)).toBe(3 * H);
  });
  it("a shift open for more than 12h is a forgotten clock-out and counts 0", () => {
    expect(workedMs({ clockIn: NOW - 12 * H }, NOW)).toBe(12 * H);
    expect(workedMs({ clockIn: NOW - 12 * H - 1 }, NOW)).toBe(0);
  });
  it("a day adds up all its shifts (split days, both places)", () => {
    expect(
      dayTotalMs(
        [
          { clockIn: NOW - 10 * H, clockOut: NOW - 5 * H },
          { clockIn: NOW - 2 * H },
        ],
        NOW,
      ),
    ).toBe(7 * H);
  });
});

describe("10-hour note", () => {
  it("warns from 9h30 and the limit is exactly 10h", () => {
    expect(DAILY_LIMIT_MS).toBe(10 * H);
    expect(DAILY_WARN_MS).toBe(9.5 * H);
  });
  it("under the limit: how much more", () => {
    expect(dailyLimitNote(7 * H)).toBe(
      "Today so far: 7h 0m. You can work 3h 0m more today (10-hour limit).",
    );
  });
  it("exactly 10h is still within the limit", () => {
    expect(dailyLimitNote(10 * H)).toContain("0h 0m more");
  });
  it("over the limit: flagged, manager checks (not cut)", () => {
    expect(dailyLimitNote(10 * H + 20 * M)).toBe(
      "You've already worked 10h 20m today, over the 10-hour limit. Your manager will check it.",
    );
  });
});

describe("night shifts after midnight (rule 3: the day is the start date)", () => {
  // Sat 07.11.2026 21:15 Berlin (UTC+1) → Sun 08.11. 00:22 Berlin.
  const start = Date.UTC(2026, 10, 7, 20, 15);
  const afterMidnight = Date.UTC(2026, 10, 7, 23, 22);
  it("the day is named by its start date, not 'today'", () => {
    expect(dayWords(start, afterMidnight)).toBe("on Sat 07.11.2026");
    expect(dayWords(start, start + 2 * H)).toBe("today");
  });
  it("a time on another day gets its weekday", () => {
    expect(timeWords(start + 2 * H, afterMidnight)).toBe("Sat 23:15");
    expect(timeWords(afterMidnight, afterMidnight)).toBe("00:22");
  });
  it("the worker's note names that day", () => {
    expect(dailyLimitNote(12 * H + 7 * M, "on Sat 07.11.2026")).toBe(
      "You've already worked 12h 7m on Sat 07.11.2026, over the 10-hour limit. Your manager will check it.",
    );
    expect(dailyLimitNote(9 * H + 40 * M, "on Sat 07.11.2026")).toBe(
      "So far on Sat 07.11.2026: 9h 40m. You can work 0h 20m more (10-hour limit).",
    );
  });
});

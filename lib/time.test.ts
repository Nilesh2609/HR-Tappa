import { describe, expect, it } from "vitest";
import {
  formatDateRange,
  addDays,
  berlinDateKey,
  berlinEndToUtc,
  berlinToUtc,
  berlinToUtcOptions,
  berlinWallToUtc,
  daysBetween,
  formatDate,
  formatDuration,
  formatTime,
  isDateKey,
  isRepeatedBerlinTime,
  isTimeString,
  monthRange,
  relativeMonthLabel,
  relativeWeekLabel,
  utcWindowForDates,
  weekDateKeys,
} from "./time";

// Rule 2: store UTC, show Berlin, no manual offset maths. These pin the summer/winter time
// changes of 2026 and 2027, so a "simplification" with a fixed +1/+2 offset can't slip in.
// (Tests run with TZ=UTC, see vitest.config.mts, so the machine's own zone never helps.)

const utc = (iso: string) => Date.parse(iso);

describe("clocks go forward (last Sunday of March)", () => {
  for (const day of ["2026-03-29", "2027-03-28"]) {
    it(`${day}: 02:00–02:59 doesn't exist, the hours around it do`, () => {
      expect(berlinToUtc(day, "02:00")).toBeNull();
      expect(berlinToUtc(day, "02:30")).toBeNull();
      expect(berlinToUtc(day, "02:59")).toBeNull();
      expect(berlinToUtcOptions(day, "02:30")).toEqual([]);
      expect(berlinWallToUtc(day, "02:30")).toBeNull();
      // 01:59 is still winter time (UTC+1), 03:00 already summer time (UTC+2).
      expect(berlinToUtc(day, "01:59")).toBe(utc(`${day}T00:59:00Z`));
      expect(berlinToUtc(day, "03:00")).toBe(utc(`${day}T01:00:00Z`));
      // Only one real minute between 01:59 and 03:00.
      expect(berlinToUtc(day, "03:00")! - berlinToUtc(day, "01:59")!).toBe(60_000);
    });

    it(`${day}: a 22:00–06:00 night across the change is 7h, not 8h`, () => {
      const start = berlinToUtc(addDays(day, -1), "22:00")!;
      const end = berlinToUtc(day, "06:00")!;
      expect(formatDuration(end - start)).toBe("7h 0m");
      expect(berlinDateKey(start)).toBe(addDays(day, -1)); // rule 3: start date
    });
  }
});

describe("clocks go back (last Sunday of October)", () => {
  for (const day of ["2026-10-25", "2027-10-31"]) {
    it(`${day}: 02:00–02:59 happens twice; first = summer time`, () => {
      const [first, second] = berlinToUtcOptions(day, "02:30");
      expect(first).toBe(utc(`${day}T00:30:00Z`)); // UTC+2
      expect(second).toBe(utc(`${day}T01:30:00Z`)); // UTC+1
      expect(berlinToUtcOptions(day, "02:30")).toHaveLength(2);
      expect(isRepeatedBerlinTime(day, "02:30")).toBe(true);
      expect(isRepeatedBerlinTime(day, "03:00")).toBe(false);
      expect(isRepeatedBerlinTime(day, "01:59")).toBe(false);
      // berlinToUtc: second unless asked for the first.
      expect(berlinToUtc(day, "02:30")).toBe(second);
      expect(berlinToUtc(day, "02:30", true)).toBe(first);
      // Both show as 02:30 in Berlin.
      expect(formatTime(first)).toBe("02:30");
      expect(formatTime(second)).toBe("02:30");
    });

    it(`${day}: berlinWallToUtc asks which 02:30 unless told`, () => {
      expect(berlinWallToUtc(day, "02:30")).toBe("repeated");
      expect(berlinWallToUtc(day, "02:30", { first: true })).toBe(
        utc(`${day}T00:30:00Z`),
      );
      expect(berlinWallToUtc(day, "02:30", { first: false })).toBe(
        utc(`${day}T01:30:00Z`),
      );
    });

    it(`${day}: an untouched stored time keeps its seconds and its summer/winter time`, () => {
      // A tap at the second 02:30 (winter time) with seconds.
      const stored = utc(`${day}T01:30:42Z`);
      expect(berlinWallToUtc(day, "02:30", { keep: stored })).toBe(stored);
      // Same for the first one.
      const storedFirst = utc(`${day}T00:30:42Z`);
      expect(berlinWallToUtc(day, "02:30", { keep: storedFirst })).toBe(storedFirst);
      // A changed minute is a new time (no seconds).
      expect(berlinWallToUtc(day, "02:31", { keep: stored })).toBe("repeated");
      expect(berlinWallToUtc(day, "04:00", { keep: stored })).toBe(
        utc(`${day}T03:00:00Z`),
      );
    });

    it(`${day}: a 22:00–06:00 night across the change is 9h`, () => {
      const start = berlinToUtc(addDays(day, -1), "22:00")!;
      const end = berlinToUtc(day, "06:00")!;
      expect(formatDuration(end - start)).toBe("9h 0m");
    });
  }
});

describe("Berlin dates (rule 3)", () => {
  it("a moment belongs to its Berlin date, not its UTC date", () => {
    // 23:30 UTC in winter = 00:30 next day in Berlin.
    expect(berlinDateKey(utc("2026-11-05T23:30:00Z"))).toBe("2026-11-06");
    // 22:30 UTC in summer = 00:30 next day in Berlin.
    expect(berlinDateKey(utc("2026-07-05T22:30:00Z"))).toBe("2026-07-06");
    expect(berlinDateKey(utc("2026-07-05T21:59:00Z"))).toBe("2026-07-05");
    expect(formatDate(utc("2026-11-05T23:30:00Z"))).toBe("06.11.2026");
    expect(formatTime(utc("2026-11-05T23:30:00Z"))).toBe("00:30");
    expect(formatTime(utc("2026-07-05T06:02:00Z"))).toBe("08:02");
  });

  it("utcWindowForDates covers every Berlin moment of the range, on DST days too", () => {
    for (const [from, to] of [
      ["2026-03-29", "2026-03-29"],
      ["2026-10-25", "2026-10-25"],
      ["2027-03-28", "2027-03-28"],
      ["2027-10-31", "2027-10-31"],
      ["2026-11-02", "2026-11-08"],
    ]) {
      const { start, end } = utcWindowForDates(from, to);
      expect(start).toBeLessThanOrEqual(berlinToUtc(from, "00:00")!);
      expect(end).toBeGreaterThan(berlinToUtc(to, "23:59")!);
    }
  });

  it("calendar steps don't drift over a clock change", () => {
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
    expect(addDays("2026-10-26", -1)).toBe("2026-10-25");
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31);
    expect(daysBetween("2026-10-01", "2026-11-01")).toBe(31);
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
  });

  it("weeks run Monday to Sunday", () => {
    expect(weekDateKeys("2026-10-25")).toEqual([
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
      "2026-10-25",
    ]);
    expect(weekDateKeys("2026-11-09")[0]).toBe("2026-11-09");
    expect(weekDateKeys("2027-01-01")[0]).toBe("2026-12-28"); // across the year
  });

  it("month ranges", () => {
    expect(monthRange("2026-02-14")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02-14")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-12-31")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("only real dates and times are accepted", () => {
    expect(isDateKey("2026-11-08")).toBe(true);
    expect(isDateKey("2026-02-30")).toBe(false);
    expect(isDateKey("2026-13-01")).toBe(false);
    expect(isDateKey("")).toBe(false);
    expect(isDateKey("8.11.2026")).toBe(false);
    expect(isTimeString("23:59")).toBe(true);
    expect(isTimeString("24:00")).toBe(false);
    expect(isTimeString("7:00")).toBe(false);
    expect(berlinToUtc("2026-02-30", "08:00")).toBeNull();
    expect(berlinToUtc("2026-11-08", "25:00")).toBeNull();
  });
});

describe("durations", () => {
  it("whole minutes, rounded down, never negative", () => {
    expect(formatDuration(8 * 3_600_000 + 29 * 60_000 + 59_000)).toBe("8h 29m");
    expect(formatDuration(59_999)).toBe("0h 0m");
    expect(formatDuration(-5_000)).toBe("0h 0m");
  });
});

describe("date ranges (dd.MM.yyyy, shared parts once)", () => {
  it("same month", () => {
    expect(formatDateRange("2026-11-09", "2026-11-15")).toBe("9 – 15 Nov 2026");
  });
  it("across months", () => {
    expect(formatDateRange("2026-11-30", "2026-12-06")).toBe("30 Nov – 6 Dec 2026");
  });
  it("across years", () => {
    expect(formatDateRange("2026-12-28", "2027-01-03")).toBe(
      "28 Dec 2026 – 3 Jan 2027",
    );
    expect(formatDateRange("2025-12-29", "2026-01-04")).toBe(
      "29 Dec 2025 – 4 Jan 2026",
    );
  });
  it("one day", () => {
    expect(formatDateRange("2026-11-09", "2026-11-09")).toBe("9 Nov 2026");
  });
});

describe("relative words for the Schedule and Timesheet header", () => {
  it("weeks", () => {
    const w = "2026-11-09";
    expect(relativeWeekLabel(w, w)).toBe("This week");
    expect(relativeWeekLabel(w, "2026-11-16")).toBe("Next week");
    expect(relativeWeekLabel(w, "2026-11-02")).toBe("Last week");
    expect(relativeWeekLabel(w, "2026-11-30")).toBe("In 3 weeks");
    expect(relativeWeekLabel(w, "2026-10-19")).toBe("3 weeks ago");
  });
  it("months, across a year", () => {
    expect(relativeMonthLabel("2026-11-01", "2026-11-01")).toBe("This month");
    expect(relativeMonthLabel("2026-11-01", "2026-12-01")).toBe("Next month");
    expect(relativeMonthLabel("2026-11-01", "2026-10-01")).toBe("Last month");
    expect(relativeMonthLabel("2026-11-01", "2027-01-01")).toBe("In 2 months");
    expect(relativeMonthLabel("2027-01-01", "2026-10-01")).toBe("3 months ago");
  });
});

describe("berlinEndToUtc (clock-out typed on the start date)", () => {
  const start = berlinToUtc("2026-11-10", "22:00")!;
  it("later the same day stays on that date", () => {
    expect(berlinEndToUtc(start, "2026-11-10", "23:30")).toEqual({
      ms: berlinToUtc("2026-11-10", "23:30"),
      date: "2026-11-10",
    });
  });
  it("not after the start means the next day", () => {
    expect(berlinEndToUtc(start, "2026-11-10", "06:00").date).toBe("2026-11-11");
    expect(berlinEndToUtc(start, "2026-11-10", "22:00").date).toBe("2026-11-11");
  });
  it("keeps a stored next-day clock-out exactly (seconds)", () => {
    const keep = berlinToUtc("2026-11-11", "06:00")! + 42_000;
    expect(berlinEndToUtc(start, "2026-11-10", "06:00", { keep }).ms).toBe(keep);
  });
  it("October night: a repeated next-day time asks which one", () => {
    const s = berlinToUtc("2026-10-24", "22:00")!;
    expect(berlinEndToUtc(s, "2026-10-24", "02:30")).toEqual({ ms: "repeated", date: "2026-10-25" });
  });
});

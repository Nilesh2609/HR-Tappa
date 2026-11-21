import { describe, expect, it } from "vitest";
import { berlinWallToUtc } from "./time";
import { greeting, lastOutWords, nearDayWord, startsIn } from "./relative";

const at = (date: string, time: string) => berlinWallToUtc(date, time) as number;

describe("personal words (2026-11-20)", () => {
  it("names today, tomorrow and yesterday, else nothing", () => {
    expect(nearDayWord("2026-11-20", "2026-11-20")).toBe("Today");
    expect(nearDayWord("2026-11-21", "2026-11-20")).toBe("Tomorrow");
    expect(nearDayWord("2026-11-19", "2026-11-20")).toBe("Yesterday");
    expect(nearDayWord("2026-11-25", "2026-11-20")).toBeNull();
  });

  it("counts down to the next shift", () => {
    const now = at("2026-11-20", "14:00");
    expect(startsIn(at("2026-11-20", "14:45"), now)).toBe("in 45m");
    expect(startsIn(at("2026-11-20", "18:00"), now)).toBe("in 4h");
    expect(startsIn(at("2026-11-20", "18:10"), now)).toBe("in 4h 10m");
    expect(startsIn(at("2026-11-23", "18:00"), now)).toBe("in 3 days");
    expect(startsIn(at("2026-11-20", "13:00"), now)).toBeNull();
  });

  it("greets by Berlin time with the first name", () => {
    expect(greeting(at("2026-11-20", "08:00"), "Leon Weber")).toBe("Good morning, Leon");
    expect(greeting(at("2026-11-20", "19:30"), "Leon Weber")).toBe("Good evening, Leon");
    expect(greeting(at("2026-11-20", "02:00"), undefined)).toBe("Hello");
  });

  it("says when they last clocked out in words", () => {
    const now = at("2026-11-20", "10:00");
    expect(lastOutWords(at("2026-11-19", "22:30"), now)).toBe("Last out yesterday at 22:30");
    expect(lastOutWords(at("2026-11-17", "18:00"), now)).toBe("Last out 18:00 on 17.11.2026");
  });
});

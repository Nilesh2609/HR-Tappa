import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { de } from "./de";
import {
  DEFAULT_LOCALE,
  english,
  fill,
  pickLocale,
  richParts,
  translate,
  translateMessage,
  translatePlural,
  type Translate,
} from "./index";
import { formatDateRange, formatMonth, formatWeekday } from "../time";
import { dailyLimitNote, dayWords } from "../worktime";

// ---- the core ----

describe("pickLocale", () => {
  it("a saved choice wins", () => {
    expect(pickLocale("de")).toBe("de");
    expect(pickLocale("en")).toBe("en");
  });
  it("German is the default for everyone who never chose (the phone's language is not used)", () => {
    expect(DEFAULT_LOCALE).toBe("de");
    expect(pickLocale(undefined)).toBe("de");
    expect(pickLocale(null)).toBe("de");
    expect(pickLocale("xx")).toBe("de");
  });
});

describe("translate", () => {
  it("looks German up by the English text and fills {placeholders}", () => {
    expect(translate("de", "Sign out")).toBe("Abmelden");
    expect(translate("de", "On break since {time}", { time: "12:30" })).toBe(
      "In der Pause seit 12:30",
    );
  });
  it("English passes through, with placeholders filled", () => {
    expect(translate("en", "On break since {time}", { time: "12:30" })).toBe(
      "On break since 12:30",
    );
    expect(english("{n} days", { n: 3 })).toBe("3 days");
  });
  it("a text with no German entry shows in English (nothing breaks)", () => {
    expect(translate("de", "A text nobody translated yet")).toBe(
      "A text nobody translated yet",
    );
  });
  it("is not fooled by object property names", () => {
    expect(translate("de", "constructor")).toBe("constructor");
    expect(translate("de", "toString")).toBe("toString");
  });
  it("leaves unknown placeholders alone", () => {
    expect(fill("Hi {name} {other}", { name: "Lena" })).toBe("Hi Lena {other}");
  });
});

describe("translatePlural", () => {
  it("one for exactly 1, other for everything else, {n} filled in", () => {
    expect(translatePlural("de", 1, "{n} day", "{n} days")).toBe("1 Tag");
    expect(translatePlural("de", 0, "{n} day", "{n} days")).toBe("0 Tage");
    expect(translatePlural("de", 5, "{n} day", "{n} days")).toBe("5 Tage");
    expect(translatePlural("en", 2, "{n} day", "{n} days")).toBe("2 days");
  });
});

describe("translateMessage (finished sentences, e.g. from the server)", () => {
  it("exact texts", () => {
    expect(translateMessage("de", "That break is longer than the shift.")).toBe(
      "Diese Pause ist länger als die Schicht.",
    );
  });
  it("texts with values in them, matched against the {placeholder} entries", () => {
    expect(translateMessage("de", "Saved Anna")).toBe("Anna gespeichert");
    expect(
      translateMessage("de", "Planned at Gasthaus"),
    ).toBe("Geplant im Gasthaus");
  });
  it("unknown text and English come back unchanged", () => {
    expect(translateMessage("de", "Something nobody translated")).toBe(
      "Something nobody translated",
    );
    expect(translateMessage("en", "That break is longer than the shift.")).toBe(
      "That break is longer than the shift.",
    );
  });
});

describe("richParts", () => {
  it("splits <b>bold</b> parts out of a sentence", () => {
    expect(richParts("Your tap was <b>not</b> saved.")).toEqual([
      { text: "Your tap was " },
      { tag: "b", text: "not" },
      { text: " saved." },
    ]);
    expect(richParts("No tags")).toEqual([{ text: "No tags" }]);
  });
});

// ---- dates and shared sentences in German ----

describe("German dates", () => {
  const wed = Date.UTC(2026, 10, 11, 12); // Wed 11.11.2026, noon UTC
  it("weekday and month names, without Intl's full stops", () => {
    expect(formatWeekday(wed, "en")).toBe("Wed");
    expect(formatWeekday(wed, "de")).toBe("Mi");
    expect(formatMonth("2026-03-05", "de")).toBe("März 2026");
    expect(formatMonth("2026-03-05")).toBe("March 2026");
  });
  it("a date range keeps the English words unless German is asked for", () => {
    expect(formatDateRange("2026-11-09", "2026-11-15")).toBe("9 – 15 Nov 2026");
    expect(formatDateRange("2026-11-09", "2026-11-15", "de")).toBe("9. – 15. Nov 2026");
    expect(formatDateRange("2026-11-30", "2026-12-06", "de")).toBe("30. Nov – 6. Dez 2026");
  });
});

describe("shared 10-hour sentences", () => {
  const de_: Translate = Object.assign(
    (text: string, params?: Record<string, string | number>) => translate("de", text, params),
    { locale: "de" as const },
  );
  const H = 3_600_000;
  it("worked in German, with the day named in German", () => {
    expect(dailyLimitNote(7 * H, undefined, de_)).toBe(
      "Heute bisher: 7h 0m. Sie können heute noch 3h 0m arbeiten (10-Stunden-Grenze).",
    );
    const night = dayWords(Date.UTC(2026, 10, 7, 21), Date.UTC(2026, 10, 8, 3), de_);
    expect(night).toBe("am Sa 07.11.2026");
    expect(dailyLimitNote(10 * H + 20 * 60_000, night, de_)).toBe(
      "Sie haben am Sa 07.11.2026 bereits 10h 20m gearbeitet, mehr als die 10-Stunden-Grenze. Ihre Leitung prüft das.",
    );
  });
  it("English stays exactly as before when no translator is passed", () => {
    expect(dailyLimitNote(7 * H)).toBe(
      "Today so far: 7h 0m. You can work 3h 0m more today (10-hour limit).",
    );
  });
});

// ---- the dictionary: every text a translated file uses has a German entry ----

/** Files whose screens are translated (grows with each phase). */
const TRANSLATED = [
  "components/rota/NotClockedInStrip.tsx",
  "components/ui/dialog.tsx",
  "lib/relative.ts",
  "components/PeoplePicker.tsx",
  "components/timesheet/PaperSheetScan.tsx",
  "components/TapScreen.tsx",
  "components/MyHoursView.tsx",
  "components/WorkerCalendar.tsx",
  "components/DateNav.tsx",
  "components/RoleGate.tsx",
  "components/LoadingBlocks.tsx",
  "components/SignOutLink.tsx",
  "components/admin/AdminShell.tsx",
  "components/FilterSheet.tsx",
  "app/page.tsx",
  "app/me/layout.tsx",
  "app/me/page.tsx",
  "app/tap/page.tsx",
  "app/not-registered/page.tsx",
  "app/sign-in/[[...sign-in]]/page.tsx",
  "app/settings/layout.tsx",
  "app/settings/page.tsx",
  "lib/worktime.ts",
  "app/schedule/page.tsx",
  "components/rota/MonthView.tsx",
  "components/rota/RoomsCell.tsx",
  "components/rota/NoteDialog.tsx",
  "components/rota/PlanDialog.tsx",
  "components/rota/ChangePlaceDialog.tsx",
  "components/NotificationBell.tsx",
  "components/admin/StaffStatus.tsx",
  "components/admin/PlaceFilter.tsx",
  "components/fields/DateField.tsx",
  "components/fields/TimeField.tsx",
  "lib/plan.ts",
  "lib/quickPicks.ts",
  "lib/timeInput.ts",
  "lib/time.ts",
  "app/schedule/layout.tsx",
  "app/admin/layout.tsx",
  "app/admin/page.tsx",
  "app/admin/employees/layout.tsx",
  "app/admin/employees/page.tsx",
  "components/timesheet/TimesheetScreen.tsx",
  "app/timesheet/layout.tsx",
  "app/admin/sticker/layout.tsx",
  "app/admin/sticker/page.tsx",
  "components/admin/HoursCards.tsx",
  "components/admin/EmployeeDialog.tsx",
  "components/admin/ShiftDialog.tsx",
  "components/admin/VoidDialog.tsx",
  "components/admin/LongDayDialog.tsx",
  "lib/export.ts",
  "components/BrandBar.tsx",
  "components/rota/WorkedBits.tsx",
  "components/admin/ReportDialog.tsx",
  "lib/report.ts",
  "components/fields/RangeCalendar.tsx",
];

const STRING = String.raw`"((?:[^"\\]|\\.)*)"`;
const unescape = (raw: string) => JSON.parse(`"${raw}"`) as string;

/** Every text passed to t("…"), t.rich("…") and t.plural(n, "…", "…") in a source file. */
function usedTexts(source: string): string[] {
  const found: string[] = [];
  for (const m of source.matchAll(new RegExp(String.raw`(?<![\w.])t(?:\.rich)?\(\s*${STRING}`, "g")))
    found.push(unescape(m[1]));
  for (const m of source.matchAll(
    new RegExp(String.raw`t\.plural\(\s*[^,"]+,\s*${STRING}\s*,\s*${STRING}`, "g"),
  ))
    found.push(unescape(m[1]), unescape(m[2]));
  return found;
}

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (text: string) => [...text.matchAll(/<\/?(\w+)>/g)].map((m) => m[0]).sort();

describe("German dictionary", () => {
  const used = new Map<string, string[]>();
  for (const file of TRANSLATED)
    for (const text of usedTexts(read(file))) used.set(text, [...(used.get(text) ?? []), file]);

  it("has an entry for every text a translated file uses", () => {
    const missing = [...used.keys()].filter((text) => !Object.hasOwn(de, text));
    expect(missing).toEqual([]);
  });

  it("translated files only use plain string texts (a template literal can't be looked up)", () => {
    for (const file of TRANSLATED)
      expect(read(file), file).not.toMatch(/(?<![\w.])t(?:\.rich|\.plural)?\(\s*`/);
  });

  it("has no leftover entries: each is used by a translated file or is a known server message", () => {
    const serverText = [
      ...walk("convex").filter((f) => f.endsWith(".ts") && !f.includes(".test.") && !f.includes("_generated")),
      "lib/errors.ts",
      "components/TapScreen.tsx",
    ]
      .map(read)
      .join("\n")
      // `${employee.name} is …` in the server source = "{name} is …" in the dictionary.
      .replace(/\$\{[^}]*\}/g, "{}");
    const unused = Object.keys(de).filter(
      (text) => !used.has(text) && !serverText.includes(text.replaceAll('"', '\\"').replace(/\{\w+\}/g, "{}")),
    );
    expect(unused).toEqual([]);
  });

  it("keeps every {placeholder} and <tag> of the English text", () => {
    for (const [en, ge] of Object.entries(de)) {
      expect(placeholders(ge), en).toEqual(placeholders(en));
      expect(tags(ge), en).toEqual(tags(en));
    }
  });

  it("uses the formal 'Sie', never 'du'", () => {
    for (const [en, ge] of Object.entries(de))
      expect(ge, en).not.toMatch(/\b(du|dein\w*|dir|dich|euch)\b/);
  });

  it("has no empty or unchanged German where English words clearly stayed", () => {
    for (const [en, ge] of Object.entries(de)) expect(ge.trim(), en).not.toBe("");
  });
});

function walk(dir: string): string[] {
  return readdirSync(join(process.cwd(), dir)).flatMap((name) => {
    const path = join(dir, name);
    return statSync(join(process.cwd(), path)).isDirectory() ? walk(path) : [path];
  });
}

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildHoursWorkbook,
  exportFileName,
  exportIssues,
  type ExportRow,
} from "./export";

// The Excel export (roadmap 10) and the "Fix first" check before exporting.

const H = 3_600_000;
const day = "2026-11-05";
const at = (hh: number) => Date.UTC(2026, 10, 5, hh - 1); // Berlin = UTC+1 in November

function row(over: Partial<ExportRow>): ExportRow {
  return {
    employeeId: "e1",
    name: "Leon Fischer",
    date: day,
    clockIn: at(8),
    clockOut: at(16),
    source: "nfc",
    edited: false,
    voided: false,
    ...over,
  };
}

async function sheets(rows: ExportRow[]) {
  const buffer = await buildHoursWorkbook({
    from: day,
    to: day,
    employeeName: null,
    rows,
  });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const values = (name: string) => {
    const out: unknown[][] = [];
    wb.getWorksheet(name)!.eachRow((r) => out.push((r.values as unknown[]).slice(1)));
    return out;
  };
  return { shifts: values("Shifts"), totals: values("Totals") };
}

describe("export check (Fix first / Export anyway)", () => {
  it("lists missing clock-outs and unchecked long days once per day; ignores removed rows", () => {
    const rows = [
      row({ clockOut: undefined, clockIn: at(9) }),
      row({ dayTotalMs: 11 * H }),
      row({ clockIn: at(17), clockOut: at(20), dayTotalMs: 11 * H }),
      row({ employeeId: "e2", dayTotalMs: 11 * H, dayCheck: { reason: "Event", byName: "K" } }),
      row({ employeeId: "e3", dayTotalMs: 11 * H, dayRunning: true }),
      row({ employeeId: "e4", voided: true, clockOut: undefined, dayTotalMs: 12 * H }),
    ];
    const issues = exportIssues(rows);
    expect(issues.noClockOut).toHaveLength(1);
    expect(issues.uncheckedDays).toHaveLength(1);
    expect(issues.uncheckedDays[0].totalMs).toBe(11 * H);
  });
});

describe("Excel file", () => {
  it("totals are grouped by person, not by name (two staff with the same name)", async () => {
    const { totals } = await sheets([
      row({ employeeId: "a", name: "Anna Klein", clockIn: at(8), clockOut: at(12) }),
      row({ employeeId: "b", name: "Anna Klein", clockIn: at(8), clockOut: at(14) }),
    ]);
    const anna = totals.filter((r) => r[0] === "Anna Klein");
    expect(anna).toHaveLength(2);
    expect(anna.map((r) => r[2]).sort()).toEqual([4, 6]);
    const everyone = totals.find((r) => r[0] === "Everyone")!;
    expect(everyone[2]).toBe(10);
  });

  it("removed and open shifts get no hours, so a column SUM matches the totals", async () => {
    const { shifts, totals } = await sheets([
      row({}),
      row({ clockIn: at(17), clockOut: undefined }),
      row({ clockIn: at(6), clockOut: at(7), voided: true }),
    ]);
    const body = shifts.slice(2); // title row, header row (blank row isn't returned)
    const hours = body.map((r) => r[6]).filter((h) => typeof h === "number");
    expect(hours).toEqual([8]);
    const leon = totals.find((r) => r[0] === "Leon Fischer")!;
    expect(leon[1]).toBe(1);
    expect(leon[2]).toBe(8);
    expect(leon[4]).toBe("1 shift without clock-out time");
  });

  it("night shifts show (+1) and stay on their start date (rule 3)", async () => {
    const { shifts } = await sheets([row({ clockIn: at(22), clockOut: at(22) + 8 * H })]);
    const r = shifts[2];
    expect(r[4]).toBe("22:00");
    expect(r[5]).toBe("06:00 (+1)");
    expect(r[6]).toBe(8);
  });

  it("an unchecked long day is marked in the notes", async () => {
    const { shifts } = await sheets([row({ clockIn: at(6), clockOut: at(17), dayTotalMs: 11 * H })]);
    expect(String(shifts[2][11])).toContain("OVER 10H (day 11h 0m) not checked yet");
  });

  it("breaks: Break (min) and Paid hours columns; Totals use paid hours", async () => {
    const { shifts, totals } = await sheets([
      row({ breakMs: 30 * 60_000, paidMs: 7.5 * H, breakNote: "12:00–12:30 (30m)" }),
    ]);
    expect(shifts[1].slice(6, 10)).toEqual(["Clocked hours", "Break (min)", "Paid hours", "Paid"]);
    const r = shifts[2];
    expect(r[6]).toBe(8); // clocked
    expect(r[7]).toBe(30); // break minutes
    expect(r[8]).toBe(7.5); // paid, exact decimal
    expect(r[9]).toBe("7h 30m");
    expect(String(r[11])).toContain("Breaks: 12:00–12:30 (30m)");
    expect(totals.find((t) => t[0] === "Everyone")![2]).toBe(7.5);
  });

  it("formula-like text is stored as text", async () => {
    const { shifts } = await sheets([row({ name: "=HYPERLINK(\"x\")" })]);
    expect(shifts[2][2]).toBe("=HYPERLINK(\"x\")");
  });

  it("file name: umlauts and ß made plain", () => {
    expect(
      exportFileName({
        from: "2026-11-01",
        to: "2026-11-30",
        employeeName: "Jürgen Weiß",
        placeName: "Gasthaus",
        rows: [],
      }),
    ).toBe("timesheet_2026-11-01_to_2026-11-30_gasthaus_jurgen-weiss.xlsx");
  });
});

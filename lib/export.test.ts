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

async function sheet(rows: ExportRow[]) {
  const buffer = await buildHoursWorkbook({ from: day, to: day, employeeName: null, rows });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const out: unknown[][] = [];
  wb.worksheets[0].eachRow((r) => out.push((r.values as unknown[]).slice(1)));
  return { names: wb.worksheets.map((w) => w.name), rows: out };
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

describe("Excel file (one simple sheet, 2026-11-17)", () => {
  it("one sheet: Date, In, Out, Break, Place, then the total time worked", async () => {
    const { names, rows } = await sheet([
      row({ breakMs: 30 * 60_000, paidMs: 7.5 * H, locationName: "Gasthaus" }),
      row({ clockIn: at(17), clockOut: at(20), locationName: "Hotel" }),
    ]);
    expect(names).toEqual(["Timesheet"]);
    expect(rows[0]).toEqual(["Date", "In", "Out", "Break", "Place"]);
    expect(rows[1].slice(1)).toEqual(["08:00", "16:00", "0h 30m", "Gasthaus"]);
    expect(rows[2].slice(1)).toEqual(["17:00", "20:00", "0h 0m", "Hotel"]);
    // The blank row isn't returned by eachRow; the last row is the total (7h 30m + 3h).
    expect(rows[rows.length - 1]).toEqual(["Total time worked", "10h 30m"]);
  });

  it("removed shifts are left out; an open shift is listed but not counted", async () => {
    const { rows } = await sheet([
      row({}),
      row({ clockIn: at(17), clockOut: undefined }),
      row({ clockIn: at(6), clockOut: at(7), voided: true }),
    ]);
    expect(rows).toHaveLength(4); // header, 2 shifts, total
    expect(rows[2].slice(1, 3)).toEqual(["17:00", ""]);
    expect(rows[3]).toEqual(["Total time worked", "8h 0m"]);
  });

  it("night shifts show (+1) and stay on their start date (rule 3)", async () => {
    const { rows } = await sheet([row({ clockIn: at(22), clockOut: at(22) + 8 * H })]);
    expect(rows[1].slice(1, 3)).toEqual(["22:00", "06:00 (+1)"]);
  });

  it("more than one person: a Name column comes first", async () => {
    const { rows } = await sheet([
      row({ employeeId: "a", name: "Anna Klein" }),
      row({ employeeId: "b", name: "=HYPERLINK(\"x\")" }),
    ]);
    expect(rows[0]).toEqual(["Name", "Date", "In", "Out", "Break", "Place"]);
    expect(rows[2][0]).toBe("=HYPERLINK(\"x\")"); // formula-like text stays text
    expect(rows[rows.length - 1]).toEqual(["", "Total time worked", "16h 0m"]);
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

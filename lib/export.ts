// Builds the .xlsx export of the Timesheet page (roadmap step 10). Runs in the admin's
// browser; exceljs is loaded only when they click Export, so the page stays light.

import {
  berlinDateKey,
  formatDuration,
  formatTime,
} from "@/lib/time";
import { DAILY_LIMIT_MS } from "@/lib/worktime";
import { english, type Translate } from "@/lib/i18n";

export type ExportRow = {
  employeeId: string; // groups totals by person (two staff can share a name)
  name: string;
  locationName?: string; // where the shift was tapped (or chosen, for manual shifts)
  date: string; // Berlin start date "YYYY-MM-DD" (rule 3)
  clockIn: number;
  clockOut?: number;
  source: "nfc" | "manual";
  edited: boolean;
  editReason?: string;
  editedByName?: string;
  originalClockIn?: number;
  originalClockOut?: number;
  voided: boolean;
  dayTotalMs?: number; // the whole day of this person, for the 10-hour flag
  dayRunning?: boolean; // a shift of that day is still running, so it can't be checked yet
  dayCheck?: { reason: string; byName: string };
  // Every admin change, oldest first, as readable lines (see HoursCards `historyLines`).
  historyLines?: string[];
  // Breaks (ArbZG §4, lib/breaks.ts): all break time taken off (tapped, declared, legal
  // minimum) and the paid time left. Missing = no breaks (paid = clocked time).
  breakMs?: number;
  paidMs?: number;
  breakNote?: string; // "12:30–12:45 (15m) · declared 30m · legal minimum +15m"
};

/** Paid time of a finished shift: clocked time minus breaks. */
function paidOf(r: ExportRow): number {
  return r.paidMs ?? r.clockOut! - r.clockIn;
}

export type ExportInput = {
  from: string;
  to: string;
  employeeName: string | null; // null = all employees
  placeName?: string | null; // null/undefined = all places
  rows: ExportRow[];
  t?: Translate; // the admin's language (default English)
};


/** Excel date cell for a Berlin calendar date (Excel dates have no time zone). */
function excelDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * What would make the file wrong for the accountant: shifts without a clock-out time (their
 * hours are missing) and days over 10 hours nobody has checked yet. Voided rows are ignored.
 * The Hours page asks before exporting when there are any.
 */
export function exportIssues<R extends ExportRow>(
  rows: R[],
): {
  noClockOut: R[];
  /** One row per unchecked day (`row` = one of that day's shifts, to open the check). */
  uncheckedDays: { row: R; totalMs: number }[];
} {
  const live = rows.filter((r) => !r.voided);
  const days = new Map<string, { row: R; totalMs: number }>();
  for (const r of live) {
    // A day still running can't be checked yet (its shift is listed as "no clock-out").
    if ((r.dayTotalMs ?? 0) > DAILY_LIMIT_MS && !r.dayCheck && !r.dayRunning)
      days.set(`${r.employeeId}|${r.date}`, { row: r, totalMs: r.dayTotalMs! });
  }
  return {
    noClockOut: live.filter((r) => r.clockOut === undefined),
    uncheckedDays: [...days.values()],
  };
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD") // "ö" → "o" + accent mark…
    .replace(/[\u0300-\u036f]/g, "") // …then drop the accent marks
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function exportFileName(input: ExportInput): string {
  const t = input.t ?? english;
  const who = input.employeeName ? `_${slug(input.employeeName)}` : "";
  const where = input.placeName ? `_${slug(input.placeName)}` : "";
  return `${t("timesheet")}_${input.from}_${t("to")}_${input.to}${where}${who}.xlsx`;
}

/** Creates the workbook: a "Shifts" sheet (one row per shift) and a "Totals" sheet. */
export async function buildHoursWorkbook(
  input: ExportInput,
): Promise<ArrayBuffer> {
  // One plain sheet (Nilesh 2026-11-17): Date, In, Out, Break, Place, one row per shift,
  // and at the end one cell with the total time worked in the period. A Name column is added
  // only when the file holds more than one person. Removed shifts are left out; a shift
  // without a clock-out time is listed but not counted.
  const t = input.t ?? english;
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "HR-Tappa";
  wb.created = new Date();

  const rows = input.rows.filter((r) => !r.voided);
  const multi = new Set(rows.map((r) => r.employeeId)).size > 1;
  const sheet = wb.addWorksheet(t("Timesheet"), {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [
    ...(multi ? [{ key: "name", width: 24 }] : []),
    { key: "date", width: 12 },
    { key: "in", width: 9 },
    { key: "out", width: 11 },
    { key: "break", width: 10 },
    { key: "place", width: 14 },
  ];
  sheet.addRow([
    ...(multi ? [t("Name")] : []),
    t("Date"),
    t("In"),
    t("Out"),
    t("Break"),
    t("Place"),
  ]).font = { bold: true };

  let totalMs = 0;
  for (const r of rows) {
    const closed = r.clockOut !== undefined;
    const nextDay = closed && berlinDateKey(r.clockOut!) !== r.date;
    if (closed) totalMs += paidOf(r);
    const row = sheet.addRow({
      ...(multi ? { name: r.name } : {}),
      date: excelDate(r.date),
      in: formatTime(r.clockIn),
      out: closed ? `${formatTime(r.clockOut!)}${nextDay ? " (+1)" : ""}` : "",
      // All break time taken off (tapped, declared and the legal minimum), as on the page.
      break: closed ? formatDuration(r.breakMs ?? 0) : "",
      place: r.locationName ?? "",
    });
    row.getCell("date").numFmt = "dd.mm.yyyy";
  }

  // The total: paid time (breaks taken off) of every finished shift in the period.
  sheet.addRow([]);
  const total = sheet.addRow([
    ...(multi ? [""] : []),
    t("Total time worked"),
    formatDuration(totalMs),
  ]);
  total.font = { bold: true };

  return await wb.xlsx.writeBuffer();
}

/** Builds the file and makes the browser download it. */
export async function downloadHoursXlsx(input: ExportInput): Promise<void> {
  const buffer = await buildHoursWorkbook(input);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = exportFileName(input);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

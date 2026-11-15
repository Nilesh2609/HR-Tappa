// Builds the .xlsx export of the Timesheet page (roadmap step 10). Runs in the admin's
// browser; exceljs is loaded only when they click Export, so the page stays light.

import {
  berlinDateKey,
  formatDateKey,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { DAILY_LIMIT_MS } from "@/lib/worktime";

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
};

const HOUR = 3_600_000;

/** Excel date cell for a Berlin calendar date (Excel dates have no time zone). */
function excelDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Decimal hours, e.g. 8h 30m → 8.5 (what payroll spreadsheets expect). Stored exactly and only
 * *shown* with 2 decimals, so an Excel SUM of the column matches the totals to the minute.
 */
function decimalHours(ms: number): number {
  return ms / HOUR;
}

function notes(r: ExportRow): string {
  const parts: string[] = [];
  if (r.voided) parts.push("REMOVED, not counted");
  if (r.clockOut === undefined && !r.voided)
    parts.push("NO CLOCK-OUT TIME, not counted");
  if (!r.voided && (r.dayTotalMs ?? 0) > DAILY_LIMIT_MS)
    parts.push(
      `OVER 10H (day ${formatDuration(r.dayTotalMs!)}${r.dayRunning ? " so far" : ""}) ${
        r.dayRunning
          ? "still clocked in"
          : r.dayCheck
            ? `confirmed: ${r.dayCheck.reason} (${r.dayCheck.byName})`
            : "not checked yet"
      }`,
    );
  if (r.breakNote) parts.push(`Breaks: ${r.breakNote}`);
  if (r.editReason) parts.push(`Reason: ${r.editReason}`);
  if (r.editedByName) parts.push(`by ${r.editedByName}`);
  if (
    r.originalClockIn !== undefined &&
    (r.originalClockIn !== r.clockIn || r.originalClockOut !== r.clockOut)
  ) {
    const day =
      berlinDateKey(r.originalClockIn) !== r.date
        ? `${formatDateKey(berlinDateKey(r.originalClockIn))} `
        : "";
    const was = `${day}${formatTime(r.originalClockIn)}–${
      r.originalClockOut !== undefined ? formatTime(r.originalClockOut) : "no clock-out"
    }`;
    parts.push(`was ${was}`);
  }
  if ((r.historyLines?.length ?? 0) > 1)
    parts.push(`All changes: ${r.historyLines!.join("; ")}`);
  return parts.join(" · ");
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
  const who = input.employeeName ? `_${slug(input.employeeName)}` : "";
  const where = input.placeName ? `_${slug(input.placeName)}` : "";
  return `timesheet_${input.from}_to_${input.to}${where}${who}.xlsx`;
}

/** Creates the workbook: a "Shifts" sheet (one row per shift) and a "Totals" sheet. */
export async function buildHoursWorkbook(
  input: ExportInput,
): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "HR-Tappa";
  wb.created = new Date();

  const range = `${formatDateKey(input.from)} – ${formatDateKey(input.to)}`;
  const who = [input.placeName, input.employeeName ?? "Everyone"]
    .filter(Boolean)
    .join(" · ");

  // ---- Shifts ----
  const shifts = wb.addWorksheet("Shifts", {
    views: [{ state: "frozen", ySplit: 3 }],
  });
  shifts.addRow([
    `HR-Tappa hours · ${range} · ${who} · times in Berlin time`,
  ]).font = {
    bold: true,
  };
  shifts.addRow([]);
  shifts.columns = [
    { key: "date", width: 12 },
    { key: "day", width: 6 },
    { key: "name", width: 24 },
    { key: "place", width: 12 },
    { key: "in", width: 8 },
    { key: "out", width: 10 },
    { key: "clocked", width: 9 },
    { key: "break", width: 9 },
    { key: "hours", width: 9 },
    { key: "duration", width: 10 },
    { key: "source", width: 13 },
    { key: "notes", width: 60 },
  ];
  const header = shifts.addRow([
    "Date",
    "Day",
    "Person",
    "Place",
    "In",
    "Out",
    "Clocked hours",
    "Break (min)",
    "Paid hours",
    "Paid",
    "How",
    "Notes",
  ]);
  header.font = { bold: true };

  for (const r of input.rows) {
    const closed = r.clockOut !== undefined;
    const nextDay = closed && berlinDateKey(r.clockOut!) !== r.date;
    const counted = closed && !r.voided;
    const row = shifts.addRow({
      date: excelDate(r.date),
      day: formatWeekday(r.clockIn),
      name: r.name,
      place: r.locationName ?? "",
      in: formatTime(r.clockIn),
      out: closed ? `${formatTime(r.clockOut!)}${nextDay ? " (+1)" : ""}` : "",
      // Voided and open shifts get no hours, so a SUM over this column matches the totals.
      clocked: counted ? decimalHours(r.clockOut! - r.clockIn) : null,
      break: counted ? Math.round((r.breakMs ?? 0) / 60_000) : null,
      // Paid hours: breaks (tapped, declared, legal minimum) taken off, stored exactly.
      hours: counted ? decimalHours(paidOf(r)) : null,
      duration: counted ? formatDuration(paidOf(r)) : "",
      source: r.source === "manual" ? "Added by hand" : "Tapped",
      notes: notes(r),
    });
    row.getCell("date").numFmt = "dd.mm.yyyy";
    row.getCell("hours").numFmt = "0.00";
    row.getCell("clocked").numFmt = "0.00";
    if (r.voided) row.font = { strike: true, color: { argb: "FF808080" } };
  }

  // ---- Totals ----
  // Everyone with a shift is listed, also someone whose only shift has no clock-out yet
  // (0 hours + a note), so nobody silently drops out of the file.
  // Grouped by person (not name), so two staff with the same name get separate rows.
  const totals = new Map<
    string,
    { name: string; ms: number; shifts: number; open: number }
  >();
  for (const r of input.rows) {
    if (r.voided) continue;
    const t = totals.get(r.employeeId) ?? {
      name: r.name,
      ms: 0,
      shifts: 0,
      open: 0,
    };
    if (r.clockOut === undefined) t.open += 1;
    else {
      t.ms += paidOf(r);
      t.shifts += 1;
    }
    totals.set(r.employeeId, t);
  }
  const sheet = wb.addWorksheet("Totals");
  sheet.addRow([`Totals · ${range} · ${who}`]).font = { bold: true };
  sheet.addRow([
    "Paid hours of finished worked shifts: breaks (tapped, declared and the legal minimum) are taken off. Removed shifts and shifts without a clock-out time are not counted.",
  ]);
  sheet.addRow([]);
  sheet.columns = [
    { key: "name", width: 24 },
    { key: "shifts", width: 8 },
    { key: "hours", width: 9 },
    { key: "duration", width: 11 },
    { key: "missing", width: 34 },
  ];
  sheet.addRow(["Person", "Shifts", "Paid hours", "Paid", "Not counted"]).font = {
    bold: true,
  };
  let allMs = 0;
  let allShifts = 0;
  for (const t of [...totals.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    sheet
      .addRow([
        t.name,
        t.shifts,
        decimalHours(t.ms),
        formatDuration(t.ms),
        t.open > 0
          ? `${t.open} ${t.open === 1 ? "shift" : "shifts"} without clock-out time`
          : "",
      ])
      .getCell(3).numFmt = "0.00";
    allMs += t.ms;
    allShifts += t.shifts;
  }
  const total = sheet.addRow([
    "Everyone",
    allShifts,
    decimalHours(allMs),
    formatDuration(allMs),
  ]);
  total.font = { bold: true };
  total.getCell(3).numFmt = "0.00";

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

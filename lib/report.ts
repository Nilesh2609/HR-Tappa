// Builds the "Download report" Excel file of the dashboard: one timeline of everything that
// happened between two days, plus an overview per person. Runs in the admin's browser; exceljs
// is loaded only on click (as in lib/export.ts).

import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { english, type Translate } from "@/lib/i18n";
import { formatDateKey, formatDuration, formatTime, formatWeekday, berlinDateKey } from "@/lib/time";

export type ReportData = FunctionReturnType<typeof api.report.activity>;
type ReportEvent = ReportData["events"][number];

/** One timeline line in words (the person's typed reasons stay as typed). */
export function eventText(e: ReportEvent, t: Translate): string {
  const reason = e.reason ?? "";
  switch (e.kind) {
    case "planned":
      return e.openEnd
        ? t("Planned shift to open end (about {end})", { end: formatTime(e.end ?? e.at) })
        : t("Planned shift until {end}", { end: formatTime(e.end ?? e.at) });
    case "clock_in":
      return e.manual ? t("Clock-in added by hand") : t("Clocked in");
    case "clock_out":
      return e.manual ? t("Clock-out added by hand") : t("Clocked out");
    case "break_start":
      return t("Break started");
    case "break_end":
      return t("Break ended");
    case "added":
      return t("Shift added by {by}: “{reason}”", { by: e.by ?? "", reason });
    case "edited":
      return t("Shift changed by {by}: “{reason}”", { by: e.by ?? "", reason });
    case "removed":
      return t("Shift removed by {by}: “{reason}”", { by: e.by ?? "", reason });
    case "missed":
      return t("Planned shift missed: nobody clocked in");
    case "not_coming":
      return t("Marked not coming by {by}: “{reason}”", { by: e.by ?? "", reason });
    case "over_10h":
      return e.confirmed
        ? t("Day over 10 hours ({duration}), checked by {by}: “{reason}”", {
            duration: formatDuration(e.durationMs ?? 0),
            by: e.by ?? "",
            reason,
          })
        : t("Day over 10 hours ({duration}), not checked yet", {
            duration: formatDuration(e.durationMs ?? 0),
          });
    case "no_clock_out":
      return t("Forgot to clock out");
  }
}

/** Things that need a person's attention show first in the "Flag" column. */
const FLAGS = new Set(["missed", "over_10h", "no_clock_out", "not_coming"]);

export function reportFileName(from: string, to: string, t: Translate = english): string {
  return `${t("report")}_${from}_${t("to")}_${to}.xlsx`;
}

export async function downloadReportXlsx(input: {
  from: string;
  to: string;
  data: ReportData;
  t?: Translate;
}): Promise<void> {
  const t = input.t ?? english;
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "HR-Tappa";
  wb.created = new Date();
  const range = `${formatDateKey(input.from)} – ${formatDateKey(input.to)}`;

  // ---- Timeline ----
  const sheet = wb.addWorksheet(t("Timeline"), { views: [{ state: "frozen", ySplit: 3 }] });
  sheet.addRow([t("Report · {range} · times in Berlin time", { range })]).font = { bold: true };
  sheet.addRow([]);
  sheet.columns = [
    { key: "date", width: 12 },
    { key: "day", width: 6 },
    { key: "time", width: 8 },
    { key: "person", width: 24 },
    { key: "place", width: 12 },
    { key: "what", width: 70 },
    { key: "flag", width: 12 },
  ];
  sheet.addRow([t("Date"), t("Day"), t("Time"), t("Person"), t("Place"), t("What happened"), t("Flag")]).font = { bold: true };
  for (const e of input.data.events) {
    const row = sheet.addRow({
      date: berlinDateKey(e.at),
      day: formatWeekday(e.at, t.locale),
      time: formatTime(e.at),
      person: e.name,
      place: e.place ?? "",
      what: eventText(e, t),
      flag: FLAGS.has(e.kind) ? t("CHECK") : "",
    });
    if (FLAGS.has(e.kind)) row.font = { bold: true, color: { argb: "FF720B03" } };
  }

  // ---- Overview per person ----
  const over = wb.addWorksheet(t("Overview"));
  over.addRow([t("Overview · {range}", { range })]).font = { bold: true };
  over.addRow([]);
  over.columns = [
    { key: "name", width: 24 },
    { key: "planned", width: 10 },
    { key: "worked", width: 10 },
    { key: "missed", width: 10 },
    { key: "notComing", width: 12 },
    { key: "over10", width: 12 },
    { key: "hours", width: 12 },
  ];
  over.addRow([
    t("Person"),
    t("Planned shifts"),
    t("Worked shifts"),
    t("Missed"),
    t("Not coming"),
    t("Days over 10h"),
    t("Paid hours"),
  ]).font = { bold: true };
  for (const p of input.data.people) {
    const r = over.addRow({ ...p, hours: p.paidMs / 3_600_000 });
    r.getCell("hours").numFmt = "0.00";
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = reportFileName(input.from, input.to, t);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

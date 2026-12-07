"use client";

import { useT } from "@/components/LanguageProvider";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { useState, type MouseEvent, type ReactNode } from "react";
import { ChevronDown, ClipboardCheck, Pencil, Trash2 } from "lucide-react";
import { StateTag } from "@/components/StateTag";
import { english, type Translate } from "@/lib/i18n";
import { tappedInFor } from "@/convex/lib/planTaps";
import { Button } from "@/components/ui/button";
import { RowAction } from "@/components/admin/RowAction";
import { PlaceTags } from "@/components/admin/StaffStatus";
import {
  berlinDateKey,
  formatDateKey,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { DAILY_LIMIT_MS } from "@/lib/worktime";
import {
  dayBreakdown,
  minutes,
  shiftBreakdown,
  type ShiftBreakdown,
} from "@/lib/breaks";

type ListRow = FunctionReturnType<typeof api.shifts.list>["rows"][number];

/** A planned shift of the range (Timesheet "Planned" column). */
export type PlanRow = FunctionReturnType<typeof api.rota.plannedRange>[number];

/** "09:00–17:00", or "09:00–open" when the end isn't fixed. */
export function planTimes(p: Pick<PlanRow, "start" | "end" | "openEnd">, t: Translate = english): string {
  return `${formatTime(p.start)}–${p.openEnd ? t("open") : formatTime(p.end)}`;
}

/** A planned shift nobody worked (yet): marked not coming, missed (start long past), or still ahead. */
export function planState(p: PlanRow, now: number): "not_coming" | "missed" | "upcoming" {
  if (p.absenceReason !== undefined) return "not_coming";
  return now - p.start > 15 * 60 * 1000 ? "missed" : "upcoming";
}

/**
 * Which planned shifts were worked: those a worked shift covers (same rule as the dashboard's
 * "Not clocked in", `tappedInFor`) go to that shift's row; the rest (upcoming, missed, not
 * coming) become their own lines, never counted as hours.
 */
export function matchPlans(plans: PlanRow[], rows: HoursRow[]) {
  const byShift = new Map<string, PlanRow[]>();
  const plannedOnly: PlanRow[] = [];
  for (const p of plans) {
    if (p.absenceReason === undefined) {
      // Same place only (a shift at the Hotel is not the Gasthaus plan).
      const mine = rows.filter(
        (r) =>
          r.employeeId === p.employeeId &&
          !r.voided &&
          (r.locationId === undefined || r.locationId === p.locationId),
      );
      const others = plans.filter((q) => q.employeeId === p.employeeId && q._id !== p._id);
      const shift = tappedInFor(p, mine, others)
        ? mine.find((r) => r.clockIn < p.end && (r.clockOut === undefined || r.clockOut > p.start))
        : undefined;
      if (shift) {
        byShift.set(shift._id, [...(byShift.get(shift._id) ?? []), p]);
        continue;
      }
    }
    plannedOnly.push(p);
  }
  return { byShift, plannedOnly };
}

/** A row of the Timesheet list with its day total worked out on the page's clock. */
export type HoursRow = ListRow & {
  // All of that person's shifts that day, a running one up to now, as working time: breaks
  // (tapped, declared, the legal minimum) taken off (rule 11, lib/breaks.ts).
  dayTotalMs: number;
  dayRunning: boolean; // a shift of that day is still running (≤ 12h), so it can't be checked yet
  pay: ShiftBreakdown; // this shift: clocked, break and paid time (its day's legal top-up included)
};

/** Same "forgot to clock out" rule as the tap, My hours and the dashboard (rule 9). */
export const STALE_OPEN_MS = 12 * 60 * 60 * 1000;

/**
 * Adds the running part of each day on the page (the server query doesn't depend on the
 * time, so it doesn't go stale on a quiet evening). A confirmation doesn't count while the
 * day is still running: its total is still growing.
 */
export function withDayTotals(rows: ListRow[], now: number): HoursRow[] {
  return rows.map((r) => {
    const running = r.dayShifts.some(
      (d) => d.clockOut === undefined && now - d.clockIn <= STALE_OPEN_MS,
    );
    const day = dayBreakdown(r.dayShifts, now);
    // A removed shift isn't part of its day: shown on its own (it never counts).
    const pay =
      day.shifts.find((p) => p.shift._id === r._id) ?? shiftBreakdown(r, now);
    return {
      ...r,
      dayTotalMs: day.netMs,
      dayRunning: running,
      dayCheck: running ? undefined : r.dayCheck,
      pay,
    };
  });
}

/** "12:30–12:45 (15m)", an open one "14:05–now (12m)". */
export function breakLine(
  b: { start: number; end?: number },
  now: number,
  t: Translate = english,
): string {
  const end = b.end ?? now;
  return `${formatTime(b.start)}–${b.end === undefined ? t("now") : formatTime(b.end)} (${formatDuration(end - b.start)})`;
}

/**
 * The breaks of a shift in words, for its details and the Excel notes:
 * "12:30–12:45 (15m) · declared 30m · legal minimum +15m". Empty when there were none.
 */
export function breakSummary(
  r: Pick<HoursRow, "breaks" | "declaredBreakMin" | "pay">,
  now: number,
  t: Translate = english,
): string {
  const parts = (r.breaks ?? []).map((b) => breakLine(b, now, t));
  if (r.declaredBreakMin !== undefined)
    parts.push(
      r.declaredBreakMin === 0
        ? t("declared none")
        : t("declared {min}m", { min: r.declaredBreakMin }),
    );
  if (r.pay.legalMs > 0)
    parts.push(t("legal minimum +{min}m", { min: minutes(r.pay.legalMs) }));
  return parts.join(" · ");
}

const actionWord = (a: "add" | "edit" | "remove", t: Translate) =>
  a === "add" ? t("Added") : a === "edit" ? t("Edited") : t("Removed");

/** One line per admin change, oldest first: "Added 05.11.2026 by Mira: “Phone battery dead” (08:00–16:00)". */
export function historyLines(
  r: Pick<ListRow, "history" | "date">,
  t: Translate = english,
): string[] {
  return (r.history ?? []).map((h) => {
    const times = `${formatTime(h.clockIn)}–${
      h.clockOut === undefined
        ? t("no clock-out")
        : `${formatTime(h.clockOut)}${berlinDateKey(h.clockOut) !== berlinDateKey(h.clockIn) ? ` ${t("next day")}` : ""}`
    }`;
    const day =
      berlinDateKey(h.clockIn) !== r.date ? `${formatDateKey(berlinDateKey(h.clockIn))} ` : "";
    // Breaks after that change (entries from before breaks existed have none to show).
    const breaks = [
      ...(h.breaks ?? []).map(
        (b) => `${formatTime(b.start)}–${b.end === undefined ? t("open") : formatTime(b.end)}`,
      ),
      ...(h.declaredBreakMin !== undefined
        ? [t("declared {min}m", { min: h.declaredBreakMin })]
        : []),
    ];
    const breakText =
      breaks.length > 0 ? `, ${t("breaks {list}", { list: breaks.join(", ") })}` : "";
    return t("{action} {date} by {name}: “{reason}” ({details})", {
      action: actionWord(h.action, t),
      date: formatDateKey(berlinDateKey(h.at)),
      name: h.byName,
      reason: h.reason,
      details: `${day}${times}${breakText}`,
    });
  });
}

/** "Mon 09.11." (with the year only when the list crosses a year: "Mon 09.11.2026"). */
export function shortDate(
  r: Pick<HoursRow, "clockIn" | "date">,
  withYear: boolean,
  t: Translate = english,
): string {
  const [y, m, d] = r.date.split("-");
  return `${formatWeekday(r.clockIn, t.locale)} ${d}.${m}.${withYear ? y : ""}`;
}

/**
 * The shift's own times, first line of the details: "In 07:00 · Out 18:30", a night shift
 * "Out 03:20 +1 day", an open one "In 16:00 · still clocked in" (or "no clock-out time" once
 * it's a forgotten clock-out, rule 9).
 */
export function InOut({ row: r, now }: { row: HoursRow; now: number }) {
  const t = useT();
  const stale = r.clockOut === undefined && now - r.clockIn > STALE_OPEN_MS;
  return (
    <span className="tabular-nums">
      <span className="text-muted-foreground">{t("In")}</span> {formatTime(r.clockIn)} ·{" "}
      {r.clockOut === undefined ? (
        <span>{stale ? t("no clock-out time") : t("still clocked in")}</span>
      ) : (
        <>
          <span className="text-muted-foreground">{t("Out")}</span> {formatTime(r.clockOut)}
          {berlinDateKey(r.clockOut) !== r.date && (
            <span className="text-muted-foreground"> {t("+1 day")}</span>
          )}
        </>
      )}
    </span>
  );
}

/** What a Timesheet row needs to show: worked out once, used by the tags, details and actions. */
export function shiftFacts(r: HoursRow, now: number) {
  const open = r.clockOut === undefined;
  const stale = open && now - r.clockIn > STALE_OPEN_MS;
  const wasChanged =
    r.originalClockIn !== undefined &&
    (r.originalClockIn !== r.clockIn || r.originalClockOut !== r.clockOut);
  // 10-hour daily limit (all of that person's shifts that day). Never cut, only flagged (rule 11).
  const overLimit = !r.voided && r.dayTotalMs > DAILY_LIMIT_MS;
  const needsCheck = overLimit && !r.dayCheck && !r.dayRunning;
  const onBreak = r.pay.openBreakSince !== undefined;
  // Tag only for breaks someone took or said (the legal minimum alone would tag nearly every
  // row; it shows in the details instead).
  const hasBreak = r.pay.tappedMs + r.pay.declaredMs > 0;
  // Breaks changed by an admin (compared with what was there before their first change).
  const breaksChanged =
    r.originalBreaks !== undefined &&
    (JSON.stringify(r.originalBreaks.breaks) !== JSON.stringify(r.breaks ?? []) ||
      r.originalBreaks.declaredBreakMin !== r.declaredBreakMin);
  return { open, stale, wasChanged, overLimit, needsCheck, onBreak, hasBreak, breaksChanged };
}

/**
 * One line of state words for a shift (no prose): Removed, Over 10h (maroon until an admin
 * checked the day, then "10h checked"), Still clocked in / Forgot to clock out, Added by hand
 * / Edited. The reason, editor, old times and every change sit behind `ShiftDetails`.
 */
export function ShiftTags({ row: r, now }: { row: HoursRow; now: number }) {
  const t = useT();
  const f = shiftFacts(r, now);
  return (
    <>
      {r.voided && <StateTag tone="info">{t("Removed")}</StateTag>}
      {f.overLimit &&
        (r.dayCheck ? (
          <StateTag tone="info">{t("10h checked")}</StateTag>
        ) : (
          <StateTag tone="action">{t("Over 10h")}</StateTag>
        ))}
      {f.open && !f.stale && !r.voided && (
        <StateTag tone="live">{t("Still clocked in")}</StateTag>
      )}
      {f.onBreak && !r.voided && <StateTag tone="live">{t("On break")}</StateTag>}
      {!f.onBreak && f.hasBreak && !r.voided && <StateTag tone="info">{t("Break")}</StateTag>}
      {f.stale && !r.voided && <StateTag tone="action">{t("Forgot to clock out")}</StateTag>}
      {r.startAsked !== undefined && !r.voided && (
        // "Started earlier?" request waiting on the Dashboard (Nilesh 2026-11-20).
        <StateTag tone="action">
          {t("Says started {time}", { time: formatTime(r.startAsked) })}
        </StateTag>
      )}
      {r.source === "manual" && <StateTag tone="info">{t("Added by hand")}</StateTag>}
      {r.source === "nfc" && r.edited && !r.voided && (
        <StateTag tone="info">{t("Edited")}</StateTag>
      )}
    </>
  );
}

/**
 * Opens / closes a shift's details (a ruled block under it). A real button for keyboards and
 * screen readers; the whole row also toggles on a click (a mouse convenience only).
 */
export function DetailsToggle({
  open,
  controls,
  onToggle,
  name,
}: {
  open: boolean;
  controls: string;
  onToggle: () => void;
  name: string;
}) {
  const t = useT();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={
        open
          ? t("Hide details of {name}'s shift", { name })
          : t("Show details of {name}'s shift", { name })
      }
      title={open ? t("Hide details") : t("Show details")}
      onClick={(e) => {
        e.stopPropagation(); // the row's own click would toggle it back
        onToggle();
      }}
      className="inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground no-underline hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
    >
      <ChevronDown
        aria-hidden
        className={`size-5 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
      />
    </button>
  );
}

/**
 * A click on the row (not on one of its buttons, and not the end of selecting text) toggles
 * its details. Keyboards use the chevron button instead.
 */
export function rowToggleClick(onToggle: () => void) {
  return (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea, [role='button']")) return;
    if (window.getSelection()?.toString()) return;
    onToggle();
  };
}

/**
 * The details of one shift, as ruled label/value lines: the day over 10 hours (with Review
 * day), the latest reason and who changed it, the times before the first change, and every
 * admin change (oldest first). Shared by the laptop table's sub-row and the phone list.
 */
export function ShiftDetails({
  row: r,
  now,
  id,
  onReviewDay,
}: {
  row: HoursRow;
  now: number;
  id: string;
  onReviewDay?: (row: HoursRow) => void;
}) {
  const t = useT();
  const f = shiftFacts(r, now);
  const lines: { label: string; value: ReactNode }[] = [
    { label: t("Times"), value: <InOut row={r} now={now} /> },
  ];
  const breaks = breakSummary(r, now, t);
  if (breaks)
    lines.push({
      label: t("Breaks"),
      value: (
        <span className="tabular-nums">
          {breaks}
          {r.pay.breakMs > 0 && (
            <span className="text-muted-foreground">
              {" "}
              ·{" "}
              {r.clockOut === undefined
                ? t("{off} off · paid {paid} so far", {
                    off: formatDuration(r.pay.breakMs),
                    paid: formatDuration(r.pay.netMs),
                  })
                : t("{off} off · paid {paid}", {
                    off: formatDuration(r.pay.breakMs),
                    paid: formatDuration(r.pay.netMs),
                  })}
            </span>
          )}
        </span>
      ),
    });
  if (f.overLimit)
    lines.push({
      label: t("Day total"),
      value: (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            <span className="font-semibold">{formatDuration(r.dayTotalMs)}</span>
            {r.dayRunning ? ` ${t("so far")}` : ""} ·{" "}
            {r.dayRunning
              ? t("still clocked in, check it after they clock out")
              : r.dayCheck
                ? r.dayCheck.byName
                  ? t("confirmed: “{reason}” · {name}", {
                      reason: r.dayCheck.reason,
                      name: r.dayCheck.byName,
                    })
                  : t("confirmed: “{reason}”", { reason: r.dayCheck.reason })
                : t("over 10 hours, needs check")}
          </span>
          {f.needsCheck && onReviewDay && (
            <Button
              variant="outline"
              className="h-11 px-3 text-sm"
              onClick={() => onReviewDay(r)}
              aria-label={t("Review {name}'s day on {date}", {
                name: r.name,
                date: formatDateKey(r.date),
              })}
            >
              {t("Review day")}
            </Button>
          )}
        </div>
      ),
    });
  if (r.editReason)
    lines.push({
      label: r.voided
        ? t("Removed")
        : r.source === "manual" && !f.wasChanged
          ? t("Added")
          : t("Reason"),
      value: (
        <>
          “{r.editReason}”
          {r.editedByName && <span className="text-muted-foreground"> · {r.editedByName}</span>}
        </>
      ),
    });
  if (f.breaksChanged)
    lines.push({
      label: t("Breaks were"),
      value: (
        <span className="tabular-nums">
          {[
            ...r.originalBreaks!.breaks.map((b) =>
              `${formatTime(b.start)}–${b.end === undefined ? t("open") : formatTime(b.end)}`,
            ),
            ...(r.originalBreaks!.declaredBreakMin !== undefined
              ? [t("declared {min}m", { min: r.originalBreaks!.declaredBreakMin })]
              : []),
          ].join(" · ") || t("none")}
        </span>
      ),
    });
  if (f.wasChanged)
    lines.push({
      label: t("Was"),
      value: (
        <span className="tabular-nums">
          {berlinDateKey(r.originalClockIn!) !== r.date &&
            `${formatDateKey(berlinDateKey(r.originalClockIn!))} `}
          {formatTime(r.originalClockIn!)}–
          {r.originalClockOut !== undefined
            ? formatTime(r.originalClockOut)
            : t("no clock-out")}
        </span>
      ),
    });
  if ((r.history?.length ?? 0) > 1)
    lines.push({
      label: t("All changes ({n})", { n: r.history!.length }),
      value: (
        <ol className="grid gap-1">
          {historyLines(r, t).map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      ),
    });

  return (
    <dl
      id={id}
      className="grid gap-x-4 border-l-2 border-foreground pl-3 text-sm no-underline sm:grid-cols-[9rem_1fr]"
    >
      {lines.map((l) => (
        <div key={l.label} className="contents">
          <dt className="label-mono flex min-h-8 items-center pt-1 text-xs text-muted-foreground sm:pt-0">
            {l.label}
          </dt>
          <dd className="flex min-h-8 items-center pb-1 sm:pb-0">
            <div className="py-1">{l.value}</div>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Phone layout of the Timesheet: one list per day like the Schedule's phone view (the Berlin
 * date each shift started, rule 3; the day's counted hours on the right), one block per shift
 * with Edit / Remove. The laptop table shows the same data.
 */
export function HoursCards({
  rows,
  now,
  today,
  plannedFor,
  plannedOnly,
  readOnly = false,
  onEdit,
  onVoid,
  onReviewDay,
}: {
  readOnly?: boolean; // own timesheet: no Review / Edit / Remove
  rows: HoursRow[];
  now: number;
  today?: string | null;
  plannedFor?: Map<string, PlanRow[]>; // planned shifts that were worked, by shift
  plannedOnly?: PlanRow[]; // planned shifts nobody worked (upcoming, missed, not coming)
  onEdit: (row: HoursRow) => void;
  onVoid: (row: HoursRow) => void;
  onReviewDay?: (row: HoursRow) => void;
}) {
  const t = useT();
  type Item =
    | { kind: "shift"; row: HoursRow; at: number }
    | { kind: "plan"; plan: PlanRow; at: number };
  const items: Item[] = [
    ...rows.map((row) => ({ kind: "shift" as const, row, at: row.clockIn })),
    ...(plannedOnly ?? []).map((plan) => ({ kind: "plan" as const, plan, at: plan.start })),
  ].sort((a, b) => a.at - b.at);
  const days: { date: string; first: number; rows: HoursRow[]; items: Item[] }[] = [];
  for (const it of items) {
    const date = it.kind === "shift" ? it.row.date : it.plan.date;
    let day = days.find((d) => d.date === date);
    if (!day) {
      day = { date, first: it.at, rows: [], items: [] };
      days.push(day);
    }
    day.items.push(it);
    if (it.kind === "shift") day.rows.push(it.row);
  }

  // Phones: each day is one line (date, shifts, hours, anything to check) that opens to its
  // shifts, so a whole pay period fits a few screens. Today starts open; a short list (one
  // person, or a quiet range) starts fully open.
  const totalItems = items.length;
  const openByDefault = (date: string) => totalItems <= SHORT_LIST || date === today;
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const isOpen = (date: string) => opened[date] ?? openByDefault(date);
  const allOpen = days.every((d) => isOpen(d.date));
  const setAll = (open: boolean) =>
    setOpened(Object.fromEntries(days.map((d) => [d.date, open])));

  return (
    <div className="flex flex-col">
      {/* Phones: the table scrolls sideways; say so (Hallmark audit 2026-11-21). */}
      <p className="text-sm text-muted-foreground sm:hidden">
        {t("Swipe the table sideways to see every column.")}
      </p>
      {days.length > 1 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setAll(!allOpen)}
            className="label-mono inline-flex h-11 items-center px-1 text-xs underline underline-offset-4 hover:text-brand"
          >
            {allOpen ? t("Close all days") : t("Open all days")}
          </button>
        </div>
      )}
      {/* The table scrolls sideways (Nilesh 2026-11-17: "horizontal scroll is fine"), every
          column with it; day lines and opened details stay in view (VIEW). */}
      <div className="overflow-x-auto">
      <div className={readOnly ? "min-w-[37rem]" : "min-w-[45rem]"}>
      <PhoneTableHead own={readOnly} />
      {days.map((day) => {
        // Counted like the totals: finished, not removed.
        // Paid time: breaks and the legal minimum taken off.
        const dayMs = day.rows.reduce(
          (sum, r) =>
            !r.voided && r.clockOut !== undefined ? sum + r.pay.netMs : sum,
          0,
        );
        const shiftCount = day.rows.filter((r) => !r.voided).length;
        // Things an admin must act on: an unchecked long day (once per person), a forgotten
        // clock-out, a missed plan. Same rules as the tags on the shifts inside.
        const longDays = new Set(
          day.rows.filter((r) => shiftFacts(r, now).needsCheck).map((r) => r.employeeId),
        );
        const toCheck =
          longDays.size +
          day.rows.filter((r) => !r.voided && shiftFacts(r, now).stale).length +
          day.items.filter((it) => it.kind === "plan" && planState(it.plan, now) === "missed")
            .length;
        const open = isOpen(day.date);
        const listId = `timesheet-day-${day.date}`;
        return (
          <section
            key={day.date}
            aria-label={`${formatWeekday(day.first, t.locale)} ${formatDateKey(day.date)}`}
            aria-current={day.date === today ? "date" : undefined}
            className={`border-t border-foreground ${day.date === today ? "bg-today-row [--pin-bg:var(--today-row)]" : ""}`}
          >
            <h3>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setOpened((o) => ({ ...o, [day.date]: !open }))}
                className={`block w-full ${day.date === today ? "bg-today-row" : "bg-page-head"} text-left hover:bg-table-head focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring`}
              >
                <span className={`${VIEW} flex min-h-11 items-center gap-2 py-1.5 pl-2`}>
                {/* The date stands out on the table-head band (Nilesh 2026-11-17), so each day
                    is easy to find while scrolling. */}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="label-mono text-sm font-bold text-foreground">
                    {formatWeekday(day.first, t.locale)} {formatDateKey(day.date)}
                    {day.date === today && (
                      <span className="text-brand"> · {t("Today")}</span>
                    )}
                  </span>
                  {(shiftCount > 0 || toCheck > 0) && (
                    <span className="flex flex-wrap items-center gap-1.5">
                      {shiftCount > 0 && (
                        <span className="label-mono text-xs text-muted-foreground">
                          {t.plural(shiftCount, "{n} shift", "{n} shifts")}
                        </span>
                      )}
                      {toCheck > 0 && (
                        <StateTag tone="action">{t("{n} to check", { n: toCheck })}</StateTag>
                      )}
                    </span>
                  )}
                </span>
                {dayMs > 0 && (
                  // normal-case: durations read "8h 29m", never "8H 29M".
                  <span className="text-base font-bold whitespace-nowrap tabular-nums">
                    {formatDuration(dayMs)}
                  </span>
                )}
                <span className="inline-flex size-8 shrink-0 items-center justify-center text-muted-foreground">
                  <ChevronDown
                    aria-hidden
                    className={`size-5 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
                  />
                </span>
                </span>
              </button>
            </h3>
            {open && (
            <ul id={listId} className="divide-y divide-border border-t border-border">
              {day.items.map((it) =>
                it.kind === "shift" ? (
                  <ShiftItem
                    key={it.row._id}
                    row={it.row}
                    now={now}
                    planned={plannedFor?.get(it.row._id)}
                    readOnly={readOnly}
                    onEdit={onEdit}
                    onVoid={onVoid}
                    onReviewDay={onReviewDay}
                  />
                ) : (
                  <PlanItem key={it.plan._id} plan={it.plan} now={now} readOnly={readOnly} />
                ),
              )}
            </ul>
            )}
          </section>
        );
      })}
      </div>
      </div>
    </div>
  );
}

/** Up to this many lines (shifts + plans), every day of the phone list starts open. */
const SHORT_LIST = 12;

/**
 * Phone table columns (Nilesh 2026-11-17: "timesheet in mobile also in tabular form"), the same
 * widths for the header and every row so the columns line up across the collapsible days.
 * Admins: NAME | DATE | DURATION | ⌄. Own timesheet: DATE | TIME | DURATION | ⌄.
 */
const CELLS =
  "items-stretch divide-x divide-border [&>*]:flex [&>*]:items-center [&>*]:px-2 [&>*:last-child]:justify-center [&>*:last-child]:px-0";
const PHONE_COLS = {
  // Light vertical divider between columns (Nilesh 2026-11-21): each cell fills the row's
  // height and carries its own padding, so the lines run top to bottom.
  all: `grid grid-cols-[9rem_6.5rem_7rem_4.25rem_minmax(10rem,1fr)_2.75rem] ${CELLS}`,
  own: `grid grid-cols-[7.5rem_6.5rem_4.25rem_minmax(10rem,1fr)_2.75rem] ${CELLS}`,
};

// The first column scrolls with the rest (Nilesh 2026-11-17: "name should also be
// scrollable"); it only keeps its left padding and full-height alignment.
const PIN = "";
// A block as wide as the screen, pinned to the left edge: day lines, opened details and the
// second line of a planned row stay readable however far the table is scrolled.
// Pinned cells cover what scrolls under them, so they need a background: paper, or today's
// tint inside today's day block (--pin-bg is set there).
const PIN_BG = "bg-[var(--pin-bg,var(--background))]";
const VIEW = "sticky left-0 w-[calc(100vw-2rem)] max-w-full";

/** The column header band above the phone table. */
export function PhoneTableHead({ own }: { own: boolean }) {
  const t = useT();
  return (
    <div
      aria-hidden
      className={`thead-band min-h-9 border-b border-foreground text-xs ${own ? PHONE_COLS.own : PHONE_COLS.all}`}
    >
      {own ? (
        <>
          <span className={`${PIN} bg-table-head`}>{t("Time")}</span>
          <span>{t("Place")}</span>
        </>
      ) : (
        <>
          <span className={`${PIN} bg-table-head`}>{t("Name")}</span>
          <span>{t("Place")}</span>
          <span>{t("Time")}</span>
        </>
      )}
      <span className="justify-end">{t("Duration")}</span>
      <span>{t("Notes")}</span>
      <span />
    </div>
  );
}

/** "14:00–22:00", "22:00–06:00 +1", "16:00–now" while open (not "…", which looked cut off). */
function timeRange(r: HoursRow, t: Translate): string {
  if (r.clockOut === undefined) return `${formatTime(r.clockIn)}–${t("now")}`;
  const next = berlinDateKey(r.clockOut) !== r.date ? " +1" : "";
  return `${formatTime(r.clockIn)}–${formatTime(r.clockOut)}${next}`;
}

/** A small maroon "!" when a row needs an admin (forgot to clock out, unchecked long day). */
function NeedsMark() {
  const t = useT();
  return (
    <span
      title={t("Needs attention")}
      className="inline-flex size-4 shrink-0 items-center justify-center bg-brand text-[0.6875rem] font-bold text-brand-foreground"
    >
      !<span className="sr-only"> {t("Needs attention")}</span>
    </span>
  );
}

/**
 * One shift as a phone table row: name (or time) · date · duration · chevron. Tap the row (or
 * the chevron) for the place, state tags, plan, details and Review / Edit / Remove.
 */
function ShiftItem({
  row: r,
  now,
  planned,
  readOnly = false,
  onEdit,
  onVoid,
  onReviewDay,
}: {
  row: HoursRow;
  now: number;
  planned?: PlanRow[];
  readOnly?: boolean;
  onEdit: (row: HoursRow) => void;
  onVoid: (row: HoursRow) => void;
  onReviewDay?: (row: HoursRow) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const f = shiftFacts(r, now);
  const detailsId = `shift-details-phone-${r._id}`;
  const strike = r.voided ? "line-through" : "";
  const toggle = () => setOpen((o) => !o);
  const needs = !r.voided && (f.stale || f.needsCheck);
  return (
    <li
      onClick={rowToggleClick(toggle)}
      className={`flex cursor-pointer flex-col hover:bg-muted/50 ${open ? "bg-muted/50" : ""} ${r.voided ? "text-muted-foreground" : ""}`}
    >
      <div className={`min-h-11 ${readOnly ? PHONE_COLS.own : PHONE_COLS.all}`}>
        {readOnly ? (
          <>
            <span className={`${PIN} gap-1.5 text-sm whitespace-nowrap tabular-nums ${open ? "bg-muted" : PIN_BG} ${strike}`}>
              {timeRange(r, t)}
              {needs && <NeedsMark />}
            </span>
            <span>{r.locationName && <PlaceTags names={[r.locationName]} />}</span>
          </>
        ) : (
          <>
            <span className={`${PIN} min-w-0 gap-1.5 ${open ? "bg-muted" : PIN_BG}`}>
              <span className={`truncate text-base font-medium ${strike}`}>{r.name}</span>
              {needs && <NeedsMark />}
            </span>
            <span>{r.locationName && <PlaceTags names={[r.locationName]} />}</span>
            <span className={`text-sm tabular-nums ${strike}`}>{timeRange(r, t)}</span>
          </>
        )}
        <span className={`justify-end text-sm font-semibold tabular-nums ${strike}`}>
          {r.clockOut === undefined ? "–" : formatDuration(r.pay.netMs)}
        </span>
        <span className="flex flex-nowrap gap-1 overflow-hidden">
          <ShiftTags row={r} now={now} />
        </span>
        <DetailsToggle open={open} controls={detailsId} onToggle={toggle} name={r.name} />
      </div>
      {open && (
        <div className={`${VIEW} flex flex-col gap-2 px-2 pb-3`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <ShiftTags row={r} now={now} />
          </div>
          {planned && planned.length > 0 && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {t("Planned {times}", { times: planned.map((p) => planTimes(p, t)).join(", ") })}
            </p>
          )}
          <ShiftDetails row={r} now={now} id={detailsId} onReviewDay={onReviewDay} />
          {!r.voided && !readOnly && (
            // Phones: icon + word (there is room here, and a tooltip doesn't work on touch).
            <div className="-ml-3 flex flex-wrap">
              {f.needsCheck && onReviewDay && (
                <RowAction
                  className="text-brand"
                  onClick={() => onReviewDay(r)}
                  aria-label={t("Review {name}'s day on {date}", {
                    name: r.name,
                    date: formatDateKey(r.date),
                  })}
                >
                  <ClipboardCheck aria-hidden className="size-4" /> {t("Review")}
                </RowAction>
              )}
              <RowAction
                onClick={() => onEdit(r)}
                aria-label={t("Edit {name}'s shift on {date}", {
                  name: r.name,
                  date: formatDateKey(r.date),
                })}
              >
                <Pencil aria-hidden className="size-4" /> {t("Edit")}
              </RowAction>
              <RowAction
                tone="danger"
                onClick={() => onVoid(r)}
                aria-label={t("Remove {name}'s shift on {date}", {
                  name: r.name,
                  date: formatDateKey(r.date),
                })}
              >
                <Trash2 aria-hidden className="size-4" /> {t("Remove")}
              </RowAction>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * A planned shift nobody worked (still ahead, missed, not coming) as a quiet table row: name
 * (or the planned time) · date · its word; place and reason on a second line.
 */
function PlanItem({
  plan: p,
  now,
  readOnly = false,
}: {
  plan: PlanRow;
  now: number;
  readOnly?: boolean;
}) {
  const t = useT();
  const state = planState(p, now);
  return (
    <li className="flex flex-col text-muted-foreground">
      <div className={`min-h-11 ${readOnly ? PHONE_COLS.own : PHONE_COLS.all}`}>
        {readOnly ? (
          <>
            <span className={`${PIN} ${PIN_BG} text-sm whitespace-nowrap tabular-nums`}>
              {planTimes(p, t)}
            </span>
            <span>{p.locationName && <PlaceTags names={[p.locationName]} />}</span>
          </>
        ) : (
          <>
            <span className={`${PIN} min-w-0 ${PIN_BG}`}>
              <span className="truncate text-base font-medium text-foreground">{p.name}</span>
            </span>
            <span>{p.locationName && <PlaceTags names={[p.locationName]} />}</span>
            <span className="text-sm tabular-nums">{planTimes(p, t)}</span>
          </>
        )}
        <span className="justify-end text-sm">–</span>
        <span className="flex">
          <PlanStateTag plan={p} now={now} />
        </span>
        <span />
      </div>
      {state === "not_coming" && (
        <p className={`${VIEW} px-2 pt-1 text-sm`}>{p.absenceReason}</p>
      )}
    </li>
  );
}

/** The word on a planned-only line (Planned / Missed / Not coming). */
export function PlanStateTag({ plan, now }: { plan: PlanRow; now: number }) {
  const t = useT();
  const state = planState(plan, now);
  return state === "missed" ? (
    <StateTag tone="action">{t("Missed")}</StateTag>
  ) : state === "not_coming" ? (
    <StateTag tone="info">{t("Not coming")}</StateTag>
  ) : (
    <StateTag tone="info">{t("Planned")}</StateTag>
  );
}

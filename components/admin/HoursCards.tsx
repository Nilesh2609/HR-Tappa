"use client";

import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { StateTag } from "@/components/StateTag";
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

type ListRow = FunctionReturnType<typeof api.shifts.list>["rows"][number];

/** A row of the Timesheet list with its day total worked out on the page's clock. */
export type HoursRow = ListRow & {
  dayTotalMs: number; // all of that person's shifts that day, a running one up to now
  dayRunning: boolean; // a shift of that day is still running (≤ 12h), so it can't be checked yet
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
    const running =
      r.dayOpenSince !== undefined && now - r.dayOpenSince <= STALE_OPEN_MS;
    return {
      ...r,
      dayTotalMs: r.dayFinishedMs + (running ? Math.max(0, now - r.dayOpenSince!) : 0),
      dayRunning: running,
      dayCheck: running ? undefined : r.dayCheck,
    };
  });
}

const ACTION_WORD = { add: "Added", edit: "Edited", remove: "Removed" } as const;

/** One line per admin change, oldest first: "Added 05.11.2026 by Maya: “Phone battery dead” (08:00–16:00)". */
export function historyLines(r: Pick<ListRow, "history" | "date">): string[] {
  return (r.history ?? []).map((h) => {
    const times = `${formatTime(h.clockIn)}–${
      h.clockOut === undefined
        ? "no clock-out"
        : `${formatTime(h.clockOut)}${berlinDateKey(h.clockOut) !== berlinDateKey(h.clockIn) ? " next day" : ""}`
    }`;
    const day =
      berlinDateKey(h.clockIn) !== r.date ? `${formatDateKey(berlinDateKey(h.clockIn))} ` : "";
    return `${ACTION_WORD[h.action]} ${formatDateKey(berlinDateKey(h.at))} by ${h.byName}: “${h.reason}” (${day}${times})`;
  });
}

/** "03:20 next day" for a night shift (it ends the next Berlin day but belongs to its start date). */
export function OutTime({ row: r }: { row: HoursRow }) {
  if (r.clockOut === undefined) return <>–</>;
  const nextDay = berlinDateKey(r.clockOut) !== r.date;
  return (
    <>
      {formatTime(r.clockOut)}
      {nextDay && (
        <span className="text-muted-foreground">
          {" "}
          next day
        </span>
      )}
    </>
  );
}

/**
 * Status badges + reason line. Shared by the phone cards and the laptop table. `onReviewDay`
 * opens the long-day check right here (no trip to the dashboard).
 */
export function ShiftNotes({
  row: r,
  now,
  onReviewDay,
}: {
  row: HoursRow;
  now: number;
  onReviewDay?: (row: HoursRow) => void;
}) {
  const open = r.clockOut === undefined;
  const stale = open && now - r.clockIn > STALE_OPEN_MS;
  const wasChanged =
    r.originalClockIn !== undefined &&
    (r.originalClockIn !== r.clockIn || r.originalClockOut !== r.clockOut);
  const overLimit = !r.voided && r.dayTotalMs > DAILY_LIMIT_MS;
  const hasAny =
    overLimit ||
    r.voided ||
    open ||
    r.source === "manual" ||
    r.edited ||
    r.editReason ||
    wasChanged;
  if (!hasAny) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 no-underline">
      {r.voided && <StateTag tone="info">Removed</StateTag>}
      {/* 10-hour daily limit (all of that person's shifts that day). Never cut, only flagged. */}
      {overLimit && (
        <>
          <StateTag tone={r.dayCheck ? "info" : "action"}>Over 10h</StateTag>
          <span className="text-xs text-muted-foreground">
            Day {formatDuration(r.dayTotalMs)}
            {r.dayRunning ? " so far" : ""} ·{" "}
            {r.dayRunning
              ? "still clocked in, check it after they clock out"
              : r.dayCheck
                ? `confirmed: “${r.dayCheck.reason}” · ${r.dayCheck.byName}`
                : "needs check"}
          </span>
          {!r.dayCheck && !r.dayRunning && onReviewDay && (
            <Button
              variant="outline"
              className="h-11 px-3 text-sm"
              onClick={() => onReviewDay(r)}
              aria-label={`Review ${r.name}'s day on ${formatDateKey(r.date)}`}
            >
              Review day
            </Button>
          )}
        </>
      )}
      {open && !stale && !r.voided && <StateTag tone="live">Still clocked in</StateTag>}
      {stale && !r.voided && (
        <StateTag tone="action">Forgot to clock out</StateTag>
      )}
      {r.source === "manual" && <StateTag tone="info">Added by hand</StateTag>}
      {r.source === "nfc" && r.edited && !r.voided && (
        <StateTag tone="info">Edited</StateTag>
      )}
      {(r.editReason || wasChanged) && (
        <span className="text-xs text-muted-foreground">
          {r.editReason && <>“{r.editReason}”</>}
          {r.editedByName && <> · {r.editedByName}</>}
          {wasChanged && (
            <>
              {" "}
              · was{" "}
              {berlinDateKey(r.originalClockIn!) !== r.date &&
                `${formatDateKey(berlinDateKey(r.originalClockIn!))} `}
              {formatTime(r.originalClockIn!)}–
              {r.originalClockOut !== undefined
                ? formatTime(r.originalClockOut)
                : "no clock-out"}
            </>
          )}
        </span>
      )}
      {/* Every change, oldest first (the line above shows only the latest one). */}
      {(r.history?.length ?? 0) > 1 && (
        <details className="w-full text-xs text-muted-foreground">
          <summary className="flex min-h-11 cursor-pointer items-center">
            All changes ({r.history!.length})
          </summary>
          <ol className="grid gap-1 pb-1">
            {historyLines(r).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </details>
      )}
    </div>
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
  onEdit,
  onVoid,
  onReviewDay,
}: {
  rows: HoursRow[];
  now: number;
  today?: string | null;
  onEdit: (row: HoursRow) => void;
  onVoid: (row: HoursRow) => void;
  onReviewDay?: (row: HoursRow) => void;
}) {
  const days: { date: string; first: number; rows: HoursRow[] }[] = [];
  for (const r of rows) {
    const last = days[days.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else days.push({ date: r.date, first: r.clockIn, rows: [r] });
  }

  return (
    <div className="flex flex-col gap-4">
      {days.map((day) => {
        // Counted like the totals: finished, not removed.
        const dayMs = day.rows.reduce(
          (sum, r) =>
            !r.voided && r.clockOut !== undefined
              ? sum + (r.clockOut - r.clockIn)
              : sum,
          0,
        );
        return (
          <section
            key={day.date}
            aria-label={`${formatWeekday(day.first)} ${formatDateKey(day.date)}`}
            aria-current={day.date === today ? "date" : undefined}
            className="border-t border-foreground"
          >
            <div className="flex min-h-11 items-center justify-between gap-2 px-1 pt-1">
              <h3 className="label-mono text-sm">
                {formatWeekday(day.first)} {formatDateKey(day.date)}
                {day.date === today && (
                  <span className="text-brand"> · Today</span>
                )}
              </h3>
              {dayMs > 0 && (
                <span className="label-mono text-xs whitespace-nowrap">
                  {/* normal-case: durations read "8h 29m", never "8H 29M". */}
                  <span className="text-sm font-bold normal-case">
                    {formatDuration(dayMs)}
                  </span>{" "}
                  worked
                </span>
              )}
            </div>
            <ul className="divide-y divide-border">
              {day.rows.map((r) => (
                <li
                  key={r._id}
                  className={`flex flex-col gap-2 px-1 py-3 ${r.voided ? "text-muted-foreground" : ""}`}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span
                      className={`text-base font-medium ${r.voided ? "line-through" : ""}`}
                    >
                      {r.name}
                    </span>
                    <span
                      className={`text-base font-semibold tabular-nums ${r.voided ? "line-through" : ""}`}
                    >
                      {r.clockOut === undefined
                        ? "–"
                        : formatDuration(r.clockOut - r.clockIn)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span
                      className={`text-base tabular-nums ${r.voided ? "line-through" : ""}`}
                    >
                      {formatTime(r.clockIn)} –{" "}
                      {r.clockOut !== undefined ? (
                        <OutTime row={r} />
                      ) : now - r.clockIn > STALE_OPEN_MS ? (
                        "no clock-out time"
                      ) : (
                        "now"
                      )}
                    </span>
                    {r.locationName && <PlaceTags names={[r.locationName]} />}
                  </div>
                  <ShiftNotes row={r} now={now} onReviewDay={onReviewDay} />
                  {!r.voided && (
                    // The table's row actions (RowAction), aligned with the text above.
                    <div className="-ml-3 flex">
                      <RowAction
                        onClick={() => onEdit(r)}
                        aria-label={`Edit ${r.name}'s shift on ${formatDateKey(r.date)}`}
                      >
                        Edit
                      </RowAction>
                      <RowAction
                        tone="danger"
                        onClick={() => onVoid(r)}
                        aria-label={`Remove ${r.name}'s shift on ${formatDateKey(r.date)}`}
                      >
                        Remove
                      </RowAction>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

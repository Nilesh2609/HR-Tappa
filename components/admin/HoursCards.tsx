"use client";

import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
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
  const hasDetails =
    overLimit || !!r.editReason || wasChanged || (r.history?.length ?? 0) > 1;
  return { open, stale, wasChanged, overLimit, needsCheck, hasDetails };
}

/**
 * One line of state words for a shift (no prose): Removed, Over 10h (maroon until an admin
 * checked the day, then "10h checked"), Still clocked in / Forgot to clock out, Added by hand
 * / Edited. The reason, editor, old times and every change sit behind `ShiftDetails`.
 */
export function ShiftTags({ row: r, now }: { row: HoursRow; now: number }) {
  const f = shiftFacts(r, now);
  return (
    <>
      {r.voided && <StateTag tone="info">Removed</StateTag>}
      {f.overLimit &&
        (r.dayCheck ? (
          <StateTag tone="info">10h checked</StateTag>
        ) : (
          <StateTag tone="action">Over 10h</StateTag>
        ))}
      {f.open && !f.stale && !r.voided && (
        <StateTag tone="live">Still clocked in</StateTag>
      )}
      {f.stale && !r.voided && <StateTag tone="action">Forgot to clock out</StateTag>}
      {r.source === "manual" && <StateTag tone="info">Added by hand</StateTag>}
      {r.source === "nfc" && r.edited && !r.voided && (
        <StateTag tone="info">Edited</StateTag>
      )}
    </>
  );
}

/** Opens / closes a shift's details (a ruled block under it). */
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
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={`${open ? "Hide" : "Show"} details of ${name}'s shift`}
      title={open ? "Hide details" : "Show details"}
      onClick={onToggle}
      className="label-mono inline-flex h-11 shrink-0 items-center gap-1 px-2 text-xs text-muted-foreground no-underline hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
    >
      Details
      <ChevronDown
        aria-hidden
        className={`size-4 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
      />
    </button>
  );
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
  const f = shiftFacts(r, now);
  const lines: { label: string; value: ReactNode }[] = [];
  if (f.overLimit)
    lines.push({
      label: "Day total",
      value: (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            <span className="font-semibold">{formatDuration(r.dayTotalMs)}</span>
            {r.dayRunning ? " so far" : ""} ·{" "}
            {r.dayRunning
              ? "still clocked in, check it after they clock out"
              : r.dayCheck
                ? `confirmed: “${r.dayCheck.reason}” · ${r.dayCheck.byName}`
                : "over 10 hours, needs check"}
          </span>
          {f.needsCheck && onReviewDay && (
            <Button
              variant="outline"
              className="h-11 px-3 text-sm"
              onClick={() => onReviewDay(r)}
              aria-label={`Review ${r.name}'s day on ${formatDateKey(r.date)}`}
            >
              Review day
            </Button>
          )}
        </div>
      ),
    });
  if (r.editReason)
    lines.push({
      label: r.voided ? "Removed" : r.source === "manual" && !f.wasChanged ? "Added" : "Reason",
      value: (
        <>
          “{r.editReason}”
          {r.editedByName && <span className="text-muted-foreground"> · {r.editedByName}</span>}
        </>
      ),
    });
  if (f.wasChanged)
    lines.push({
      label: "Was",
      value: (
        <span className="tabular-nums">
          {berlinDateKey(r.originalClockIn!) !== r.date &&
            `${formatDateKey(berlinDateKey(r.originalClockIn!))} `}
          {formatTime(r.originalClockIn!)}–
          {r.originalClockOut !== undefined
            ? formatTime(r.originalClockOut)
            : "no clock-out"}
        </span>
      ),
    });
  if ((r.history?.length ?? 0) > 1)
    lines.push({
      label: `All changes (${r.history!.length})`,
      value: (
        <ol className="grid gap-1">
          {historyLines(r).map((line, i) => (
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
                <ShiftItem
                  key={r._id}
                  row={r}
                  now={now}
                  onEdit={onEdit}
                  onVoid={onVoid}
                  onReviewDay={onReviewDay}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** One shift in the phone list: name + duration, times + place, a line of tags, actions. */
function ShiftItem({
  row: r,
  now,
  onEdit,
  onVoid,
  onReviewDay,
}: {
  row: HoursRow;
  now: number;
  onEdit: (row: HoursRow) => void;
  onVoid: (row: HoursRow) => void;
  onReviewDay?: (row: HoursRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const f = shiftFacts(r, now);
  const detailsId = `shift-details-phone-${r._id}`;
  const strike = r.voided ? "line-through" : "";
  const hasTags =
    r.voided || f.overLimit || f.open || r.source === "manual" || r.edited;
  return (
    <li
      className={`flex flex-col gap-2 px-1 py-3 ${r.voided ? "text-muted-foreground" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className={`text-base font-medium ${strike}`}>{r.name}</span>
        <span className={`text-base font-semibold tabular-nums ${strike}`}>
          {r.clockOut === undefined ? "–" : formatDuration(r.clockOut - r.clockIn)}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className={`text-base tabular-nums ${strike}`}>
          {formatTime(r.clockIn)} –{" "}
          {r.clockOut !== undefined ? (
            <OutTime row={r} />
          ) : f.stale ? (
            "no clock-out time"
          ) : (
            "now"
          )}
        </span>
        {r.locationName && <PlaceTags names={[r.locationName]} />}
      </div>
      {(hasTags || f.hasDetails) && (
        <div className="flex flex-wrap items-center gap-1.5">
          <ShiftTags row={r} now={now} />
          {f.hasDetails && (
            <DetailsToggle
              open={open}
              controls={detailsId}
              onToggle={() => setOpen((o) => !o)}
              name={r.name}
            />
          )}
        </div>
      )}
      {open && f.hasDetails && (
        <ShiftDetails row={r} now={now} id={detailsId} onReviewDay={onReviewDay} />
      )}
      {!r.voided && (
        // The table's row actions (RowAction), aligned with the text above.
        <div className="-ml-3 flex">
          {f.needsCheck && onReviewDay && (
            <RowAction
              className="text-brand"
              onClick={() => onReviewDay(r)}
              aria-label={`Review ${r.name}'s day on ${formatDateKey(r.date)}`}
            >
              Review
            </RowAction>
          )}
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
  );
}

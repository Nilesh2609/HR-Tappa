"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ReasonField } from "@/components/admin/ShiftDialog";
import { errorMessage } from "@/lib/errors";
import {
  berlinToUtc,
  formatDateKey,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { useNow } from "@/lib/useNow";

export type LongDay = {
  employeeId: Id<"employees">;
  name: string;
  date: string;
  totalMs: number; // working time: breaks (tapped, declared, legal minimum) taken off
  breakMs?: number; // break time taken off the finished shifts
  shifts: {
    _id: Id<"shifts">;
    clockIn: number;
    clockOut?: number;
    locationName?: string;
  }[];
};

const REASONS = ["Busy evening", "Private party", "Staff shortage", "Event"];
/** Same "forgot to clock out" rule as everywhere else (rule 9). */
const STALE_OPEN_MS = 12 * 60 * 60 * 1000;

/**
 * The same check opened from the Timesheet page, where only the person and the date are known:
 * loads that whole day (all places) first.
 */
export function LongDayCheck({
  target,
  onClose,
}: {
  target: { employeeId: Id<"employees">; date: string } | null;
  onClose: () => void;
}) {
  const day = useQuery(api.shifts.dayDetail, target ?? "skip");
  return <LongDayDialog day={target ? (day ?? null) : null} onClose={onClose} />;
}

/**
 * Check a day over the 10-hour limit (ArbZG §3) and confirm it with a reason. The times are
 * never cut or changed here; wrong times are fixed on the Timesheet page as usual.
 */
export function LongDayDialog({
  day,
  onClose,
}: {
  day: LongDay | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={day !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {day && <LongDayForm day={day} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function LongDayForm({ day, onDone }: { day: LongDay; onDone: () => void }) {
  const confirm = useMutation(api.shifts.confirmLongDay);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const now = useNow();
  const dayLabel = `${formatWeekday(berlinToUtc(day.date, "12:00") ?? 0)} ${formatDateKey(day.date)}`;
  // A day still running can't be confirmed yet (the server refuses too): its total will grow.
  const running =
    now !== null &&
    day.shifts.some(
      (s) => s.clockOut === undefined && now - s.clockIn <= STALE_OPEN_MS,
    );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await confirm({
        employeeId: day.employeeId,
        date: day.date,
        reason,
        seenTotalMs: day.totalMs, // refused if the day changed meanwhile
      });
      toast.success(`Confirmed ${day.name}'s long day`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>
          {day.name}: {formatDuration(day.totalMs)} on {dayLabel}
        </DialogTitle>
        <DialogDescription>
          {running
            ? "Still clocked in, so this day isn't finished yet. Check it after they clock out."
            : "Over the 10-hour daily limit. Check the times below. If they are right, write why it happened and confirm. Nothing is cut or changed."}
        </DialogDescription>
      </DialogHeader>

      <ul className="divide-y divide-border border-y border-foreground">
        {day.shifts.map((s) => (
          <li
            key={s._id}
            className="flex items-baseline justify-between gap-3 py-2"
          >
            <span className="text-base tabular-nums">
              {formatTime(s.clockIn)} –{" "}
              {s.clockOut !== undefined
                ? formatTime(s.clockOut)
                : "no clock-out time yet"}
              {s.locationName && (
                <span className="label-mono text-xs text-muted-foreground">
                  {" "}
                  · {s.locationName}
                </span>
              )}
            </span>
            <span className="font-semibold tabular-nums">
              {s.clockOut !== undefined
                ? formatDuration(s.clockOut - s.clockIn)
                : "–"}
            </span>
          </li>
        ))}
        {(day.breakMs ?? 0) > 0 && (
          // Breaks aren't working time (ArbZG §4), so they don't count towards the 10 hours.
          <li className="flex items-baseline justify-between gap-3 py-2">
            <span className="text-base">Breaks (incl. legal minimum)</span>
            <span className="tabular-nums">− {formatDuration(day.breakMs!)}</span>
          </li>
        )}
        <li className="flex items-baseline justify-between gap-3 py-2">
          <span className="font-bold">
            {running ? "Finished so far" : "Working time"}
          </span>
          <span className="font-bold tabular-nums">
            {formatDuration(day.totalMs)}
          </span>
        </li>
      </ul>

      {!running && (
        <ReasonField value={reason} onChange={setReason} suggestions={REASONS} />
      )}
      <p className="text-sm text-muted-foreground">
        A time is wrong (e.g. forgot to clock out)? Don&apos;t confirm:{" "}
        <Link
          // Opens the Timesheet on exactly this person and day, so the shift is right there to edit.
          href={`/admin/timesheet?from=${day.date}&to=${day.date}&employee=${day.employeeId}`}
          onClick={onDone}
          className="underline underline-offset-4 hover:text-brand"
        >
          fix the times on the Timesheet
        </Link>{" "}
        first.
      </p>

      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-5 text-base"
          onClick={onDone}
        >
          Cancel
        </Button>
        {!running && (
          <Button
            type="submit"
            className="h-11 px-5 text-base"
            disabled={saving}
          >
            {saving ? "Saving…" : "Times are right, confirm"}
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

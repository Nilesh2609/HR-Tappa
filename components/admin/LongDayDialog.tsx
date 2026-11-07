"use client";

import { useMutation } from "convex/react";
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

export type LongDay = {
  employeeId: Id<"employees">;
  name: string;
  date: string;
  totalMs: number;
  shifts: {
    _id: Id<"shifts">;
    clockIn: number;
    clockOut?: number;
    locationName?: string;
  }[];
};

const REASONS = ["Busy evening", "Private party", "Staff shortage", "Event"];

/**
 * Check a day over the 10-hour limit (ArbZG §3) and confirm it with a reason. The times are
 * never cut or changed here; wrong times are fixed on the Hours page as usual.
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
  const dayLabel = `${formatWeekday(berlinToUtc(day.date, "12:00") ?? 0)} ${formatDateKey(day.date)}`;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await confirm({ employeeId: day.employeeId, date: day.date, reason });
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
          Over the 10-hour daily limit. The times stay as they were recorded.
          Write why it happened to confirm it.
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
              {s.clockOut !== undefined ? formatTime(s.clockOut) : "open"}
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
        <li className="flex items-baseline justify-between gap-3 py-2">
          <span className="font-bold">Total</span>
          <span className="font-bold tabular-nums">
            {formatDuration(day.totalMs)}
          </span>
        </li>
      </ul>

      <ReasonField value={reason} onChange={setReason} suggestions={REASONS} />
      <p className="text-sm text-muted-foreground">
        A time is wrong (e.g. forgot to tap out)?{" "}
        <Link
          href="/admin/hours"
          className="underline underline-offset-4 hover:text-brand"
        >
          Fix it on Hours
        </Link>{" "}
        instead.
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
        <Button type="submit" className="h-11 px-5 text-base" disabled={saving}>
          {saving ? "Saving…" : "Confirm"}
        </Button>
      </DialogFooter>
    </form>
  );
}

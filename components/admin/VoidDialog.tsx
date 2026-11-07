"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ReasonField,
  type EditableShift,
} from "@/components/admin/ShiftDialog";
import { errorMessage } from "@/lib/errors";
import { berlinDateKey, formatDateKey, formatTime } from "@/lib/time";

const REASONS = ["Duplicate tap", "Tapped by mistake", "Not a real shift"];

/** Remove (void) a shift: it stays in the history but no longer counts (never deleted, rule 6). */
export function VoidDialog({
  shift,
  onClose,
}: {
  shift: EditableShift | null; // null = closed
  onClose: () => void;
}) {
  return (
    <Dialog open={shift !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {shift !== null && <VoidForm shift={shift} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function VoidForm({
  shift,
  onDone,
}: {
  shift: EditableShift;
  onDone: () => void;
}) {
  const voidShift = useMutation(api.shifts.voidShift);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await voidShift({ shiftId: shift._id, reason });
      toast.success(`Removed ${shift.name}'s shift`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Remove this shift?</DialogTitle>
        <DialogDescription>
          {shift.name}, {formatDateKey(berlinDateKey(shift.clockIn))}{" "}
          {formatTime(shift.clockIn)} –{" "}
          {shift.clockOut !== undefined
            ? formatTime(shift.clockOut)
            : "no clock-out time"}
          . It stays in the records, crossed out, and no longer counts. See it
          again with “Show removed shifts”.
        </DialogDescription>
      </DialogHeader>
      <ReasonField value={reason} onChange={setReason} suggestions={REASONS} />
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
        <Button
          type="submit"
          variant="destructive"
          className="h-11 px-5 text-base"
          disabled={saving}
        >
          {saving ? "Removing…" : "Remove shift"}
        </Button>
      </DialogFooter>
    </form>
  );
}

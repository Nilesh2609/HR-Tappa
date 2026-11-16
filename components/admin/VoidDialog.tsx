"use client";

import { useT } from "@/components/LanguageProvider";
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
  const t = useT();
  const REASONS = [t("Duplicate tap"), t("Tapped by mistake"), t("Not a real shift")];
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
      toast.success(t("Removed {name}'s shift", { name: shift.name }));
      onDone();
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t("Remove this shift?")}</DialogTitle>
        <DialogDescription>
          {t(
            "{name}, {date} {from} – {to}. It stays in the records, crossed out, and no longer counts. See it again with “Show removed shifts”.",
            {
              name: shift.name,
              date: formatDateKey(berlinDateKey(shift.clockIn)),
              from: formatTime(shift.clockIn),
              to:
                shift.clockOut !== undefined
                  ? formatTime(shift.clockOut)
                  : t("no clock-out time"),
            },
          )}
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
          {t("Cancel")}
        </Button>
        <Button
          type="submit"
          variant="destructive"
          className="h-11 px-5 text-base"
          disabled={saving}
        >
          {saving ? t("Removing…") : t("Remove shift")}
        </Button>
      </DialogFooter>
    </form>
  );
}

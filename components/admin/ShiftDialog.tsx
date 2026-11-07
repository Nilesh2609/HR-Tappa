"use client";

import { useMutation } from "convex/react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { errorMessage } from "@/lib/errors";
import {
  addDays,
  berlinDateKey,
  berlinToUtc,
  formatDateKey,
  formatDuration,
  formatTime,
} from "@/lib/time";

export type EditableShift = {
  _id: Id<"shifts">;
  name: string;
  clockIn: number;
  clockOut?: number;
};

export type ShiftDialogMode =
  | {
      kind: "add";
      employees: {
        _id: Id<"employees">;
        name: string;
        homeLocationId?: Id<"locations">;
      }[];
      places: { _id: Id<"locations">; name: string }[];
      defaultPlace?: Id<"locations">; // e.g. the place filter that's on
      defaultEmployee?: Id<"employees">; // e.g. "Not clocked in" on the dashboard
      // Planned start (dashboard "Not clocked in"): fills in the clock-in; still working
      // is ticked while the planned shift hasn't ended.
      planned?: { start: number; end: number; now: number };
      today: string;
    }
  | { kind: "edit"; shift: EditableShift };

const REASONS = [
  "Forgot to clock out",
  "Forgot to clock in",
  "Phone battery dead",
  "Wrong time",
];

/** Add a manual shift, or edit one. Always asks for a reason (audit trail, rule 7). */
export function ShiftDialog({
  mode,
  onClose,
}: {
  mode: ShiftDialogMode | null; // null = closed
  onClose: () => void;
}) {
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {/* The popup unmounts when closed, so the form starts fresh on every open. */}
        {mode !== null && <ShiftForm mode={mode} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ShiftForm({
  mode,
  onDone,
}: {
  mode: ShiftDialogMode;
  onDone: () => void;
}) {
  const edit = useMutation(api.shifts.edit);
  const addManual = useMutation(api.shifts.addManual);

  const shift = mode.kind === "edit" ? mode.shift : null;
  const planned = mode.kind === "add" ? mode.planned : undefined;
  const startKey = shift
    ? berlinDateKey(shift.clockIn)
    : planned
      ? berlinDateKey(planned.start)
      : mode.kind === "add"
        ? mode.today
        : "";
  const noClockOut = shift !== null && shift.clockOut === undefined;
  const [employeeId, setEmployeeId] = useState<string>(
    mode.kind === "add" ? (mode.defaultEmployee ?? "") : "",
  );
  const places = mode.kind === "add" ? mode.places : [];
  const [placeId, setPlaceId] = useState<string>(
    mode.kind === "add"
      ? (mode.defaultPlace ?? (places.length === 1 ? places[0]._id : ""))
      : "",
  );
  const [placeTouched, setPlaceTouched] = useState(false);
  const [inDate, setInDate] = useState(startKey);
  const [inTime, setInTime] = useState(
    shift
      ? formatTime(shift.clockIn)
      : planned
        ? formatTime(planned.start)
        : "",
  );
  const [outDate, setOutDate] = useState(
    shift?.clockOut !== undefined ? berlinDateKey(shift.clockOut) : startKey,
  );
  const [outTime, setOutTime] = useState(
    shift?.clockOut !== undefined ? formatTime(shift.clockOut) : "",
  );
  const [stillWorking, setStillWorking] = useState(
    planned !== undefined && planned.now < planned.end,
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Preview only; the server does the real conversion and checks.
  const inMs = inTime ? berlinToUtc(inDate, inTime) : null;
  const outMs = !stillWorking && outTime ? berlinToUtc(outDate, outTime) : null;
  const preview =
    inMs !== null && outMs !== null
      ? outMs > inMs
        ? `Duration: ${formatDuration(outMs - inMs)}`
        : outDate === inDate
          ? "Clock-out is before clock-in. Ending the next day? Change the clock-out date."
          : "Clock-out must be after clock-in"
      : null;

  const employeeItems = Object.fromEntries(
    (mode.kind === "add" ? mode.employees : []).map((e) => [e._id, e.name]),
  );
  const placeItems = Object.fromEntries(places.map((p) => [p._id, p.name]));

  function chooseEmployee(id: string) {
    setEmployeeId(id);
    // Until the manager picks a place themselves, follow the person's usual place.
    const home =
      mode.kind === "add"
        ? mode.employees.find((e) => e._id === id)?.homeLocationId
        : undefined;
    if (!placeTouched && home !== undefined) setPlaceId(home);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode.kind === "add" && !employeeId)
      return setError("Choose who this shift is for");
    if (mode.kind === "add" && places.length > 0 && !placeId)
      return setError("Choose where they worked");
    if (!inTime) return setError("Enter the clock-in time");
    if (!stillWorking && !outTime)
      return setError("Enter the clock-out time, or tick “Still clocked in”");
    setSaving(true);
    const clockIn = { date: inDate, time: inTime };
    const clockOut = stillWorking
      ? undefined
      : { date: outDate, time: outTime };
    try {
      if (mode.kind === "edit") {
        await edit({ shiftId: mode.shift._id, clockIn, clockOut, reason });
        toast.success(`Saved ${mode.shift.name}'s shift`);
      } else {
        await addManual({
          employeeId: employeeId as Id<"employees">,
          ...(placeId ? { locationId: placeId as Id<"locations"> } : {}),
          clockIn,
          clockOut,
          reason,
        });
        toast.success(`Added a shift for ${employeeItems[employeeId]}`);
      }
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const field = "h-11 text-base";
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>
          {mode.kind === "add"
            ? "Add a worked shift"
            : noClockOut
              ? `Add ${mode.shift.name}'s clock-out time`
              : `Edit ${mode.shift.name}'s shift`}
        </DialogTitle>
        <DialogDescription>
          {mode.kind === "add"
            ? planned
              ? "For someone who came in but didn't tap. The planned start is filled in: change it to when they really started."
              : "For when someone worked but couldn't tap. It shows as “Added by hand”."
            : noClockOut
              ? `Clocked in ${formatDateKey(startKey)} at ${formatTime(mode.shift.clockIn)} with no clock-out time yet. Enter the time they left. The original times are kept in the history.`
              : `Recorded: ${formatDateKey(startKey)} ${formatTime(mode.shift.clockIn)} – ${formatTime(mode.shift.clockOut!)}. The original times are kept in the history.`}
        </DialogDescription>
      </DialogHeader>

      {mode.kind === "add" && (
        <div className="grid gap-2">
          <Label htmlFor="shift-employee">Person</Label>
          <Select
            items={employeeItems}
            value={employeeId || null}
            onValueChange={(v) =>
              chooseEmployee(typeof v === "string" ? v : "")
            }
          >
            <SelectTrigger id="shift-employee" className={`${field} w-full`}>
              <SelectValue placeholder="Choose a person" />
            </SelectTrigger>
            <SelectContent>
              {mode.employees.map((e) => (
                <SelectItem key={e._id} value={e._id}>
                  {e.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {mode.kind === "add" && places.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="shift-place">Worked at</Label>
          <Select
            items={placeItems}
            value={placeId || null}
            onValueChange={(v) => {
              setPlaceTouched(true);
              setPlaceId(typeof v === "string" ? v : "");
            }}
          >
            <SelectTrigger id="shift-place" className={`${field} w-full`}>
              <SelectValue placeholder="Choose a place" />
            </SelectTrigger>
            <SelectContent>
              {places.map((p) => (
                <SelectItem key={p._id} value={p._id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-sm font-medium">Clock-in</legend>
        <div className="grid gap-1">
          <Label htmlFor="in-date" className="text-muted-foreground">
            Date
          </Label>
          <Input
            id="in-date"
            type="date"
            className={field}
            value={inDate}
            required
            onChange={(e) => {
              const next = e.target.value;
              // Keep the clock-out on the same day (or the next day for night shifts).
              if (outDate === inDate || outDate === addDays(inDate, 1)) {
                setOutDate(outDate === inDate ? next : addDays(next, 1));
              }
              setInDate(next);
            }}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="in-time" className="text-muted-foreground">
            Time
          </Label>
          <Input
            id="in-time"
            type="time"
            className={field}
            value={inTime}
            required
            onChange={(e) => setInTime(e.target.value)}
          />
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3" disabled={stillWorking}>
        <legend className="mb-2 text-sm font-medium">Clock-out</legend>
        <div className="grid gap-1">
          <Label htmlFor="out-date" className="text-muted-foreground">
            Date
          </Label>
          <Input
            id="out-date"
            type="date"
            className={field}
            value={outDate}
            min={inDate}
            onChange={(e) => setOutDate(e.target.value)}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="out-time" className="text-muted-foreground">
            Time
          </Label>
          <Input
            id="out-time"
            type="time"
            className={field}
            value={outTime}
            onChange={(e) => setOutTime(e.target.value)}
          />
        </div>
      </fieldset>

      <label className="flex min-h-11 items-center gap-2 text-base">
        <input
          type="checkbox"
          className="size-5 accent-foreground"
          checked={stillWorking}
          onChange={(e) => setStillWorking(e.target.checked)}
        />
        Still clocked in (no clock-out time yet)
      </label>

      {preview && (
        <p className="text-base font-medium" aria-live="polite">
          {preview}
        </p>
      )}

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
        <Button type="submit" className="h-11 px-5 text-base" disabled={saving}>
          {saving
            ? "Saving…"
            : mode.kind === "edit"
              ? "Save changes"
              : "Add worked shift"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Required reason with one-tap suggestions (min 3 characters, checked on the server too). */
export function ReasonField({
  value,
  onChange,
  suggestions,
}: {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor="edit-reason">Reason (required)</Label>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Suggested reasons"
      >
        {suggestions.map((s) => (
          <Button
            key={s}
            type="button"
            variant={value === s ? "default" : "outline"}
            aria-pressed={value === s}
            className="h-11 px-3 text-sm"
            onClick={() => onChange(s)}
          >
            {s}
          </Button>
        ))}
      </div>
      <Input
        id="edit-reason"
        className="h-11 text-base"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        minLength={3}
        maxLength={200}
        required
        placeholder="Or type your own"
      />
    </div>
  );
}

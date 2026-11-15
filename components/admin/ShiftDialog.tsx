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
import { DateField } from "@/components/fields/DateField";
import { TimeField } from "@/components/fields/TimeField";
import { errorMessage } from "@/lib/errors";
import { endTimeHint } from "@/lib/timeInput";
import {
  addDays,
  berlinDateKey,
  berlinWallToUtc,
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
  // The night the clocks go back, 02:00–02:59 happens twice: which one (true = first).
  const [inFirst, setInFirst] = useState<boolean | undefined>(undefined);
  const [outFirst, setOutFirst] = useState<boolean | undefined>(undefined);

  // Preview only; the server does the real conversion and checks. An unchanged field keeps
  // the stored time (seconds and summer/winter time included), as on the server.
  const toMs = (
    date: string,
    time: string,
    keep: number | undefined,
    first: boolean | undefined,
  ) => {
    const ms = berlinWallToUtc(date, time, { keep, first });
    return typeof ms === "number" ? ms : null;
  };
  const inRepeated =
    inTime !== "" &&
    berlinWallToUtc(inDate, inTime, { keep: shift?.clockIn }) === "repeated";
  const outRepeated =
    !stillWorking &&
    outTime !== "" &&
    berlinWallToUtc(outDate, outTime, { keep: shift?.clockOut }) ===
      "repeated";
  const inMs = inTime ? toMs(inDate, inTime, shift?.clockIn, inFirst) : null;
  const outMs =
    !stillWorking && outTime
      ? toMs(outDate, outTime, shift?.clockOut, outFirst)
      : null;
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
    if ((inRepeated && inFirst === undefined) || (outRepeated && outFirst === undefined))
      return setError("Pick which of the two times you mean (the clocks go back that night)");
    setSaving(true);
    const clockIn = {
      date: inDate,
      time: inTime,
      ...(inRepeated ? { first: inFirst } : {}),
    };
    const clockOut = stillWorking
      ? undefined
      : {
          date: outDate,
          time: outTime,
          ...(outRepeated ? { first: outFirst } : {}),
        };
    try {
      if (mode.kind === "edit") {
        await edit({
          shiftId: mode.shift._id,
          clockIn,
          clockOut,
          reason,
          // The times this dialog was opened with: refused if the shift changed meanwhile.
          seen: { clockIn: mode.shift.clockIn, clockOut: mode.shift.clockOut },
        });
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
              : `Recorded: ${formatDateKey(startKey)} ${formatTime(mode.shift.clockIn)} – ${formatTime(mode.shift.clockOut!)}${berlinDateKey(mode.shift.clockOut!) !== startKey ? " next day" : ""}. The original times are kept in the history.`}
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

      {/* Date over time on phones; side by side from 640px (the dialog is 576px wide). */}
      <fieldset className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <legend className="label-mono mb-2 text-xs">Clock-in</legend>
        <div className="grid min-w-0 gap-1">
          <Label htmlFor="in-date" className="text-muted-foreground">
            Date
          </Label>
          <DateField
            id="in-date"
            label="Clock-in date"
            value={inDate}
            onChange={(next) => {
              // Keep the clock-out on the same day (or the next day for night shifts).
              if (outDate === inDate || outDate === addDays(inDate, 1)) {
                setOutDate(outDate === inDate ? next : addDays(next, 1));
              }
              setInDate(next);
            }}
          />
        </div>
        <div className="grid min-w-0 gap-1">
          <Label htmlFor="in-time" className="text-muted-foreground">
            Time
          </Label>
          <TimeField
            id="in-time"
            value={inTime}
            required
            onChange={setInTime}
          />
        </div>
        {inRepeated && (
          <RepeatedTimePick
            name="in-which"
            time={inTime}
            value={inFirst}
            onChange={setInFirst}
          />
        )}
      </fieldset>

      <fieldset
        className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]"
        disabled={stillWorking}
      >
        <legend className="label-mono mb-2 text-xs">Clock-out</legend>
        <div className="grid min-w-0 gap-1">
          <Label htmlFor="out-date" className="text-muted-foreground">
            Date
          </Label>
          <DateField
            id="out-date"
            label="Clock-out date"
            value={outDate}
            min={inDate}
            disabled={stillWorking}
            onChange={setOutDate}
          />
        </div>
        <div className="grid min-w-0 gap-1">
          <Label htmlFor="out-time" className="text-muted-foreground">
            Time
          </Label>
          <TimeField
            id="out-time"
            value={outTime}
            near={inTime}
            disabled={stillWorking}
            hint={(t) =>
              inTime && outDate === inDate && t > inTime
                ? endTimeHint(inTime, t)
                : null
            }
            onChange={setOutTime}
          />
        </div>
        {outRepeated && (
          <RepeatedTimePick
            name="out-which"
            time={outTime}
            value={outFirst}
            onChange={setOutFirst}
          />
        )}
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

/**
 * The night the clocks go back (last Sunday of October), 02:00–02:59 happens twice. The
 * admin picks which one; nothing is guessed, because a wrong guess changes the hours by 1h.
 */
function RepeatedTimePick({
  name,
  time,
  value,
  onChange,
}: {
  name: string;
  time: string;
  value: boolean | undefined;
  onChange: (first: boolean) => void;
}) {
  return (
    <div role="radiogroup" aria-label={`Which ${time}?`} className="grid gap-1 sm:col-span-2">
      <p className="text-sm">
        {time} happens twice that night (the clocks go back). Which one?
      </p>
      {[
        { first: true, label: `First ${time} (summer time, before the change)` },
        { first: false, label: `Second ${time} (winter time, after the change)` },
      ].map((o) => (
        <label key={String(o.first)} className="flex min-h-11 items-center gap-2 text-base">
          <input
            type="radio"
            name={name}
            className="size-5 accent-foreground"
            checked={value === o.first}
            onChange={() => onChange(o.first)}
          />
          {o.label}
        </label>
      ))}
    </div>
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

"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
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
import { dayBreakdown } from "@/lib/breaks";
import {
  addDays,
  berlinDateKey,
  berlinEndToUtc,
  berlinWallToUtc,
  formatDateKey,
  formatDuration,
  formatTime,
  berlinToUtcOptions,
} from "@/lib/time";

export type EditableShift = {
  _id: Id<"shifts">;
  name: string;
  clockIn: number;
  clockOut?: number;
  // Set when the caller knows the shift's breaks (the Timesheet): the dialog then shows and
  // saves them. Without it (dashboard "Add clock-out time") breaks are left as they are.
  breaksKnown?: boolean;
  breaks?: { start: number; end?: number }[];
  declaredBreakMin?: number;
};

type BreakInput = { start: string; end: string };

/** A typed break time inside the shift: its start date or the next day (night shifts). */
function breakMs(time: string, date: string, from: number | null, to: number | null) {
  if (from === null) return null;
  for (const d of [date, addDays(date, 1)])
    for (const ms of berlinToUtcOptions(d, time))
      if (ms >= from - 60_000 && (to === null || ms <= to)) return ms;
  return null;
}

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
  const [outTime, setOutTime] = useState(
    shift?.clockOut !== undefined ? formatTime(shift.clockOut) : "",
  );
  const [stillWorking, setStillWorking] = useState(
    planned !== undefined && planned.now < planned.end,
  );
  const [reason, setReason] = useState("");
  const editsBreaks = mode.kind === "add" || shift?.breaksKnown === true;
  const [breaks, setBreaks] = useState<BreakInput[]>(
    (shift?.breaks ?? []).map((b) => ({
      start: formatTime(b.start),
      end: b.end === undefined ? "" : formatTime(b.end),
    })),
  );
  // Minutes the worker said on the receipt ("Break taken?"); "" = not set.
  const [declared, setDeclared] = useState<string>(
    shift?.declaredBreakMin !== undefined ? String(shift.declaredBreakMin) : "",
  );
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
  const inMs = inTime ? toMs(inDate, inTime, shift?.clockIn, inFirst) : null;
  // One date for the shift (rule 3: it belongs to the day it started). A clock-out that
  // isn't after the clock-in means the next day (night shift), as on the Schedule; the
  // server decides the same way (`berlinEndToUtc`).
  const end =
    !stillWorking && outTime
      ? inMs !== null
        ? berlinEndToUtc(inMs, inDate, outTime, {
            keep: shift?.clockOut,
            first: outFirst,
          })
        : {
            ms: null,
            date: outTime <= inTime ? addDays(inDate, 1) : inDate,
          }
      : null;
  const outDate = end?.date ?? inDate;
  const outNextDay = outDate !== inDate;
  const outRepeated =
    end !== null &&
    berlinWallToUtc(outDate, outTime, { keep: shift?.clockOut }) === "repeated";
  const outMs = typeof end?.ms === "number" ? end.ms : null;
  // Paid time preview for this shift on its own (the server counts the whole day).
  const typedBreaks = breaks
    .map((b) => ({
      start: breakMs(b.start, inDate, inMs, outMs),
      end: b.end ? breakMs(b.end, inDate, inMs, outMs) : undefined,
    }))
    .filter((b): b is { start: number; end: number | undefined } => b.start !== null)
    .map((b) => ({ start: b.start, end: b.end ?? undefined }));
  const paid =
    inMs !== null && outMs !== null && outMs > inMs
      ? dayBreakdown(
          [
            {
              clockIn: inMs,
              clockOut: outMs,
              breaks: typedBreaks,
              declaredBreakMin: declared === "" ? undefined : Number(declared),
            },
          ],
          outMs,
        )
      : null;
  const preview =
    inMs !== null && outMs !== null
      ? outMs > inMs
        ? `Duration: ${formatDuration(outMs - inMs)}${outNextDay ? ` · ends the next day (${formatDateKey(outDate)})` : ""}${
            paid && paid.breakMs > 0
              ? ` · paid ${formatDuration(paid.netMs)} (${formatDuration(paid.breakMs)} break${paid.legalMs > 0 ? ", incl. legal minimum" : ""})`
              : ""
          }`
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
    if (editsBreaks && breaks.some((b) => !b.start || (!b.end && !stillWorking)))
      return setError("Fill in both times of every break, or remove the empty one");
    if (declared !== "" && !/^\d{1,3}$/.test(declared))
      return setError("Declared break: whole minutes, e.g. 30");
    setSaving(true);
    const breakArgs = editsBreaks
      ? {
          breaks: breaks.map((b) => (b.end ? { start: b.start, end: b.end } : { start: b.start })),
        }
      : {};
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
          seen: {
            clockIn: mode.shift.clockIn,
            clockOut: mode.shift.clockOut,
            ...(editsBreaks
              ? {
                  breaks: (mode.shift.breaks ?? []).map((b) => ({
                    start: b.start,
                    end: b.end,
                  })),
                }
              : {}),
          },
          ...breakArgs,
          ...(editsBreaks
            ? { declaredBreakMin: declared === "" ? null : Number(declared) }
            : {}),
        });
        toast.success(`Saved ${mode.shift.name}'s shift`);
      } else {
        await addManual({
          employeeId: employeeId as Id<"employees">,
          ...(placeId ? { locationId: placeId as Id<"locations"> } : {}),
          clockIn,
          clockOut,
          reason,
          ...breakArgs,
          ...(declared !== "" ? { declaredBreakMin: Number(declared) } : {}),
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

      <div className="grid min-w-0 gap-2">
        <Label htmlFor="in-date">Date (the day it started)</Label>
        <DateField
          id="in-date"
          label="Shift date"
          value={inDate}
          onChange={setInDate}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor="in-time">Clock-in</Label>
          <TimeField
            id="in-time"
            value={inTime}
            required
            onChange={setInTime}
          />
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor="out-time" className="flex items-center gap-2">
            Clock-out
            {outNextDay && (
              <span className="font-sans text-xs leading-none font-semibold normal-case tracking-normal text-foreground">
                +1 day
              </span>
            )}
          </Label>
          <TimeField
            id="out-time"
            value={outTime}
            near={inTime}
            disabled={stillWorking}
            hint={(t) => (inTime ? endTimeHint(inTime, t) : null)}
            onChange={setOutTime}
          />
        </div>
        {inRepeated && (
          <RepeatedTimePick
            name="in-which"
            label="Clock-in"
            time={inTime}
            value={inFirst}
            onChange={setInFirst}
          />
        )}
        {outRepeated && (
          <RepeatedTimePick
            name="out-which"
            label="Clock-out"
            time={outTime}
            value={outFirst}
            onChange={setOutFirst}
          />
        )}
      </div>

      <label className="flex min-h-11 items-center gap-2 text-base">
        <input
          type="checkbox"
          className="size-5 accent-foreground"
          checked={stillWorking}
          onChange={(e) => setStillWorking(e.target.checked)}
        />
        Still clocked in (no clock-out time yet)
      </label>

      {editsBreaks && (
        <fieldset className="grid gap-2 border-t border-border pt-3">
          <legend className="label-mono float-left mb-1 text-sm">
            Breaks (not paid)
          </legend>
          {breaks.length === 0 && (
            <p className="clear-left text-sm text-muted-foreground">
              No breaks recorded. Over 6 hours, the legal minimum (30 min, 45
              min over 9 hours) is taken off anyway.
            </p>
          )}
          {breaks.map((b, i) => (
            <div
              key={i}
              className="clear-left grid grid-cols-[1fr_1fr_auto] items-end gap-3"
            >
              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`break-${i}-start`}>Break {i + 1} start</Label>
                <TimeField
                  id={`break-${i}-start`}
                  value={b.start}
                  near={inTime}
                  onChange={(v) =>
                    setBreaks((list) =>
                      list.map((x, j) => (j === i ? { ...x, start: v } : x)),
                    )
                  }
                />
              </div>
              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`break-${i}-end`}>End</Label>
                <TimeField
                  id={`break-${i}-end`}
                  value={b.end}
                  near={b.start}
                  onChange={(v) =>
                    setBreaks((list) =>
                      list.map((x, j) => (j === i ? { ...x, end: v } : x)),
                    )
                  }
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                className="size-11 p-0"
                aria-label={`Remove break ${i + 1}`}
                title="Remove this break"
                onClick={() => setBreaks((list) => list.filter((_, j) => j !== i))}
              >
                <X aria-hidden className="size-5" />
              </Button>
            </div>
          ))}
          <div className="clear-left flex flex-wrap items-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 px-3 text-sm"
              onClick={() => setBreaks((list) => [...list, { start: "", end: "" }])}
            >
              <Plus aria-hidden className="size-4" /> Add break
            </Button>
            <div className="grid gap-1">
              <Label htmlFor="declared-break">Declared (min)</Label>
              <Input
                id="declared-break"
                inputMode="numeric"
                className="h-11 w-28 text-base"
                value={declared}
                placeholder="–"
                onChange={(e) => setDeclared(e.target.value.trim())}
                aria-describedby="declared-help"
              />
            </div>
            <p id="declared-help" className="min-w-0 flex-1 basis-40 text-sm text-muted-foreground">
              What they said at clock-out (&ldquo;Break taken?&rdquo;). Empty = not said.
            </p>
          </div>
        </fieldset>
      )}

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
  label,
  time,
  value,
  onChange,
}: {
  name: string;
  label: string;
  time: string;
  value: boolean | undefined;
  onChange: (first: boolean) => void;
}) {
  return (
    <div role="radiogroup" aria-label={`${label}: which ${time}?`} className="col-span-2 grid gap-1">
      <p className="text-sm">
        {label}: {time} happens twice that night (the clocks go back). Which one?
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

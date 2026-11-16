"use client";

import { useT } from "@/components/LanguageProvider";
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
import { DateField, dayText } from "@/components/fields/DateField";
import { PlacePicker } from "@/components/fields/PlacePicker";
import { Segmented } from "@/components/Segmented";
import { Badge } from "@/components/ui/badge";
import { placeColor } from "@/components/admin/StaffStatus";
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
  locationName?: string; // where it was worked: the colour tag in the header
};

/** The receipt's "Break taken?" answers, one tap each in the dialog (minutes). */
const DECLARED_CHOICES = ["0", "15", "30", "45"];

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
  const t = useT();
  const REASONS = [
    t("Forgot to clock out"),
    t("Forgot to clock in"),
    t("Phone battery dead"),
    t("Wrong time"),
  ];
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
        ? `${t("Duration: {d}", { d: formatDuration(outMs - inMs) })}${
            outNextDay
              ? ` · ${t("ends the next day ({date})", { date: formatDateKey(outDate) })}`
              : ""
          }${
            paid && paid.breakMs > 0
              ? ` · ${(paid.legalMs > 0
                  ? t("paid {net} ({brk} break, incl. legal minimum)", {
                      net: formatDuration(paid.netMs),
                      brk: formatDuration(paid.breakMs),
                    })
                  : t("paid {net} ({brk} break)", {
                      net: formatDuration(paid.netMs),
                      brk: formatDuration(paid.breakMs),
                    }))}`
              : ""
          }`
        : t("Clock-out must be after clock-in")
      : null;

  const employeeItems = Object.fromEntries(
    (mode.kind === "add" ? mode.employees : []).map((e) => [e._id, e.name]),
  );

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
      return setError(t("Choose who this shift is for"));
    if (mode.kind === "add" && places.length > 0 && !placeId)
      return setError(t("Choose where they worked"));
    if (!inTime) return setError(t("Enter the clock-in time"));
    if (!stillWorking && !outTime)
      return setError(t("Enter the clock-out time, or tick “Still clocked in”"));
    if ((inRepeated && inFirst === undefined) || (outRepeated && outFirst === undefined))
      return setError(
        t("Pick which of the two times you mean (the clocks go back that night)"),
      );
    if (editsBreaks && breaks.some((b) => !b.start || (!b.end && !stillWorking)))
      return setError(
        t("Fill in both times of every break, or remove the empty one"),
      );
    if (declared !== "" && !/^\d{1,3}$/.test(declared))
      return setError(t("Declared break: whole minutes, e.g. 30"));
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
        toast.success(t("Saved {name}'s shift", { name: mode.shift.name }));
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
        toast.success(
          t("Added a shift for {name}", { name: employeeItems[employeeId] }),
        );
      }
      onDone();
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setSaving(false);
    }
  }

  const field = "h-11 text-base";
  // Header like the Plan dialog: the place as its colour tag + the day in bold.
  const placeName =
    mode.kind === "add"
      ? places.find((p) => p._id === placeId)?.name
      : mode.shift.locationName;
  // The quiet note under the header (same style as the Plan dialog's Note).
  const note =
    mode.kind === "add"
      ? planned
        ? t(
            "For someone who came in but didn't tap. The planned start is filled in: change it to when they really started.",
          )
        : t("For when someone worked but couldn't tap. It shows as “Added by hand”.")
      : noClockOut
        ? t(
            "Clocked in {date} at {time} with no clock-out time yet. Enter the time they left. The original times are kept in the history.",
            {
              date: formatDateKey(startKey),
              time: formatTime(mode.shift.clockIn),
            },
          )
        : berlinDateKey(mode.shift.clockOut!) !== startKey
          ? t(
              "Recorded: {date} {from} – {to} next day. The original times are kept in the history.",
              {
                date: formatDateKey(startKey),
                from: formatTime(mode.shift.clockIn),
                to: formatTime(mode.shift.clockOut!),
              },
            )
          : t(
              "Recorded: {date} {from} – {to}. The original times are kept in the history.",
              {
                date: formatDateKey(startKey),
                from: formatTime(mode.shift.clockIn),
                to: formatTime(mode.shift.clockOut!),
              },
            );
  // Declared break: the receipt's answers as one segmented row; any other number (an admin
  // typed 20 or 60) goes in the small "Other" field next to it.
  const declaredCustom = declared !== "" && !DECLARED_CHOICES.includes(declared);
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>
          {mode.kind === "add"
            ? t("Add worked shift")
            : noClockOut
              ? t("Add {name}'s clock-out time", { name: mode.shift.name })
              : t("Edit {name}'s shift", { name: mode.shift.name })}
        </DialogTitle>
        <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground">
          {placeName && (
            <Badge
              variant="outline"
              className={`h-7 px-2.5 text-xs ${placeColor(placeName)}`}
            >
              {placeName}
            </Badge>
          )}
          {inDate && (
            <span className="text-lg font-bold tabular-nums">
              {dayText(inDate, t.locale)}
            </span>
          )}
        </DialogDescription>
      </DialogHeader>

      <p role="note" className="-mt-1 border-l-4 border-foreground pl-2 text-sm">
        <span className="label-mono text-xs font-bold">{t("Note:")}</span> {note}
      </p>

      {mode.kind === "add" && places.length > 1 && (
        <PlacePicker
          label={t("Worked at")}
          places={places}
          value={placeId as Id<"locations"> | ""}
          onChange={(id) => {
            setPlaceTouched(true);
            setPlaceId(id);
          }}
        />
      )}

      {/* Who and Date side by side from 640px (the dialog is 576px wide); stacked on phones. */}
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
        {mode.kind === "add" && (
          <div className="grid min-w-0 content-start gap-2">
            <Label htmlFor="shift-employee">{t("Who")}</Label>
            <Select
              items={employeeItems}
              value={employeeId || null}
              onValueChange={(v) =>
                chooseEmployee(typeof v === "string" ? v : "")
              }
            >
              <SelectTrigger id="shift-employee" className={`${field} w-full`}>
                <SelectValue placeholder={t("Choose a person")} />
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
        <div className="grid min-w-0 content-start gap-2">
          <Label htmlFor="in-date">{t("Date (the day it started)")}</Label>
          <DateField
            id="in-date"
            label={t("Shift date")}
            value={inDate}
            onChange={setInDate}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor="in-time">{t("Clock-in")}</Label>
          <TimeField
            id="in-time"
            value={inTime}
            required
            onChange={setInTime}
          />
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor="out-time" className="flex items-center gap-2">
            {t("Clock-out")}
            {outNextDay && (
              <span className="font-sans text-xs leading-none font-semibold normal-case tracking-normal text-foreground">
                {t("+1 day")}
              </span>
            )}
          </Label>
          <TimeField
            id="out-time"
            value={outTime}
            near={inTime}
            disabled={stillWorking}
            hint={(time) => (inTime ? endTimeHint(inTime, time, t) : null)}
            onChange={setOutTime}
          />
          {/* Under Clock-out, like "End not fixed" under End in the Plan dialog. */}
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-foreground"
              checked={stillWorking}
              onChange={(e) => setStillWorking(e.target.checked)}
            />
            {t("Still clocked in")}
          </label>
        </div>
        {inRepeated && (
          <RepeatedTimePick
            name="in-which"
            label={t("Clock-in")}
            time={inTime}
            value={inFirst}
            onChange={setInFirst}
          />
        )}
        {outRepeated && (
          <RepeatedTimePick
            name="out-which"
            label={t("Clock-out")}
            time={outTime}
            value={outFirst}
            onChange={setOutFirst}
          />
        )}
      </div>

      {editsBreaks && (
        <div
          role="group"
          aria-labelledby="breaks-title"
          aria-describedby="breaks-help"
          className="grid gap-2 border-t border-foreground pt-1"
        >
          <div className="flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1">
            <span id="breaks-title" className="label-mono text-xs font-bold">
              {t("Breaks (not paid)")}
            </span>
            <span id="breaks-help" className="text-xs text-muted-foreground">
              {t("Over 6h the legal minimum is taken off anyway.")}
            </span>
          </div>
          {breaks.map((b, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3"
            >
              <div className="grid min-w-0 gap-1">
                <Label
                  htmlFor={`break-${i}-start`}
                  className={i > 0 ? "sr-only" : undefined}
                >
                  <span className="sr-only">{t("Break {n}", { n: i + 1 })} </span>
                  {t("Start")}
                </Label>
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
                <Label
                  htmlFor={`break-${i}-end`}
                  className={i > 0 ? "sr-only" : undefined}
                >
                  <span className="sr-only">{t("Break {n}", { n: i + 1 })} </span>
                  {t("End")}
                </Label>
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
                className="size-11 p-0 hover:text-brand"
                aria-label={t("Remove break {n}", { n: i + 1 })}
                title={t("Remove this break")}
                onClick={() => setBreaks((list) => list.filter((_, j) => j !== i))}
              >
                <X aria-hidden className="size-5" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-2 px-3 text-sm"
              onClick={() => {
                setBreaks((list) => [...list, { start: "", end: "" }]);
                const n = breaks.length;
                requestAnimationFrame(() =>
                  document.getElementById(`break-${n}-start`)?.focus(),
                );
              }}
            >
              <Plus aria-hidden className="size-4" /> {t("Add break")}
            </Button>
            <div className="grid gap-1">
              <span id="declared-label" className="label-mono text-xs">
                {t("Declared at clock-out")}
              </span>
              <div className="flex items-center gap-2">
                <Segmented
                  label={t("Declared at clock-out")}
                  value={declared}
                  onChange={setDeclared}
                  options={[
                    { value: "", label: "–" },
                    ...DECLARED_CHOICES.map((m) => ({
                      value: m,
                      label: m === "0" ? t("None") : `${m}m`,
                    })),
                  ]}
                />
                <Input
                  id="declared-break"
                  inputMode="numeric"
                  aria-label={t("Other (minutes)")}
                  title={t("Other (minutes)")}
                  className={`h-11 w-16 px-2 text-base tabular-nums ${declaredCustom ? "outline-2 outline-offset-[-2px] outline-foreground" : ""}`}
                  value={declaredCustom ? declared : ""}
                  placeholder={t("min")}
                  onChange={(e) => setDeclared(e.target.value.trim())}
                />
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("“–” = they didn't say (“Break taken?” on the receipt).")}
          </p>
        </div>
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
          {t("Cancel")}
        </Button>
        {/* Maroon main button, as in the Plan dialog (Nilesh 2026-11-16, same exception to
            "everyday buttons are black"). */}
        <Button
          type="submit"
          variant="brand"
          className="h-11 px-5 text-base"
          disabled={saving}
        >
          {saving
            ? t("Saving…")
            : mode.kind === "edit"
              ? t("Save changes")
              : t("Add worked shift")}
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
  const t = useT();
  return (
    <div
      role="radiogroup"
      aria-label={t("{label}: which {time}?", { label, time })}
      className="col-span-2 grid gap-1"
    >
      <p className="text-sm">
        {t("{label}: {time} happens twice that night (the clocks go back). Which one?", {
          label,
          time,
        })}
      </p>
      {[
        { first: true, label: t("First {time} (summer time, before the change)", { time }) },
        { first: false, label: t("Second {time} (winter time, after the change)", { time }) },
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
  const t = useT();
  return (
    <div className="grid gap-2">
      <Label htmlFor="edit-reason">{t("Reason (required)")}</Label>
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={t("Suggested reasons")}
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
        placeholder={t("Or type your own")}
      />
    </div>
  );
}

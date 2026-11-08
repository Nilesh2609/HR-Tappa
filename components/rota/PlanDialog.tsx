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
  STATUS_LABELS,
  type StaffStatus,
} from "@/components/admin/StaffStatus";
import {
  addDays,
  berlinToUtc,
  formatDateKey,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";

export type PlanPerson = {
  _id: Id<"employees">;
  name: string;
  jobId?: Id<"jobs">; // their usual job
  note?: string; // private note, shown while planning (e.g. "No late shifts on Fridays")
  status?: StaffStatus; // on vacation / sick … shown as a warning
  active?: boolean; // false = deactivated (only listed so their old shift shows who it was)
};
export type PlanJob = { _id: Id<"jobs">; name: string };
/** A shift already planned (any place), to show who is busy on the chosen day. */
export type PlannedElsewhere = {
  _id: Id<"plannedShifts">;
  employeeId: Id<"employees">;
  date: string;
  start: number;
  end: number;
  placeName: string;
};
const NO_JOB = "none";

export type PlanDialogMode =
  | {
      kind: "add";
      placeId: Id<"locations">;
      placeName: string;
      date: string;
      employeeId?: Id<"employees">;
    }
  | {
      kind: "edit";
      placeName: string;
      plan: {
        _id: Id<"plannedShifts">;
        employeeId: Id<"employees">;
        date: string;
        start: number;
        end: number;
        jobId?: Id<"jobs">;
        absenceReason?: string; // marked "Not coming" on the dashboard
      };
    };

// One-tap common shifts. Times can still be typed freely.
const PRESETS = [
  { label: "Early", start: "06:30", end: "14:30" },
  { label: "Lunch", start: "10:00", end: "15:30" },
  { label: "Late", start: "14:00", end: "22:00" },
  { label: "Evening", start: "16:00", end: "23:00" },
  { label: "Night", start: "22:00", end: "06:30" },
];

/** Plan a shift, or change / remove a planned one. */
export function PlanDialog({
  mode,
  people,
  jobs,
  planned,
  loadedDays,
  isAdmin,
  onClose,
  onPlanAnother,
}: {
  mode: PlanDialogMode | null; // null = closed
  people: PlanPerson[];
  jobs: PlanJob[];
  planned: PlannedElsewhere[]; // every plan of the loaded week, all places
  loadedDays: string[]; // the days `planned` covers (other days: no "free / planned" hints)
  isAdmin: boolean; // admins can add people under Staff; managers can't
  onClose: () => void;
  // From a planned shift: plan a second one for the same person and day (split days).
  onPlanAnother?: (employeeId: Id<"employees">, date: string) => void;
}) {
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {/* The popup unmounts when closed, so the form starts fresh on every open. */}
        {mode !== null && (
          <PlanForm
            // A new key when switching from "change" to "plan another", so the form starts fresh.
            key={mode.kind === "edit" ? mode.plan._id : `add-${mode.date}`}
            mode={mode}
            people={people}
            jobs={jobs}
            planned={planned}
            loadedDays={loadedDays}
            isAdmin={isAdmin}
            onDone={onClose}
            onPlanAnother={onPlanAnother}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PlanForm({
  mode,
  people,
  jobs,
  planned,
  loadedDays,
  isAdmin,
  onDone,
  onPlanAnother,
}: {
  mode: PlanDialogMode;
  people: PlanPerson[];
  jobs: PlanJob[];
  planned: PlannedElsewhere[];
  loadedDays: string[];
  isAdmin: boolean;
  onDone: () => void;
  onPlanAnother?: (employeeId: Id<"employees">, date: string) => void;
}) {
  const add = useMutation(api.rota.add);
  const update = useMutation(api.rota.update);
  const remove = useMutation(api.rota.remove);
  const plan = mode.kind === "edit" ? mode.plan : null;

  const [employeeId, setEmployeeId] = useState<string>(
    plan?.employeeId ?? (mode.kind === "add" ? (mode.employeeId ?? "") : ""),
  );
  const [date, setDate] = useState(
    plan ? plan.date : mode.kind === "add" ? mode.date : "",
  );
  const [start, setStart] = useState(plan ? formatTime(plan.start) : "");
  const [end, setEnd] = useState(plan ? formatTime(plan.end) : "");
  // Job for this shift: starts as the person's usual job and follows the person chosen,
  // until the planner picks a job themselves.
  const usualJob = (id: string) =>
    people.find((p) => p._id === id)?.jobId ?? NO_JOB;
  const [job, setJob] = useState<string>(
    plan ? (plan.jobId ?? NO_JOB) : usualJob(employeeId),
  );
  const [jobTouched, setJobTouched] = useState(plan !== null);
  const jobItems: Record<string, string> = { [NO_JOB]: "No job" };
  for (const j of jobs) jobItems[j._id] = j.name;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Preview only; the server does the real conversion and checks.
  const nextDay = start !== "" && end !== "" && end <= start;
  const startMs = start ? berlinToUtc(date, start) : null;
  const endMs = end
    ? berlinToUtc(nextDay ? addDays(date, 1) : date, end)
    : null;
  const preview =
    startMs !== null && endMs !== null
      ? `${formatDuration(endMs - startMs)}${nextDay ? " · ends the next day" : ""}`
      : null;

  const personItems = Object.fromEntries(people.map((p) => [p._id, p.name]));
  const who = personItems[employeeId] ?? "someone";
  const chosenPerson = people.find((p) => p._id === employeeId);

  // Each person's state on the chosen day, from the week already loaded: their other shifts
  // that day (any place), else their status, else free. Free people come first.
  const dayKnown = loadedDays.includes(date);
  const stateOf = (p: PlanPerson): { rank: number; text: string } | null => {
    if (!dayKnown) return null;
    const busy = planned
      .filter(
        (x) =>
          x.employeeId === p._id &&
          x.date === date &&
          !(plan && x._id === plan._id),
      )
      .sort((a, b) => a.start - b.start);
    if (busy.length > 0)
      return {
        rank: 1,
        text: `Planned ${busy
          .map(
            (x) => `${formatTime(x.start)}–${formatTime(x.end)} ${x.placeName}`,
          )
          .join(", ")}`,
      };
    if (p.active === false) return { rank: 3, text: "Deactivated" };
    if (p.status && p.status !== "working")
      return { rank: 2, text: STATUS_LABELS[p.status] };
    return { rank: 0, text: "Free" };
  };
  const whoList = people
    .map((p) => ({ p, state: stateOf(p) }))
    .sort(
      (a, b) =>
        (a.state?.rank ?? 0) - (b.state?.rank ?? 0) ||
        a.p.name.localeCompare(b.p.name),
    );

  // "Save and plan another": after saving, the same day, place and times stay; only the
  // person (and their job) is cleared, so a whole team can be planned in one go.
  const [another, setAnother] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!employeeId) return setError("Choose who works this shift");
    if (!start || !end) return setError("Enter the start and end time");
    const keepOpen =
      mode.kind === "add" &&
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
        "another";
    setSaving(true);
    const args = {
      employeeId: employeeId as Id<"employees">,
      date,
      start,
      end,
      ...(job !== NO_JOB ? { jobId: job as Id<"jobs"> } : {}),
    };
    try {
      if (mode.kind === "edit") {
        await update({ id: mode.plan._id, ...args });
        toast.success(`Saved ${who}'s planned shift`);
      } else {
        await add({ ...args, locationId: mode.placeId });
        toast.success(`Planned ${who} · ${start}–${end}`);
        if (keepOpen) {
          setAnother(true);
          setEmployeeId("");
          setJob(NO_JOB);
          setJobTouched(false);
          document.getElementById("plan-person")?.focus();
          return;
        }
      }
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function onRemove() {
    if (mode.kind !== "edit") return;
    setSaving(true);
    try {
      await remove({ id: mode.plan._id });
      toast.success(`Removed ${who}'s planned shift`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  const field = "h-11 text-base";
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>
          {mode.kind === "edit" ? "Change planned shift" : "Plan a shift"}
        </DialogTitle>
        <DialogDescription>
          {mode.placeName}
          {date &&
            ` · ${formatWeekday(berlinToUtc(date, "12:00") ?? 0)} ${formatDateKey(date)}`}
        </DialogDescription>
      </DialogHeader>

      {another && !employeeId && (
        <p
          aria-live="polite"
          className="border-l-2 border-foreground pl-2 text-sm"
        >
          Saved. Choose the next person for this day, or close when you&apos;re
          done.
        </p>
      )}

      <div className="grid gap-2">
        <Label htmlFor="plan-person">Who</Label>
        <Select
          items={personItems}
          value={employeeId || null}
          onValueChange={(v) => {
            const id = typeof v === "string" ? v : "";
            setEmployeeId(id);
            if (!jobTouched) setJob(usualJob(id));
          }}
        >
          <SelectTrigger
            id="plan-person"
            aria-describedby="plan-person-help"
            className={`${field} w-full`}
          >
            <SelectValue placeholder="Choose a person" />
          </SelectTrigger>
          <SelectContent>
            {whoList.map(({ p, state }) => (
              <SelectItem
                key={p._id}
                value={p._id}
                disabled={p.active === false}
              >
                {p.name}
                {state && (
                  <span
                    className={
                      state.rank === 0
                        ? "label-mono ml-auto text-xs text-muted-foreground"
                        : "label-mono ml-auto text-xs font-bold text-brand"
                    }
                  >
                    {state.text}
                  </span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p id="plan-person-help" className="text-sm text-muted-foreground">
          {mode.kind === "edit"
            ? "To hand this shift over, pick someone else. "
            : ""}
          {dayKnown ? "The list shows who is free that day. " : ""}
          {isAdmin
            ? "Someone missing? Add them under Staff."
            : "Someone missing? An admin adds new people under Staff."}
        </p>
      </div>

      {plan?.absenceReason && (
        <p role="note" className="-mt-2 border-l-4 border-brand pl-2 text-sm">
          <span className="label-mono text-xs font-bold text-brand">
            Not coming
          </span>{" "}
          {plan.absenceReason}. Pick someone else to cover it; handing it over
          or moving it to another day clears &ldquo;Not coming&rdquo;.
        </p>
      )}
      {chosenPerson?.active === false ? (
        <p role="note" className="-mt-2 border-l-4 border-brand pl-2 text-sm">
          <span className="label-mono text-xs font-bold text-brand">
            Deactivated
          </span>{" "}
          {chosenPerson.name} can&apos;t work any more. Pick someone else, or
          remove this shift.
        </p>
      ) : chosenPerson?.status && chosenPerson.status !== "working" ? (
        <p role="note" className="-mt-2 border-l-4 border-brand pl-2 text-sm">
          <span className="label-mono text-xs font-bold text-brand">
            {STATUS_LABELS[chosenPerson.status]}
          </span>{" "}
          right now (no end date). Check before planning this shift.
        </p>
      ) : null}
      {people.find((p) => p._id === employeeId)?.note && (
        <p className="-mt-2 border-l-2 border-foreground pl-2 text-sm text-muted-foreground">
          <span className="label-mono text-xs text-foreground">Note:</span>{" "}
          {people.find((p) => p._id === employeeId)?.note}
        </p>
      )}

      {jobs.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="plan-job">Job for this shift</Label>
          <Select
            items={jobItems}
            value={job}
            onValueChange={(v) => {
              setJobTouched(true);
              setJob(typeof v === "string" ? v : NO_JOB);
            }}
          >
            <SelectTrigger id="plan-job" className={`${field} w-full`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {jobs.map((j) => (
                <SelectItem key={j._id} value={j._id}>
                  {j.name}
                </SelectItem>
              ))}
              <SelectItem value={NO_JOB}>No job</SelectItem>
            </SelectContent>
          </Select>
          {employeeId && job !== usualJob(employeeId) && (
            <p className="text-sm text-muted-foreground">
              Not their usual job ({jobItems[usualJob(employeeId)] ?? "none"}).
            </p>
          )}
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="plan-date">Day</Label>
        <Input
          id="plan-date"
          type="date"
          className={field}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
        />
      </div>

      <div className="grid gap-2">
        <span id="plan-presets" className="text-sm font-medium">
          Quick pick
        </span>
        <div
          role="group"
          aria-labelledby="plan-presets"
          className="flex flex-wrap gap-2"
        >
          {PRESETS.map((p) => {
            const on = start === p.start && end === p.end;
            return (
              <Button
                key={p.label}
                type="button"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                className="h-11 px-3 text-sm"
                onClick={() => {
                  setStart(p.start);
                  setEnd(p.end);
                }}
              >
                {p.label}{" "}
                <span className="label-mono text-xs opacity-80">
                  {p.start}–{p.end}
                </span>
              </Button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1">
          <Label htmlFor="plan-start">Start</Label>
          <Input
            id="plan-start"
            type="time"
            className={field}
            value={start}
            onChange={(e) => setStart(e.target.value)}
            required
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="plan-end">End</Label>
          <Input
            id="plan-end"
            type="time"
            className={field}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            required
          />
        </div>
      </div>
      {preview && (
        <p className="text-base font-medium" aria-live="polite">
          {preview}
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      {confirmRemove ? (
        <div className="flex flex-col gap-2 border-t border-foreground pt-3">
          <p className="text-base">Remove {who}&apos;s planned shift?</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={() => setConfirmRemove(false)}
            >
              Keep it
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11 px-5 text-base"
              disabled={saving}
              onClick={onRemove}
            >
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <DialogFooter className="sm:justify-between">
          {mode.kind === "edit" ? (
            <div className="flex flex-wrap gap-1">
              {onPlanAnother && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 px-4 text-base"
                  onClick={() =>
                    onPlanAnother(mode.plan.employeeId, mode.plan.date)
                  }
                >
                  Plan another shift this day
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="h-11 px-4 text-base hover:text-brand"
                onClick={() => setConfirmRemove(true)}
              >
                Remove shift
              </Button>
            </div>
          ) : (
            <span />
          )}
          {/* The main button comes first in the code, so Enter saves and closes; `order`
              puts it on the right on laptops and on top on phones. */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="submit"
              value="close"
              className="order-1 h-11 px-5 text-base sm:order-3"
              disabled={saving}
            >
              {saving
                ? "Saving…"
                : mode.kind === "edit"
                  ? "Save"
                  : "Plan shift"}
            </Button>
            {mode.kind === "add" && (
              <Button
                type="submit"
                value="another"
                variant="outline"
                className="order-2 h-11 px-5 text-base"
                disabled={saving}
              >
                Save and plan another
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="order-3 h-11 px-5 text-base sm:order-1"
              onClick={onDone}
            >
              {another ? "Close" : "Cancel"}
            </Button>
          </div>
        </DialogFooter>
      )}
    </form>
  );
}

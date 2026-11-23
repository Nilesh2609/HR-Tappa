"use client";

import { useMutation, useQuery } from "convex/react";
import { ArrowLeftRight, Plus, X } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { errorMessage } from "@/lib/errors";
import { useT, type T } from "@/components/LanguageProvider";
import {
  statusLabel,
  placeColor,
  type StaffStatus,
} from "@/components/admin/StaffStatus";
import { DateField, dayText } from "@/components/fields/DateField";
import { TimeField } from "@/components/fields/TimeField";
import { PlacePicker } from "@/components/fields/PlacePicker";
import { ChangePlaceDialog } from "@/components/rota/ChangePlaceDialog";
import { planRange } from "@/lib/plan";
import { quickPickLabel, quickPicksFor } from "@/lib/quickPicks";
import { Segmented } from "@/components/Segmented";
import { PLANNED_BREAK_CHOICES } from "@/lib/breaks";
import {
  addDays,
  berlinToUtc,
  formatDuration,
  formatTime,
  weekDateKeys,
} from "@/lib/time";
import {
  addHoursToTime,
  endTimeHint,
  timeToMinutes,
  wallMinutesBetween,
} from "@/lib/timeInput";

export type PlanPerson = {
  _id: Id<"employees">;
  name: string;
  jobId?: Id<"jobs">; // their usual job
  note?: string; // private note, shown while planning (e.g. "No late shifts on Fridays")
  status?: StaffStatus; // on vacation / sick … shown as a warning
  placeIds?: Id<"locations">[]; // where they work; planned elsewhere → "usually works at …"
  homePlaceName?: string;
};
export type PlanJob = { _id: Id<"jobs">; name: string };
export type PlanPlace = { _id: Id<"locations">; name: string };
/** After adding: a "Show" action when the new plan isn't in the schedule on screen. */
export type ShowAction = (
  placeId: Id<"locations">,
  date: string,
  employeeId: Id<"employees">,
) => (() => void) | undefined;
/** A shift already planned (any place), to show who is busy on the chosen day. */
export type PlannedElsewhere = {
  _id: Id<"plannedShifts">;
  employeeId: Id<"employees">;
  date: string;
  start: number;
  end: number;
  openEnd?: boolean;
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
      // "Plan schedule" in the page header: the place can be changed in the dialog.
      choosePlace?: boolean;
    }
  | {
      kind: "edit";
      placeId: Id<"locations">;
      placeName: string;
      plan: {
        _id: Id<"plannedShifts">;
        employeeId: Id<"employees">;
        date: string;
        start: number;
        end: number;
        jobId?: Id<"jobs">;
        openEnd?: boolean; // end not fixed ("17:00–open"); `end` is the expected end
        breakMin?: number; // planned unpaid break (minutes)
        absenceReason?: string; // marked "Not coming" on the dashboard
      };
    };

// One part of the shift being planned: a normal shift has one, a break shift two.
type Part = { start: string; end: string; openEnd: boolean };
const EMPTY_PART: Part = { start: "", end: "", openEnd: false };
// Expected length of an open-ended shift when no end was typed yet (planned hours only).
const OPEN_END_GUESS_HOURS = 4;

/** Plan a shift, or change / remove a planned one. */
export function PlanDialog({
  mode,
  people,
  jobs,
  planned,
  loadedDays,
  isAdmin,
  places = [],
  showAction,
  onClose,
  onPlanAnother,
}: {
  mode: PlanDialogMode | null; // null = closed
  people: PlanPerson[];
  jobs: PlanJob[];
  planned: PlannedElsewhere[]; // every plan of the loaded week, all places
  loadedDays: string[]; // the days `planned` covers (other days: no "free / planned" hints)
  isAdmin: boolean; // admins can add people under Staff; managers can't
  places?: PlanPlace[]; // for "Plan schedule" (choosePlace)
  showAction?: ShowAction;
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
            places={places}
            showAction={showAction}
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
  places,
  showAction,
  onDone,
  onPlanAnother,
}: {
  mode: PlanDialogMode;
  people: PlanPerson[];
  jobs: PlanJob[];
  planned: PlannedElsewhere[];
  loadedDays: string[];
  isAdmin: boolean;
  places: PlanPlace[];
  showAction?: ShowAction;
  onDone: () => void;
  onPlanAnother?: (employeeId: Id<"employees">, date: string) => void;
}) {
  const t = useT();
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
  // One part, or two for a break shift (adding only; a change edits one planned shift).
  const [parts, setParts] = useState<Part[]>([
    plan
      ? {
          start: formatTime(plan.start),
          end: formatTime(plan.end),
          openEnd: plan.openEnd === true,
        }
      : EMPTY_PART,
  ]);
  // Planned unpaid break (one shift only; a break shift has its break between the parts).
  const [breakMin, setBreakMin] = useState<string>(String(plan?.breakMin ?? 0));
  const setPart = (i: number, change: Partial<Part>) =>
    setParts((ps) => ps.map((p, k) => (k === i ? { ...p, ...change } : p)));
  // Job for this shift: starts as the person's usual job and follows the person chosen,
  // until the planner picks a job themselves.
  const usualJob = (id: string) =>
    people.find((p) => p._id === id)?.jobId ?? NO_JOB;
  const [job, setJob] = useState<string>(
    plan ? (plan.jobId ?? NO_JOB) : usualJob(employeeId),
  );
  const [jobTouched, setJobTouched] = useState(plan !== null);
  const jobItems: Record<string, string> = { [NO_JOB]: t("No job") };
  for (const j of jobs) jobItems[j._id] = j.name;
  // An error under the part it is about (0 = first, 1 = second), or for the whole form.
  const [error, setError] = useState<{ part?: number; text: string } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // The place: fixed, or chosen in the dialog for "Plan schedule". A planned shift can be
  // moved with its place tag ("Change work place", 2026-11-23); `placeId` then follows it.
  const choosePlace = mode.kind === "add" && mode.choosePlace === true;
  const [placeId, setPlaceId] = useState<Id<"locations">>(mode.placeId);
  const [changingPlace, setChangingPlace] = useState(false);
  const placeName =
    places.find((x) => x._id === placeId)?.name ?? mode.placeName;
  const picks = quickPicksFor(placeName);

  // Preview only; the server does the real conversion and checks.
  const previewOf = (p: Part) => {
    if (!p.start || !p.end) return null;
    const nextDay = p.end <= p.start;
    const startMs = berlinToUtc(date, p.start);
    const endMs = berlinToUtc(nextDay ? addDays(date, 1) : date, p.end);
    if (startMs === null || endMs === null) return null;
    return {
      ms: endMs - startMs,
      text: `${
        p.openEnd
          ? t("About {d} (end not fixed)", { d: formatDuration(endMs - startMs) })
          : formatDuration(endMs - startMs)
      }${nextDay ? ` · ${t("ends the next day")}` : ""}`,
    };
  };
  const previews = parts.map(previewOf);
  const paidText = previews[0]
    ? formatDuration(previews[0].ms - Number(breakMin) * 60_000)
    : "";
  const two = parts.length === 2;
  const breakMinutes =
    two && parts[0].start && parts[0].end && parts[1].start
      ? timeToMinutes(parts[1].start) -
        (timeToMinutes(parts[0].start) +
          wallMinutesBetween(parts[0].start, parts[0].end))
      : null;
  const totalText =
    previews[0] && previews[1]
      ? formatDuration(previews[0].ms + previews[1].ms)
      : "";
  const total =
    two && previews[0] && previews[1]
      ? `${(parts.some((p) => p.openEnd) ? t("About {d}", { d: totalText }) : t("Total {d}", { d: totalText }))}${breakMinutes !== null && breakMinutes > 0 ? ` · ${t("break {d}", { d: formatDuration(breakMinutes * 60_000) })}` : ""}`
      : null;

  const personItems = Object.fromEntries(people.map((p) => [p._id, p.name]));
  const who = personItems[employeeId] ?? t("someone");
  const chosenPerson = people.find((p) => p._id === employeeId);

  // The Who list is names only (A–Z); what matters about the chosen person (already planned
  // that day, sick…, usually elsewhere) shows as a note under the header (Nilesh 2026-11-15).
  const whoList = [...people].sort((a, b) => a.name.localeCompare(b.name));
  // Their other shifts that day (any place). Days outside the loaded week are fetched here.
  const dayKnown = loadedDays.includes(date);
  const otherWeek = useQuery(
    api.rota.week,
    !dayKnown && date
      ? { weekStart: weekDateKeys(date)[0], locationId: placeId }
      : "skip",
  );
  const plannedThatDay: PlannedElsewhere[] = dayKnown
    ? planned
    : otherWeek
      ? [
          ...otherWeek.plans.map((p) => ({ ...p, placeName })),
          ...otherWeek.elsewhere.map((p) => ({
            ...p,
            placeName: p.locationName,
          })),
        ]
      : [];
  const busy = chosenPerson
    ? plannedThatDay
        .filter(
          (x) =>
            x.employeeId === chosenPerson._id &&
            x.date === date &&
            !(plan && x._id === plan._id),
        )
        .sort((a, b) => a.start - b.start)
    : [];
  const noteLines: { warn: boolean; text: string }[] = [];
  if (chosenPerson) {
    const name = chosenPerson.name;
    if (busy.length > 0)
      noteLines.push({
        warn: true,
        text: t("{name} is already planned {list} that day.", {
          name,
          list: listText(
            // Word joiners keep "17:30–00:30" on one line.
            busy.map((x) =>
              t("{time} at {place}", {
                time: planRange(x, t).replace("–", "\u2060–\u2060"),
                place: x.placeName,
              }),
            ),
            t,
          ),
        }),
      });
    if (chosenPerson.status && chosenPerson.status !== "working")
      noteLines.push({
        warn: true,
        text:
          noteLines.length > 0
            ? t(
                "They are marked {status} right now (no end date). Check before planning this shift.",
                { status: statusLabel(chosenPerson.status, t) },
              )
            : t(
                "{name} is marked {status} right now (no end date). Check before planning this shift.",
                { name, status: statusLabel(chosenPerson.status, t) },
              ),
      });
    if (
      chosenPerson.placeIds &&
      !chosenPerson.placeIds.includes(placeId) &&
      chosenPerson.homePlaceName
    )
      noteLines.push({
        warn: false,
        text:
          noteLines.length > 0
            ? t("They usually work at {place}.", {
                place: chosenPerson.homePlaceName,
              })
            : t("{name} usually works at {place}.", {
                name,
                place: chosenPerson.homePlaceName,
              }),
      });
  }
  const noteWarn = noteLines.some((l) => l.warn);

  // "Save and plan another": after saving, the same day, place and times stay; only the
  // person (and their job) is cleared, so a whole team can be planned in one go.
  const [another, setAnother] = useState(false);

  /** The first problem with the typed times, under the part it's about. */
  function checkParts(): { part: number; text: string } | null {
    for (const [i, p] of parts.entries()) {
      if (!p.start || !p.end)
        return {
          part: i,
          text: p.openEnd
            ? t("Enter the start and an expected end (it counts for planned hours)")
            : t("Enter the start and end time"),
        };
    }
    if (breakMinutes !== null && breakMinutes < 0)
      return {
        part: 1,
        text: t(
          "The second part has to start after the first part ends (after the break).",
        ),
      };
    return null;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!employeeId) return setError({ text: t("Choose who works this shift") });
    const bad = checkParts();
    if (bad) return setError(bad);
    const keepOpen =
      mode.kind === "add" &&
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
        "another";
    setSaving(true);
    const [first, second] = parts;
    const args = {
      employeeId: employeeId as Id<"employees">,
      date,
      start: first.start,
      end: first.end,
      ...(first.openEnd ? { openEnd: true } : {}),
      ...(job !== NO_JOB ? { jobId: job as Id<"jobs"> } : {}),
      ...(!second && breakMin !== "0" ? { breakMin: Number(breakMin) } : {}),
    };
    const said = parts
      .map((p) => `${p.start}–${p.openEnd ? t("open") : p.end}`)
      .join(" + ");
    try {
      if (mode.kind === "edit") {
        await update({ id: mode.plan._id, ...args });
        toast.success(t("Saved {who}'s planned shift", { who }));
      } else {
        await add({
          ...args,
          locationId: placeId,
          ...(second
            ? {
                second: {
                  start: second.start,
                  end: second.end,
                  ...(second.openEnd ? { openEnd: true } : {}),
                },
              }
            : {}),
        });
        // Not on screen (another place or week): say where, with a "Show" button.
        const show = showAction?.(placeId, date, args.employeeId);
        if (show)
          toast.success(
            t("Planned {who} · {said} · {place}, {day}", {
              who,
              said,
              place: placeName,
              day: dayText(date, t.locale),
            }),
            { action: { label: t("Show"), onClick: show } },
          );
        else toast.success(t("Planned {who} · {said}", { who, said }));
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
      // A break shift's server errors say which part ("Second part: …").
      const text = errorMessage(err);
      const m = text.match(/^(First|Second) part: ([\s\S]*)$/);
      setError(
        m
          ? { part: m[1] === "First" ? 0 : 1, text: t.message(m[2]) }
          : { text: t.message(text) },
      );
    } finally {
      setSaving(false);
    }
  }

  async function onRemove() {
    if (mode.kind !== "edit") return;
    setSaving(true);
    try {
      await remove({ id: mode.plan._id });
      toast.success(t("Removed {who}'s planned shift", { who }));
      onDone();
    } catch (err) {
      setError({ text: t.message(errorMessage(err)) });
      setSaving(false);
    }
  }

  const field = "h-11 text-base";
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>
          {mode.kind === "edit" ? t("Change planned shift") : t("Plan a shift")}
        </DialogTitle>
        {/* Where and when, easy to see: the place's colour tag + the day in bold. */}
        <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground">
          {mode.kind === "edit" && places.length > 1 ? (
            // A saved shift's tag is a button: planned at the wrong place → move it here.
            <button
              type="button"
              onClick={() => setChangingPlace(true)}
              aria-label={t("Change work place (now {place})", { place: placeName })}
              title={t("Change work place")}
              className="focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Badge
                variant="outline"
                className={`h-7 gap-1.5 px-2.5 text-xs hover:underline ${placeColor(placeName)}`}
              >
                {placeName}
                <ArrowLeftRight aria-hidden className="size-3.5" />
              </Badge>
            </button>
          ) : (
            <Badge
              variant="outline"
              className={`h-7 px-2.5 text-xs ${placeColor(placeName)}`}
            >
              {placeName}
            </Badge>
          )}
          {date && (
            <span className="text-lg font-bold tabular-nums">
              {dayText(date, t.locale)}
            </span>
          )}
        </DialogDescription>
      </DialogHeader>
      {mode.kind === "edit" && (
        <ChangePlaceDialog
          open={changingPlace}
          planId={mode.plan._id}
          placeId={placeId}
          places={places}
          who={personItems[mode.plan.employeeId] ?? t("someone")}
          when={`${dayText(mode.plan.date, t.locale)}, ${planRange(mode.plan, t)}`}
          onMoved={setPlaceId}
          onClose={() => setChangingPlace(false)}
        />
      )}

      {/* About the chosen person, right under the place and day (was in the Who list). */}
      {noteLines.length > 0 && (
        <div
          role="note"
          aria-live="polite"
          className={`-mt-1 grid gap-1 border-l-4 pl-2 text-sm ${noteWarn ? "border-brand" : "border-foreground"}`}
        >
          {noteLines.map((l, i) => (
            <p key={i}>
              {i === 0 && (
                <span
                  className={`label-mono text-xs font-bold ${noteWarn ? "text-brand" : ""}`}
                >
                  {t("Note:")}
                </span>
              )}{" "}
              {l.text}
            </p>
          ))}
        </div>
      )}

      {choosePlace && places.length > 1 && (
        <PlacePicker
          label={t("Place")}
          places={places}
          value={placeId}
          onChange={setPlaceId}
        />
      )}

      {another && !employeeId && (
        <p
          aria-live="polite"
          className="border-l-2 border-foreground pl-2 text-sm"
        >
          {t("Saved. Choose the next person for this day, or close when you're done.")}
        </p>
      )}

      <div className="grid gap-2">
        {/* Who and Day side by side from 640px (dialog is 576px wide); stacked on phones. */}
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
          <div className="grid min-w-0 content-start gap-2">
            <Label htmlFor="plan-person">{t("Who")}</Label>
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
                <SelectValue placeholder={t("Choose a person")} />
              </SelectTrigger>
              <SelectContent>
                {whoList.map((p) => (
                  <SelectItem key={p._id} value={p._id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid min-w-0 content-start gap-2">
            <Label htmlFor="plan-date">{t("Day")}</Label>
            <DateField
              id="plan-date"
              label={t("Day")}
              value={date}
              onChange={setDate}
            />
          </div>
        </div>
        <p id="plan-person-help" className="text-sm text-muted-foreground">
          {mode.kind === "edit"
            ? `${t("To hand this shift over, pick someone else.")} `
            : ""}
          {isAdmin
            ? t("Someone missing? Add them under Staff.")
            : t("Someone missing? An admin adds new people under Staff.")}
        </p>
      </div>

      {plan?.absenceReason && (
        <p role="note" className="-mt-2 border-l-4 border-brand pl-2 text-sm">
          <span className="label-mono text-xs font-bold text-brand">
            {t("Not coming")}
          </span>{" "}
          {t(
            "{reason}. Pick someone else to cover it; handing it over or moving it to another day clears “Not coming”.",
            { reason: plan.absenceReason },
          )}
        </p>
      )}
      {chosenPerson?.note && (
        <p className="-mt-2 border-l-2 border-foreground pl-2 text-sm text-muted-foreground">
          <span className="label-mono text-xs text-foreground">
            {t("Their note:")}
          </span>{" "}
          {chosenPerson.note}
        </p>
      )}

      {jobs.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="plan-job">
            {two ? t("Job for both parts") : t("Job for this shift")}
          </Label>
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
              <SelectItem value={NO_JOB}>{t("No job")}</SelectItem>
            </SelectContent>
          </Select>
          {employeeId && job !== usualJob(employeeId) && (
            <p className="text-sm text-muted-foreground">
              {t("Not their usual job ({job}).", {
                job: jobItems[usualJob(employeeId)] ?? t("none"),
              })}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-2">
        <span id="plan-presets" className="label-mono text-xs">
          {t("Quick pick")}
        </span>
        <div
          role="group"
          aria-labelledby="plan-presets"
          className="flex flex-wrap gap-2"
        >
          {picks
            // A break shift plans two shifts: only when adding.
            .filter((p) => mode.kind === "add" || p.parts.length === 1)
            .map((p) => {
              const on =
                parts.length === p.parts.length &&
                p.parts.every(
                  (x, i) =>
                    parts[i].start === x.start &&
                    parts[i].end === x.end &&
                    !parts[i].openEnd,
                );
              return (
                <Button
                  key={p.label}
                  type="button"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  className="h-auto min-h-11 max-w-full min-w-0 flex-wrap justify-start gap-x-1.5 px-3 py-1.5 text-left text-sm whitespace-normal"
                  onClick={() => {
                    setError(null);
                    setParts(p.parts.map((x) => ({ ...x, openEnd: false })));
                  }}
                >
                  {quickPickLabel(p.label, t)}{" "}
                  {/* Each part stays whole, but a break shift's two parts may wrap (German
                      "Geteilte Schicht" made it wider than a 360px phone; Hallmark 2026-11-21). */}
                  <span className="label-mono text-xs opacity-80">
                    {p.parts.map((x, i) => (
                      <span key={i} className="whitespace-nowrap">
                        {i > 0 && " + "}
                        {`${x.start}–${x.end}`}
                      </span>
                    ))}
                  </span>
                </Button>
              );
            })}
        </div>
      </div>

      {parts.map((p, i) => (
        <PartFields
          key={i}
          index={i}
          two={two}
          part={p}
          near={i === 1 ? parts[0].end : undefined}
          preview={previews[i]?.text ?? null}
          error={error?.part === i ? error.text : null}
          onChange={(change) => {
            if (error?.part === i) setError(null);
            setPart(i, change);
          }}
          onRemove={
            i === 1
              ? () => {
                  setParts((ps) => ps.slice(0, 1));
                  if (error?.part === 1) setError(null);
                }
              : undefined
          }
        />
      ))}

      {!two && (
        <div className="grid gap-2">
          <span id="plan-break" className="label-mono text-xs">
            {t("Planned break (not paid)")}
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Segmented
              label={t("Planned break")}
              value={breakMin}
              onChange={setBreakMin}
              options={PLANNED_BREAK_CHOICES.map((m) => ({
                value: String(m),
                label: m === 0 ? t("None") : `${m}m`,
              }))}
            />
            {breakMin !== "0" && previews[0] && (
              <span className="text-sm text-muted-foreground" aria-live="polite">
                {parts[0].openEnd
                  ? t("About {d} paid", { d: paidText })
                  : t("{d} paid", { d: paidText })}
              </span>
            )}
          </div>
        </div>
      )}

      {mode.kind === "add" && !two && (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 w-full justify-start gap-2 px-3 py-2 text-left text-base whitespace-normal sm:w-fit"
          onClick={() => {
            setParts((ps) => [ps[0], EMPTY_PART]);
            // Let the new fields render, then go to the second part's start.
            requestAnimationFrame(() =>
              document.getElementById("plan-start-2")?.focus(),
            );
          }}
        >
          <Plus aria-hidden className="size-4" />
          {t("Add second part (after a break)")}
        </Button>
      )}
      {total && (
        <p className="text-base font-medium" aria-live="polite">
          {total}
        </p>
      )}

      {error && error.part === undefined && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error.text}
        </p>
      )}

      {confirmRemove ? (
        <div className="flex flex-col gap-2 border-t border-foreground pt-3">
          <p className="text-base">{t("Remove {who}'s planned shift?", { who })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 px-5 text-base"
              onClick={() => setConfirmRemove(false)}
            >
              {t("Keep it")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11 px-5 text-base"
              disabled={saving}
              onClick={onRemove}
            >
              {t("Remove")}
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
                  {t("Plan another shift this day")}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="h-11 px-4 text-base hover:text-brand"
                onClick={() => setConfirmRemove(true)}
              >
                {t("Remove shift")}
              </Button>
            </div>
          ) : (
            <span />
          )}
          {/* The main button comes first in the code, so Enter saves and closes; `order`
              puts it on the right on laptops and on top on phones. */}
          <div className="flex flex-col gap-2 sm:flex-row">
            {/* Maroon main button: Nilesh's choice for this dialog (2026-11-15, exception to
                "everyday buttons are black"). */}
            <Button
              type="submit"
              value="close"
              variant="brand"
              className="order-1 h-11 px-5 text-base sm:order-3"
              disabled={saving}
            >
              {saving
                ? t("Saving…")
                : mode.kind === "edit"
                  ? t("Save")
                  : two
                    ? t("Plan both parts")
                    : t("Plan shift")}
            </Button>
            {mode.kind === "add" && (
              <Button
                type="submit"
                value="another"
                variant="outline"
                className="order-2 h-11 px-5 text-base"
                disabled={saving}
              >
                {t("Save and plan another")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="order-3 h-11 px-5 text-base sm:order-1"
              onClick={onDone}
            >
              {another ? t("Close") : t("Cancel")}
            </Button>
          </div>
        </DialogFooter>
      )}
    </form>
  );
}

/** "a", "a and b", "a, b and c". */
function listText(items: string[], t: T): string {
  return items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} ${t("and")} ${items[items.length - 1]}`;
}

/**
 * Start and end of one part of the shift, with "End not fixed". A break shift shows two of
 * these, titled First part / Second part; a normal shift one, without a title.
 */
function PartFields({
  index,
  two,
  part,
  near,
  preview,
  error,
  onChange,
  onRemove,
}: {
  index: number;
  two: boolean;
  part: Part;
  near?: string; // where the second part's start list opens (the first part's end)
  preview: string | null;
  error: string | null;
  onChange: (change: Partial<Part>) => void;
  onRemove?: () => void;
}) {
  const t = useT();
  const n = index + 1;
  const errorId = `plan-part-${n}-error`;
  const title = index === 0 ? t("First part") : t("Second part (after the break)");
  return (
    <div
      role="group"
      aria-labelledby={`plan-part-${n}-title`}
      aria-describedby={error ? errorId : undefined}
      className={two ? "grid gap-2 border-t border-foreground pt-1" : "grid gap-2"}
    >
      {two ? (
        <div className="flex min-h-11 items-center justify-between gap-2">
          <span id={`plan-part-${n}-title`} className="label-mono text-xs font-bold">
            {title}
          </span>
          {onRemove && (
            <Button
              type="button"
              variant="ghost"
              className="h-11 gap-1 px-2 text-sm hover:text-brand"
              onClick={onRemove}
            >
              <X aria-hidden className="size-4" />
              {t("Remove second part")}
            </Button>
          )}
        </div>
      ) : (
        <span id={`plan-part-${n}-title`} className="sr-only">
          {t("Times")}
        </span>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`plan-start-${n}`}>{t("Start")}</Label>
          <TimeField
            id={`plan-start-${n}`}
            value={part.start}
            near={near}
            invalid={!!error && !part.start}
            onChange={(start) => {
              // An open end follows the start (expected length stays), until it's typed.
              onChange(
                part.openEnd && part.start && part.end && start
                  ? {
                      start,
                      end: addHoursToTime(
                        start,
                        wallMinutesBetween(part.start, part.end) / 60,
                      ),
                    }
                  : { start },
              );
            }}
          />
        </div>
        <div className="grid min-w-0 content-start gap-1">
          <Label htmlFor={`plan-end-${n}`}>
            {part.openEnd ? t("Expected end") : t("End")}
          </Label>
          <TimeField
            id={`plan-end-${n}`}
            value={part.end}
            near={part.start || near}
            invalid={!!error && !part.end}
            hint={(time) => (part.start ? endTimeHint(part.start, time, t) : null)}
            describedBy={part.openEnd ? `plan-open-help-${n}` : undefined}
            onChange={(end) => onChange({ end })}
          />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-foreground"
              checked={part.openEnd}
              onChange={(e) =>
                onChange({
                  openEnd: e.target.checked,
                  // A sensible expected end when none is typed yet.
                  ...(e.target.checked && !part.end && part.start
                    ? { end: addHoursToTime(part.start, OPEN_END_GUESS_HOURS) }
                    : {}),
                })
              }
            />
            {t("End not fixed")}
          </label>
        </div>
      </div>
      {part.openEnd && (
        <p id={`plan-open-help-${n}`} className="text-sm text-muted-foreground">
          {t.rich(
            "Shows as <b>{time}–open</b>. The expected end only counts for planned hours.",
            {
              b: (c) => (
                <span className="font-semibold text-foreground tabular-nums">
                  {c}
                </span>
              ),
            },
            { time: part.start || "17:00" },
          )}
        </p>
      )}
      {preview && (
        <p className="text-base font-medium" aria-live="polite">
          {two && <span className="sr-only">{title}: </span>}
          {preview}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

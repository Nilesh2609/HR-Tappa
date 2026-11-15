"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { StateTag } from "@/components/StateTag";
import { errorMessage } from "@/lib/errors";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { PlaceFilter } from "@/components/admin/PlaceFilter";
import { PlanDialog, type PlanDialogMode } from "@/components/rota/PlanDialog";
import { NoteDialog, type NotePerson } from "@/components/rota/NoteDialog";
import { MonthView } from "@/components/rota/MonthView";
import { RoomsCell } from "@/components/rota/RoomsCell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  StatusTag,
  placeColor,
  planFlagText,
  shiftFlag,
  type PlanFlag,
} from "@/components/admin/StaffStatus";
import {
  addDays,
  berlinDateKey,
  berlinToUtc,
  daysBetween,
  formatDateKey,
  formatDuration,
  formatMonth,
  formatTime,
  formatWeekday,
  monthRange,
  weekDateKeys,
} from "@/lib/time";
import { useNow } from "@/lib/useNow";
import { cn } from "@/lib/utils";
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";

type Week = FunctionReturnType<typeof api.rota.week>;
type Plan = Week["plans"][number];

/** "Mon" for a Berlin date key. */
const dayName = (key: string) => formatWeekday(berlinToUtc(key, "12:00") ?? 0);
/** "02.11." */
const shortDate = (key: string) => formatDateKey(key).slice(0, 6);
const timeRange = (p: { start: number; end: number }) =>
  `${formatTime(p.start)}–${formatTime(p.end)}`;
const EVERYONE = "everyone";

/** Square maroon tag for someone who was deactivated but still has plans here. */
function DeactivatedTag() {
  return (
<StateTag tone="action">Deactivated</StateTag>
  );
}

/**
 * A deactivated person's leftover shifts this week at this place: one button removes them
 * all (after a confirm). Someone else can also be picked on each shift to hand it over.
 */
function RemoveLeftovers({
  name,
  ids,
}: {
  name: string;
  ids: Id<"plannedShifts">[];
}) {
  const removeMany = useMutation(api.rota.removeMany);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (ids.length === 0) return null;
  const what = `${ids.length} ${ids.length === 1 ? "shift" : "shifts"}`;
  async function onRemove() {
    setBusy(true);
    try {
      await removeMany({ ids });
      toast.success(`Removed ${name}'s ${what} this week`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }
  return (
    <span className="mt-1 flex flex-col gap-1 text-sm">
      <span className="text-muted-foreground">
        Can&apos;t work any more. Remove their shifts, or click a shift to hand
        it to someone else.
      </span>
      {confirming ? (
        <span className="flex flex-wrap gap-1">
          <Button
            type="button"
            variant="destructive"
            className="h-11 px-3 text-sm"
            disabled={busy}
            onClick={onRemove}
          >
            Remove {what}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 px-3 text-sm"
            onClick={() => setConfirming(false)}
          >
            Keep
          </Button>
        </span>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 px-3 py-1 text-sm whitespace-normal hover:text-brand"
          onClick={() => setConfirming(true)}
        >
          Remove their {what} this week
        </Button>
      )}
    </span>
  );
}

// The schedule: plan who works when, one week and one place at a time. Laptop: a grid of people
// × days using the full width (person column pinned when it scrolls). Phone: one list per day.
export default function SchedulePage() {
  const now = useNow();
  const me = useQuery(api.employees.me);
  const places = useQuery(api.locations.names);
  const [weekStart, setWeekStart] = useState<string | null>(null); // null = this week
  // Week = plan and change shifts; Month = overview of who's planned each day.
  const [view, setView] = useState<"week" | "month">("week");
  const [monthStart, setMonthStart] = useState<string | null>(null); // null = this month
  const [placeChoice, setPlaceChoice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<PlanDialogMode | null>(null);
  const [notePerson, setNotePerson] = useState<NotePerson | null>(null);
  // Person picker: everyone, or one person's schedule (to see and plan just their shifts).
  const [personChoice, setPersonChoice] = useState<string>(EVERYONE);

  const today = now !== null ? berlinDateKey(now) : null;
  const thisWeek = today !== null ? weekDateKeys(today)[0] : null;
  const shownWeek = weekStart ?? thisWeek;
  // Default place: where I usually work, else the first one.
  const placeId =
    placeChoice ??
    places?.find((p) => p._id === me?.homeLocationId)?._id ??
    places?.[0]?._id ??
    null;
  const place = places?.find((p) => p._id === placeId);

  // Loaded in Month view too: it supplies the people for the Person picker.
  const week = useQuery(
    api.rota.week,
    shownWeek !== null && placeId !== null
      ? { weekStart: shownWeek, locationId: placeId as Id<"locations"> }
      : "skip",
  );
  const thisMonth = today !== null ? monthRange(today).from : null;
  const shownMonth = monthStart ?? thisMonth;

  if (
    places === undefined ||
    today === null ||
    shownWeek === null ||
    thisWeek === null ||
    shownMonth === null
  ) {
    return <LoadingBlocks />;
  }
  if (places.length === 0) {
    return (
      <AdminPage>
        <PageHeader title="Schedule" />
        <p className="text-lg">
          No places yet. An admin adds them under Setup → Places &amp; stickers.
        </p>
      </AdminPage>
    );
  }

  const days = weekDateKeys(shownWeek);
  const people = week?.people ?? [];
  const isAdmin = me?.role === "admin";
  const planned = (week?.plans ?? []).length;
  // Booked rooms per night: only for a place with rooms (the Hotel).
  const hasRooms = week?.hasRooms === true;
  const roomsOn = (d: string) => week?.rooms.find((r) => r.date === d)?.rooms;
  // Counts people, not shifts: a split day (two shifts) is still one person.
  const uniquePeople = (plans: { employeeId: Id<"employees"> }[]) =>
    new Set(plans.map((p) => p.employeeId)).size;
  const plannedPeople = uniquePeople(week?.plans ?? []);
  const weekTotal = (week?.plans ?? []).reduce(
    (sum, p) => sum + (p.end - p.start),
    0,
  );
  // Status has no dates yet ("sick from now until changed back"), so only shifts from today
  // on are flagged; past days stay as they were.
  const flagFor = (plan: Plan): PlanFlag | null => {
    // Marked "Not coming" on the dashboard: this shift needs cover (any day, it's a fact).
    if (plan.absenceReason)
      return { label: "Not coming", reason: plan.absenceReason };
    if (plan.date < (today ?? "")) return null;
    const person = people.find((x) => x._id === plan.employeeId);
    const label = person ? shiftFlag(person.status, person.active) : null;
    return label ? { label } : null;
  };
  const emptyText = isAdmin
    ? "Nobody works here yet. Add people and set where they work under Staff."
    : "Nobody works here yet. An admin adds people and sets where they work under Staff.";
  const openNote = (person: (typeof people)[number]) =>
    setNotePerson({
      _id: person._id,
      name: person.name,
      details: [jobName(person.jobId), person.homeLocationName]
        .filter(Boolean)
        .join(" · "),
      note: person.note,
      status: person.status,
      active: person.active,
    });
  // The chosen person, if they're on this place's list; otherwise (e.g. after switching
  // place) everyone is shown.
  const chosen = people.find((p) => p._id === personChoice) ?? null;
  const shownPeople = chosen ? [chosen] : people;
  const personPlans = chosen
    ? (week?.plans ?? []).filter((p) => p.employeeId === chosen._id)
    : [];
  const personTotal = personPlans.reduce(
    (sum, p) => sum + (p.end - p.start),
    0,
  );
  // Labels for the Person picker (Base UI's Select shows these for the chosen value).
  const peopleByName = [...people].sort((a, b) => a.name.localeCompare(b.name));
  const personItems: Record<string, string> = { [EVERYONE]: "Everyone" };
  for (const p of peopleByName) personItems[p._id] = p.name;

  // Jobs: names, and the rota grouped by each person's usual job (this place's jobs first).
  const jobs = week?.jobs ?? [];
  const jobName = (id?: Id<"jobs">) =>
    id ? jobs.find((j) => j._id === id)?.name : undefined;
  const jobOrder = (id?: Id<"jobs">) => {
    const j = jobs.find((x) => x._id === id);
    if (!j) return 10_000; // no job: last
    return (j.locationId === placeId ? 0 : 1_000) + j.order;
  };
  const groups: { key: string; title: string; people: typeof people }[] = [];
  for (const person of [...shownPeople].sort(
    (a, b) => jobOrder(a.jobId) - jobOrder(b.jobId),
  )) {
    const key = person.jobId ?? "none";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.people.push(person);
    else
      groups.push({
        key,
        title: jobName(person.jobId) ?? "No usual job",
        people: [person],
      });
  }

  // "This week", "Next week", "In 2 weeks", "Last week", "3 weeks ago".
  const weeksAway = Math.round(daysBetween(thisWeek, shownWeek) / 7);
  const weekLabel =
    weeksAway === 0
      ? "This week"
      : weeksAway === 1
        ? "Next week"
        : weeksAway === -1
          ? "Last week"
          : weeksAway > 1
            ? `In ${weeksAway} weeks`
            : `${-weeksAway} weeks ago`;
  const monthDays = monthRange(shownMonth);
  const step = (dir: -1 | 1) =>
    view === "week"
      ? setWeekStart(addDays(shownWeek, 7 * dir))
      : setMonthStart(
          monthRange(
            dir === -1 ? addDays(monthDays.from, -1) : addDays(monthDays.to, 1),
          ).from,
        );
  const atNow =
    view === "week" ? shownWeek === thisWeek : shownMonth === thisMonth;
  // Jump to any date: shows the week (or month) that contains it.
  const jumpTo = (date: string) => {
    // While a year is being typed the field briefly holds years like 0002 or 0020: ignore.
    if (!date || date < "2000") return;
    setWeekStart(weekDateKeys(date)[0]);
    setMonthStart(monthRange(date).from);
  };
  const openWeekOf = (date: string) => {
    setWeekStart(weekDateKeys(date)[0]);
    setView("week");
  };

  const openAdd = (date: string, employeeId?: Id<"employees">) =>
    place &&
    setDialog({
      kind: "add",
      placeId: place._id,
      placeName: place.name,
      date,
      employeeId,
    });
  const openEdit = (plan: Plan) =>
    place && setDialog({ kind: "edit", placeName: place.name, plan });

  return (
    <AdminPage>
      <PageHeader
        title="Schedule"
        description={
          <>
            <span className="label-mono text-sm">
              {view === "week"
                ? `${weekLabel} · ${formatDateKey(days[0])} – ${formatDateKey(days[6])}`
                : formatMonth(shownMonth)}
            </span>
            <br />
            {chosen
              ? view === "week"
                ? `${chosen.name}'s shifts. Click a shift to change it (or to plan a second one that day), or + to plan one.`
                : `${chosen.name}'s shifts this month. Click a day to open its week.`
              : view === "week"
                ? "Who works when, one place at a time. Click a shift to change it (or to plan a second one that day), or + to plan one."
                : "Who is planned each day this month. Click a day to open its week."}
          </>
        }
        actions={
          <div className="flex flex-wrap items-end gap-4">
            {places.length > 1 && (
              <PlaceFilter
                label="Place"
                places={places}
                value={placeId ?? ""}
                allowAll={false}
                onChange={setPlaceChoice}
              />
            )}
            <div className="grid gap-1">
              <Label htmlFor="schedule-person">
                Person
              </Label>
              <Select
                items={personItems}
                value={chosen?._id ?? EVERYONE}
                onValueChange={(value) =>
                  setPersonChoice(typeof value === "string" ? value : EVERYONE)
                }
              >
                <SelectTrigger
                  id="schedule-person"
                  className="h-11 w-56 text-base"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EVERYONE}>Everyone</SelectItem>
                  {peopleByName.map((p) => (
                    <SelectItem key={p._id} value={p._id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div role="group" aria-label="View" className="grid gap-1">
              <span className="label-mono text-xs">View</span>
              <div className="flex">
                {(["week", "month"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                    className={cn(
                      "relative -ml-px inline-flex h-11 items-center border border-foreground px-3 text-base first:ml-0 hover:bg-muted focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                      view === v &&
                        "bg-foreground font-bold text-background hover:bg-foreground",
                    )}
                  >
                    {v === "week" ? "Week" : "Month"}
                  </button>
                ))}
              </div>
            </div>
            <div
              role="group"
              aria-label={view === "week" ? "Week" : "Month"}
              className="flex"
            >
              <Button
                variant="outline"
                className="h-11 px-3 text-base"
                onClick={() => step(-1)}
              >
                ←{" "}
                <span className="sr-only">
                  Previous {view === "week" ? "week" : "month"}
                </span>
                <span aria-hidden className="hidden sm:inline">
                  &nbsp;Previous
                </span>
              </Button>
              <Button
                variant="outline"
                className="-ml-px h-11 px-3 text-base"
                disabled={atNow}
                onClick={() =>
                  view === "week" ? setWeekStart(null) : setMonthStart(null)
                }
              >
                {view === "week" ? "This week" : "This month"}
              </Button>
              <Button
                variant="outline"
                className="-ml-px h-11 px-3 text-base"
                onClick={() => step(1)}
              >
                <span aria-hidden className="hidden sm:inline">
                  Next&nbsp;
                </span>
                <span className="sr-only">
                  Next {view === "week" ? "week" : "month"}
                </span>{" "}
                →
              </Button>
            </div>
            <div className="grid gap-1">
              <Label htmlFor="schedule-jump">
                Go to date
              </Label>
              <Input
                id="schedule-jump"
                type="date"
                className="h-11 w-44 text-base"
                value={view === "week" ? shownWeek : shownMonth}
                onChange={(e) => jumpTo(e.target.value)}
              />
            </div>
          </div>
        }
      />

      {view === "month" && placeId !== null ? (
        <MonthView
          monthStart={shownMonth}
          locationId={placeId as Id<"locations">}
          employeeId={chosen?._id}
          today={today}
          onOpenWeek={openWeekOf}
        />
      ) : week === undefined ? (
        <LoadingBlocks />
      ) : (
        <>
          <p className="text-base text-muted-foreground">
            {chosen ? (
              <>
                {chosen.name}: {personPlans.length}{" "}
                {personPlans.length === 1 ? "shift" : "shifts"} planned at{" "}
                {place?.name} this week
                {personTotal > 0 && ` (${formatDuration(personTotal)})`}.{" "}
                <button
                  type="button"
                  onClick={() => setPersonChoice(EVERYONE)}
                  className="underline underline-offset-4 hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  Show everyone
                </button>
              </>
            ) : (
              <>
                {place?.name} this week: {planned}{" "}
                {planned === 1 ? "shift" : "shifts"} · {plannedPeople} of{" "}
                {people.length} {people.length === 1 ? "person" : "people"}{" "}
                planned
                {weekTotal > 0 && ` · ${formatDuration(weekTotal)}`}.{" "}
                {people.length > 0 && (
                  <a
                    href="#schedule-people"
                    // Own line (not inline in the sentence): a 44px-tall inline link
                    // stretched the line spacing of the summary (audit #7).
                    className="flex min-h-11 w-fit items-center underline underline-offset-4 hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none md:hidden"
                  >
                    Status and notes
                  </a>
                )}
              </>
            )}
          </p>
          {people.length === 0 && (
            <p className="text-lg md:hidden">{emptyText}</p>
          )}

          {/* Phones: one list per day. */}
          <div className="flex flex-col gap-4 md:hidden">
            {days.map((d) => {
              const dayPlans = week.plans.filter(
                (p) => p.date === d && (!chosen || p.employeeId === chosen._id),
              );
              // One person: also show their shifts at other places that day.
              const dayElsewhere = chosen
                ? week.elsewhere.filter(
                    (p) => p.date === d && p.employeeId === chosen._id,
                  )
                : [];
              return (
                <section
                  key={d}
                  aria-label={`${dayName(d)} ${formatDateKey(d)}`}
                  aria-current={d === today ? "date" : undefined}
                  className="border-t border-foreground"
                >
                  <div className="flex min-h-11 items-center justify-between gap-2 px-1 pt-1">
                    <h2 className="label-mono text-sm">
                      {dayName(d)} {shortDate(d)}
                      {d === today && (
                        <span className="text-brand"> · Today</span>
                      )}
                    </h2>
                    {/* Day summary: people planned (or the chosen person's shifts) and,
                        at the Hotel, booked rooms that night (tap to change). */}
                    <div className="flex items-center gap-3">
                      <span className="label-mono text-xs whitespace-nowrap">
                        {chosen ? (
                          <>
                            <span className="text-sm font-bold">
                              {dayPlans.length}
                            </span>{" "}
                            {dayPlans.length === 1 ? "shift" : "shifts"}
                          </>
                        ) : (
                          <>
                            <span className="text-sm font-bold">
                              {uniquePeople(dayPlans)}
                            </span>{" "}
                            {uniquePeople(dayPlans) === 1 ? "person" : "people"}
                          </>
                        )}
                      </span>
                      {hasRooms && placeId !== null && (
                        <RoomsCell
                          withWord
                          locationId={placeId as Id<"locations">}
                          date={d}
                          dayLabel={`${dayName(d)} ${shortDate(d)}`}
                          rooms={roomsOn(d)}
                          className="border-l border-border pl-3"
                        />
                      )}
                    </div>
                  </div>
                  <ul className="divide-y divide-border">
                    {dayPlans.map((p) => {
                      const flag = flagFor(p);
                      return (
                        <li key={p._id}>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className={cn(
                              "flex min-h-12 w-full items-baseline justify-between gap-3 px-1 py-2 text-left hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                              flag && "border-l-4 border-brand pl-2",
                            )}
                          >
                            <span className="flex min-w-0 flex-col">
                              <span className="text-base font-medium">
                                {people.find((x) => x._id === p.employeeId)
                                  ?.name ??
                                  week.staff.find((x) => x._id === p.employeeId)
                                    ?.name}
                              </span>
                              {/* Own line, so the time on the right keeps its one line. */}
                              {flag && (
                                <span className="label-mono text-xs font-bold text-brand">
                                  {planFlagText(flag)}
                                </span>
                              )}
                              {jobName(p.jobId) && (
                                <span className="label-mono text-xs text-muted-foreground">
                                  {jobName(p.jobId)}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-base whitespace-nowrap tabular-nums">
                              {timeRange(p)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {dayElsewhere.map((p) => (
                      <li
                        key={p._id}
                        className="label-mono flex min-h-12 items-center justify-between gap-3 border border-dashed border-border px-1 py-2 text-xs text-muted-foreground"
                      >
                        <span>{p.locationName}</span>
                        <span className="tabular-nums">{timeRange(p)}</span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    variant="outline"
                    className="mt-1 h-11 w-full text-base"
                    onClick={() => openAdd(d, chosen?._id)}
                  >
                    <Plus aria-hidden className="size-4" /> Plan a shift
                    <span className="sr-only">
                      {chosen ? ` for ${chosen.name}` : ""} on {dayName(d)}{" "}
                      {formatDateKey(d)}
                    </span>
                  </Button>
                </section>
              );
            })}

            {/* Phones: everyone on this place's list, to set status (sick, on vacation…)
                and read or write the note. On laptops the name in the table does this. */}
            {shownPeople.length > 0 && (
              <section
                id="schedule-people"
                aria-labelledby="schedule-people-heading"
                className="scroll-mt-4 border-t border-foreground"
              >
                <h2
                  id="schedule-people-heading"
                  className="label-mono px-1 pt-2 text-sm"
                >
                  Status and notes
                </h2>
                <ul className="divide-y divide-border">
                  {[...shownPeople]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((person) => (
                      <li key={person._id}>
                        <button
                          type="button"
                          onClick={() => openNote(person)}
                          aria-label={`${person.name}: status and note`}
                          className="flex min-h-12 w-full items-center justify-between gap-3 px-1 py-2 text-left hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="text-base font-medium">
                              {person.name}
                            </span>
                            {person.note && (
                              <span className="line-clamp-1 text-xs text-muted-foreground">
                                Note: {person.note}
                              </span>
                            )}
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            {!person.active ? (
                              <DeactivatedTag />
                            ) : (
                              <StatusTag status={person.status} />
                            )}
                            <Pencil
                              aria-hidden
                              className="size-4 text-muted-foreground"
                            />
                          </span>
                        </button>
                        {!person.active && (
                          <RemoveLeftovers
                            name={person.name}
                            ids={week.plans
                              .filter((p) => p.employeeId === person._id)
                              .map((p) => p._id)}
                          />
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </div>

          {/* Laptops and tablets: people × days. */}
          {/* `relative` makes this the containing block of the hidden (sr-only, absolute) place
              labels inside the table, so they are clipped here and can't widen the whole page. */}
          <div className="relative hidden overflow-x-auto border-t border-foreground md:block">
            {/* 58rem fits next to the sidebar on a 1280px laptop (Sunday and Hours stay in view);
                narrower screens scroll sideways with the names pinned. */}
            <table className="w-full min-w-[58rem] table-fixed border-collapse text-sm">
              {/* Column widths here: with table-fixed the first row decides them, and that is
                  now the summary row, not the day names. */}
              <colgroup>
                <col className="w-36" />
                {days.map((d) => (
                  <col key={d} />
                ))}
                <col className="w-20" />
              </colgroup>
              <thead>
                {/* Day summary above the day names: people planned (unique, so a split day
                    counts once; always everyone here, also with one person picked) and,
                    at the Hotel, booked rooms that night (click to change). */}
                <tr className="border-b border-border">
                  <th
                    scope="row"
                    className="label-mono sticky left-0 z-10 bg-background p-2 text-left text-xs font-normal"
                  >
                    People
                    {chosen && (
                      <span className="block text-muted-foreground">
                        Everyone
                      </span>
                    )}
                  </th>
                  {days.map((d) => (
                    <td
                      key={d}
                      className={cn(
                        "p-2 text-base font-bold tabular-nums",
                        d === today && "bg-muted",
                      )}
                    >
                      {uniquePeople(week.plans.filter((p) => p.date === d))}
                    </td>
                  ))}
                  <td />
                </tr>
                {hasRooms && placeId !== null && (
                  <tr className="border-b border-border">
                    <th
                      scope="row"
                      className="label-mono sticky left-0 z-10 bg-background p-2 text-left text-xs font-normal"
                    >
                      Rooms
                      <span className="block text-muted-foreground">
                        Booked that night
                      </span>
                    </th>
                    {days.map((d) => (
                      <td
                        key={d}
                        className={cn("px-1 py-0", d === today && "bg-muted")}
                      >
                        <RoomsCell
                          locationId={placeId as Id<"locations">}
                          date={d}
                          dayLabel={`${dayName(d)} ${shortDate(d)}`}
                          rooms={roomsOn(d)}
                          className="w-full px-1"
                        />
                      </td>
                    ))}
                    <td />
                  </tr>
                )}
                <tr className="border-b border-foreground">
                  <th
                    scope="col"
                    className="label-mono sticky left-0 z-10 w-36 bg-background p-2 text-left text-xs font-normal"
                  >
                    Person
                  </th>
                  {days.map((d) => (
                    <th
                      key={d}
                      scope="col"
                      className={cn(
                        "label-mono p-2 text-left text-xs font-normal",
                        d === today && "bg-muted",
                      )}
                    >
                      {dayName(d)} {shortDate(d)}
                      {d === today && (
                        <span className="block text-brand">Today</span>
                      )}
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="label-mono w-20 p-2 text-right text-xs font-normal"
                  >
                    Hours
                  </th>
                </tr>
              </thead>
              <tbody>
                {people.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="p-4 text-base text-muted-foreground"
                    >
                      {emptyText}
                    </td>
                  </tr>
                )}
                {groups.map((g) => [
                  <tr
                    key={`group-${g.key}`}
                    // One group only (e.g. no jobs set up yet): its heading adds nothing.
                    className={cn(
                      "border-b border-foreground",
                      groups.length === 1 && "hidden",
                    )}
                  >
                    <th
                      scope="colgroup"
                      colSpan={9}
                      className="sticky left-0 bg-background px-2 pt-4 pb-1 text-left font-normal"
                    >
                      <span className="label-mono text-sm font-bold">
                        {g.title}
                      </span>{" "}
                      <span className="label-mono text-xs text-muted-foreground">
                        · {g.people.length}
                      </span>
                    </th>
                  </tr>,
                  ...g.people.map((person) => {
                    const mine = week.plans.filter(
                      (p) => p.employeeId === person._id,
                    );
                    const away = week.elsewhere.filter(
                      (p) => p.employeeId === person._id,
                    );
                    const total = mine.reduce(
                      (sum, p) => sum + (p.end - p.start),
                      0,
                    );
                    return (
                      <tr
                        key={person._id}
                        className="border-b border-border align-top"
                      >
                        <th
                          scope="row"
                          className="sticky left-0 z-10 bg-background p-2 text-left font-normal"
                        >
                          {/* Click the name to set their status (sick, on vacation…) and note. */}
                          <button
                            type="button"
                            onClick={() => openNote(person)}
                            aria-label={`${person.name}: status and note`}
                            className="group block min-h-11 w-full text-left focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                          >
                            <span className="block text-base font-medium underline-offset-4 group-hover:underline">
                              {person.name}
                            </span>
                            <span className="label-mono flex items-center gap-1 text-xs text-muted-foreground group-hover:text-foreground">
                              <Pencil aria-hidden className="size-3" />
                              Status &amp; note
                            </span>
                          </button>
                          {person.fromElsewhere && person.homeLocationName && (
                            <span className="label-mono block text-xs text-muted-foreground">
                              usually {person.homeLocationName}
                            </span>
                          )}
                          {!person.active ? (
                            <span className="mt-1 block">
                              <DeactivatedTag />
                              <RemoveLeftovers
                                name={person.name}
                                ids={mine.map((p) => p._id)}
                              />
                            </span>
                          ) : (
                            person.status !== "working" && (
                              <span className="mt-1 block">
                                <StatusTag status={person.status} />
                              </span>
                            )
                          )}
                          {person.note && (
                            <span
                              className="mt-1 line-clamp-2 border-l-2 border-foreground pl-2 text-xs text-muted-foreground"
                              title={person.note}
                            >
                              <span className="label-mono text-foreground">
                                Note:
                              </span>{" "}
                              {person.note}
                            </span>
                          )}
                        </th>
                        {days.map((d) => {
                          const cell = mine.filter((p) => p.date === d);
                          const other = away.filter((p) => p.date === d);
                          return (
                            <td
                              key={d}
                              className={cn("p-1", d === today && "bg-muted")}
                            >
                              <div className="flex flex-col gap-1">
                                {cell.map((p) => {
                                  // Sick, on vacation, deactivated…: maroon outline + the word,
                                  // so an uncovered day stands out.
                                  const flag = flagFor(p);
                                  return (
                                    <button
                                      key={p._id}
                                      type="button"
                                      onClick={() => openEdit(p)}
                                      aria-label={`${person.name}, ${dayName(d)} ${formatDateKey(d)}, ${timeRange(p)}${jobName(p.jobId) ? `, ${jobName(p.jobId)}` : ""}${flag ? `, ${planFlagText(flag)}` : ""}. Change`}
                                      className={cn(
                                        "min-h-11 border border-foreground bg-card px-1 py-1 text-left text-[0.8125rem] whitespace-nowrap tabular-nums hover:bg-foreground hover:text-background focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                                        flag &&
                                          "border-2 border-brand text-brand hover:bg-brand hover:text-brand-foreground",
                                      )}
                                    >
                                      {timeRange(p)}
                                      {/* Label on its own line (never cut), the reason under it. */}
                                      {flag && (
                                        <span
                                          className="label-mono block text-xs font-bold"
                                          title={planFlagText(flag)}
                                        >
                                          {flag.label}
                                          {flag.reason && (
                                            <span className="block max-w-[8rem] truncate font-normal">
                                              {flag.reason}
                                            </span>
                                          )}
                                        </span>
                                      )}
                                      {/* Covering another job than usual: say which. */}
                                      {p.jobId && p.jobId !== person.jobId && (
                                        <span className="label-mono block truncate text-xs">
                                          {jobName(p.jobId)}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                                {other.map((p) => (
                                  // Planned at another place: a 1-letter place tint (as in the
                                  // worker calendar) so the time fits on one line (audit #9).
                                  <span
                                    key={p._id}
                                    className="flex items-center gap-1 border border-dashed border-border px-1 py-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
                                  >
                                    <span
                                      aria-hidden
                                      className={cn(
                                        "label-mono inline-flex size-4 shrink-0 items-center justify-center border text-[0.7rem] font-bold",
                                        placeColor(p.locationName ?? ""),
                                      )}
                                    >
                                      {(p.locationName ?? "?").charAt(0)}
                                    </span>
                                    <span className="sr-only">
                                      {p.locationName}
                                    </span>
                                    {timeRange(p)}
                                  </span>
                                ))}
                                {cell.length === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => openAdd(d, person._id)}
                                    aria-label={`Plan ${person.name} on ${dayName(d)} ${formatDateKey(d)}`}
                                    className="flex min-h-11 items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                                  >
                                    <Plus aria-hidden className="size-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        })}
                        <td className="p-2 text-right font-semibold whitespace-nowrap tabular-nums">
                          {total > 0 ? formatDuration(total) : "–"}
                        </td>
                      </tr>
                    );
                  }),
                ])}
              </tbody>
            </table>
          </div>
        </>
      )}

      <PlanDialog
        mode={dialog}
        // Everyone active can be planned; people who don't work at this place are marked
        // with their usual place. Deactivated people with plans here are listed too (can't be
        // chosen), so their leftover shift still shows who it was.
        people={[
          ...(week?.staff ?? []).map((p) => {
            const here = people.find((x) => x._id === p._id);
            return {
              _id: p._id,
              name:
                (!here || here.fromElsewhere) && p.homeLocationName
                  ? `${p.name} (${p.homeLocationName})`
                  : p.name,
              jobId: p.jobId,
              note: here?.note,
              status: p.status,
            };
          }),
          ...people
            .filter((p) => !p.active)
            .map((p) => ({
              _id: p._id,
              name: p.name,
              jobId: p.jobId,
              note: p.note,
              status: p.status,
              active: false,
            })),
        ]}
        planned={[
          ...(week?.plans ?? []).map((p) => ({
            ...p,
            placeName: place?.name ?? "",
          })),
          ...(week?.elsewhere ?? []).map((p) => ({
            ...p,
            placeName: p.locationName,
          })),
        ]}
        loadedDays={week ? week.days : []}
        isAdmin={isAdmin}
        jobs={jobs.filter((j) => j.active)}
        onClose={() => setDialog(null)}
        onPlanAnother={(employeeId, date) => openAdd(date, employeeId)}
      />
      <NoteDialog person={notePerson} onClose={() => setNotePerson(null)} />
    </AdminPage>
  );
}

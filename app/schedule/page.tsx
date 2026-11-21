"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { useT, type T } from "@/components/LanguageProvider";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { PeopleCheckList, PeoplePicker, PickedPeople } from "@/components/PeoplePicker";
import { PlaceFilter } from "@/components/admin/PlaceFilter";
import {
  PlanDialog,
  type PlanDialogMode,
  type ShowAction,
} from "@/components/rota/PlanDialog";
import { NoteDialog, type NotePerson } from "@/components/rota/NoteDialog";
import { NotClockedInStrip } from "@/components/rota/NotClockedInStrip";
import { MonthView } from "@/components/rota/MonthView";
import { RoomsCell } from "@/components/rota/RoomsCell";
import { FilterField, FilterSheet } from "@/components/FilterSheet";
import { DateNav } from "@/components/DateNav";
import { Segmented } from "@/components/Segmented";
import { Label } from "@/components/ui/label";
import {
  StatusTag,
  placeColor,
  PLAN_OK,
  PLAN_REPLAN,
  PLAN_ELSEWHERE,
  PLAN_MISSED,
  PLAN_DONE,
  WORKED_UNPLANNED,
  planFlagText,
  replanLabel,
  shiftFlag,
  type PlanFlag,
  PlaceTags,
} from "@/components/admin/StaffStatus";
import {
  addDays,
  berlinDateKey,
  berlinToUtc,
  formatDateKey,
  formatDateRange,
  formatMonth,
  formatWeekday,
  monthRange,
  relativeMonthLabel,
  relativeWeekLabel,
  weekDateKeys,
} from "@/lib/time";
import { useNow } from "@/lib/useNow";
import { MissedWord, UnplannedBox, WorkedLine } from "@/components/rota/WorkedBits";
import {
  planOutcome,
  unplannedWork,
  workedFor,
  type PlanOutcome,
} from "@/lib/scheduleStatus";
import {
  formatPlannedTotal,
  planRange,
  planRangeLong,
  planBreak,
  plannedTotal,
} from "@/lib/plan";
import { cn } from "@/lib/utils";
import { AdminPage } from "@/components/admin/AdminShell";
import { HeaderIconButton, PageHeader } from "@/components/admin/PageHeader";

type Week = FunctionReturnType<typeof api.rota.week>;
type Plan = Week["plans"][number];

/** "Mon" for a Berlin date key (in the reader's language). */
// The phone "Status and notes" list under the days (hidden 2026-11-17; true brings it back).
const SHOW_PHONE_PEOPLE = false;
const dayName = (key: string, t: T) =>
  formatWeekday(berlinToUtc(key, "12:00") ?? 0, t.locale);
/** "02.11." */
const shortDate = (key: string) => formatDateKey(key).slice(0, 6);

// The schedule: plan who works when, one week and one place at a time. Laptop: a grid of people
// × days using the full width (person column pinned when it scrolls). Phone: one list per day.
export default function SchedulePage() {
  const t = useT();
  const timeRange = (p: Parameters<typeof planRange>[0]) => planRange(p, t);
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
  // Person picker: everyone, or the people ticked (2026-11-21: several at once). With exactly
  // one, the old one-person view (their shifts elsewhere too, + plans them).
  const [personChoices, setPersonChoices] = useState<string[]>([]);
  // Phones show one day of the week at a time (a 7-day strip picks it); null = today if it's
  // in the week shown, else Monday. Laptops show the whole week as before.
  const [phoneDayChoice, setPhoneDayChoice] = useState<string | null>(null);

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
    thisMonth === null ||
    shownMonth === null
  ) {
    return <LoadingBlocks />;
  }
  if (places.length === 0) {
    return (
      <AdminPage>
        <PageHeader title={t("Schedule")} />
        <p className="text-lg">
          {t(
            "No places yet. An admin adds them under Setup → Places & stickers.",
          )}
        </p>
      </AdminPage>
    );
  }

  const days = weekDateKeys(shownWeek);
  const phoneDay =
    phoneDayChoice && days.includes(phoneDayChoice)
      ? phoneDayChoice
      : days.includes(today)
        ? today
        : days[0];
  const people = week?.people ?? [];
  const isAdmin = me?.role === "admin";
  // Booked rooms per night: only for a place with rooms (the Hotel).
  const hasRooms = week?.hasRooms === true;
  const roomsOn = (d: string) => week?.rooms.find((r) => r.date === d)?.rooms;
  // Counts people, not shifts: a split day (two shifts) is still one person.
  const uniquePeople = (plans: { employeeId: Id<"employees"> }[]) =>
    new Set(plans.map((p) => p.employeeId)).size;
  // What became of each plan (worked / missed / not coming / still ahead), and what was
  // worked without a plan (2026-11-16). Before the first clock reading nothing counts as missed.
  const workedAll = week?.worked ?? [];
  const allPlans = [...(week?.plans ?? []), ...(week?.elsewhere ?? [])];
  const workedOfPerson = (id: string) => workedAll.filter((w) => w.employeeId === id);
  const plansOfPerson = (id: string) => allPlans.filter((p) => p.employeeId === id);
  const outcomeOf = (p: Plan): PlanOutcome =>
    now === null
      ? "upcoming"
      : planOutcome(p, workedOfPerson(p.employeeId), plansOfPerson(p.employeeId), now);
  const workedBy = (p: Plan) =>
    workedFor(p, workedOfPerson(p.employeeId), plansOfPerson(p.employeeId));
  // Worked at THIS place on that day, and no plan (anywhere) covers it.
  const unplannedHere = (personId: string, date: string) =>
    unplannedWork(workedOfPerson(personId), plansOfPerson(personId)).filter(
      (w) => w.date === date && w.locationId === placeId,
    );
  // Status has no dates yet ("sick from now until changed back"), so only shifts from today
  // on are flagged; past days stay as they were.
  const flagFor = (plan: Plan): PlanFlag | null => {
    // Marked "Not coming" on the dashboard: this shift needs cover (any day, it's a fact).
    if (plan.absenceReason)
      return { label: t("Not coming"), reason: plan.absenceReason };
    if (plan.date < (today ?? "")) return null;
    const person = people.find((x) => x._id === plan.employeeId);
    const label = person ? shiftFlag(person.status, t) : null;
    return label ? { label } : null;
  };
  const emptyText = isAdmin
    ? t("Nobody works here yet. Add people and set where they work under Staff.")
    : t(
        "Nobody works here yet. An admin adds people and sets where they work under Staff.",
      );
  const openNote = (person: (typeof people)[number]) =>
    setNotePerson({
      _id: person._id,
      name: person.name,
      details: [jobName(person.jobId), person.homeLocationName]
        .filter(Boolean)
        .join(" · "),
      note: person.note,
      status: person.status,
    });
  // The chosen person, if they're on this place's list; otherwise (e.g. after switching
  // place) everyone is shown.
  const chosenList = people.filter((p) => personChoices.includes(p._id));
  const chosen = chosenList.length === 1 ? chosenList[0] : null;
  const picked = chosenList.length > 0 ? new Set<string>(chosenList.map((p) => p._id)) : null;
  const shownPeople = chosenList.length > 0 ? chosenList : people;
  // Labels for the Person picker (Base UI's Select shows these for the chosen value).
  const peopleByName = [...people].sort((a, b) => a.name.localeCompare(b.name));
  const personOptions = peopleByName.map((p) => ({ id: p._id as string, label: p.name }));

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
        title: jobName(person.jobId) ?? t("No usual job"),
        people: [person],
      });
  }

  // "This week", "In 3 weeks", "Last month"… (lib/time, shared with the Timesheet).
  const weekLabel = relativeWeekLabel(thisWeek, shownWeek, t);
  const monthLabel = relativeMonthLabel(thisMonth, shownMonth, t);
  const relativeLabel = view === "week" ? weekLabel : monthLabel;
  const rangeText =
    view === "week"
      ? formatDateRange(days[0], days[6], t.locale)
      : formatMonth(shownMonth, t.locale);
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
    setPhoneDayChoice(date);
    setMonthStart(monthRange(date).from);
  };
  const openWeekOf = (date: string) => {
    setWeekStart(weekDateKeys(date)[0]);
    setPhoneDayChoice(date);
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
  // "Plan schedule" (header): the same dialog, nothing chosen yet; the place can be
  // changed inside. Day = today if it's on screen, else the first day shown.
  const openCreate = () => {
    if (!place) return;
    const shown =
      view === "week"
        ? { from: days[0], to: days[6] }
        : { from: monthDays.from, to: monthDays.to };
    setDialog({
      kind: "add",
      placeId: place._id,
      placeName: place.name,
      date: today >= shown.from && today <= shown.to ? today : shown.from,
      choosePlace: true,
    });
  };
  // After adding: if the new plan isn't on screen, the toast gets "Show" to go there.
  const showAction: ShowAction = (pid, date, employeeId) => {
    const shown =
      pid === placeId &&
      (view === "week"
        ? days.includes(date)
        : date >= monthDays.from && date <= monthDays.to) &&
      (!picked || picked.has(employeeId));
    if (shown) return undefined;
    return () => {
      setPlaceChoice(pid);
      setWeekStart(weekDateKeys(date)[0]);
      setMonthStart(monthRange(date).from);
      if (picked && !picked.has(employeeId)) setPersonChoices([]);
    };
  };
  const openEdit = (plan: Plan) =>
    place &&
    setDialog({ kind: "edit", placeId: place._id, placeName: place.name, plan });

  // Week | Month and the date navigation: inline in the toolbar from 640px, in the Filter
  // dialog on phones.
  const viewControls = (
    <>
      <Segmented
        label={t("View")}
        options={[
          { value: "week", label: t("Week") },
          { value: "month", label: t("Month") },
        ]}
        value={view}
        onChange={setView}
      />
      <DateNav
        className="w-full sm:w-auto"
        unit={view}
        range={rangeText}
        onStep={step}
        atToday={atNow}
        onToday={() =>
          view === "week" ? setWeekStart(null) : setMonthStart(null)
        }
        jump={{
          value: view === "week" ? shownWeek : shownMonth,
          onChange: jumpTo,
        }}
      />
    </>
  );

  return (
    <AdminPage>
      <PageHeader
        title={t("Schedule")}
        actions={
          <Button
            variant="brand"
            className="h-11 px-5 text-base"
            onClick={openCreate}
          >
            <Plus aria-hidden className="size-4" /> {t("Plan schedule")}
          </Button>
        }
        // Phones (Nilesh 2026-11-21): "+" and the filter icon side by side on the title line;
        // week/month, dates, place and people sit in the Filter dialog.
        phoneActions={
          <>
            <HeaderIconButton
              label={t("Plan schedule")}
              tip={t("Plan a shift")}
              onClick={openCreate}
            >
              <Plus aria-hidden className="size-5" />
            </HeaderIconButton>
            <FilterSheet
              iconOnly
              active={picked ? 1 : 0}
              onReset={() => setPersonChoices([])}
            >
              <FilterField label={t("View")}>
                <div className="flex flex-col gap-2">{viewControls}</div>
              </FilterField>
            {places.length > 1 && (
              <PlaceFilter
                label={t("Place")}
                places={places}
                value={placeId ?? ""}
                allowAll={false}
                onChange={setPlaceChoice}
              />
            )}
            <PeopleCheckList
              label={t("Person")}
              people={personOptions}
              value={chosenList.map((p) => p._id)}
              onChange={setPersonChoices}
            />
            </FilterSheet>
          </>
        }
        description={
          // Where you are in words + the dates: "THIS WEEK · 9 – 15 Nov 2026" (2026-11-15).
          <>
            {/* Phones: the dates only (Nilesh 2026-11-21). */}
            <span className="label-mono text-sm max-sm:hidden">{relativeLabel}</span>
            <span aria-hidden className="max-sm:hidden"> · </span>
            <span className="sr-only">, </span>
            <span className="text-sm font-medium text-foreground">
              {rangeText}
            </span>
            {/* Phones: the place picker sits in the Filter dialog, so the place shown is named
                here as its colour tag (Nilesh 2026-11-17; on the date line since 2026-11-21,
                so the title, "+" and the filter icon fit one line at 360px). */}
            {place && (
              <span className="ml-2 inline-block align-middle sm:hidden">
                <PlaceTags names={[place.name]} />
              </span>
            )}
          </>
        }
      />

      {/* Phones: whose shifts are shown, when people are picked in the Filter dialog. */}
      <PickedPeople
        people={chosenList.map((p) => ({ id: p._id, label: p.name }))}
        onChange={setPersonChoices}
      />

      {/* Managers have no Dashboard: their "Not clocked in" alerts sit here (2026-11-21).
          Admins see them on the Dashboard. */}
      {me?.role === "manager" && <NotClockedInStrip now={now} />}

      {/* One compact toolbar, same as the Timesheet (2026-11-15): view + dates on the left,
          place + person pushed right from 1280px (wraps below, stacks on phones). No visible
          PLACE / PERSON labels: screen readers still get them. */}
      <section
        aria-label={t("Calendar")}
        className="hidden flex-wrap items-center gap-x-2 gap-y-2 sm:flex"
      >
        <div className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-2 sm:w-auto">
          {viewControls}
        </div>
        <div className="hidden flex-wrap items-center gap-2 sm:flex xl:ml-auto">
          {places.length > 1 && (
            <PlaceFilter
              label={t("Place")}
              hideLabel
              places={places}
              value={placeId ?? ""}
              allowAll={false}
              onChange={setPlaceChoice}
            />
          )}
          <div>
            <Label htmlFor="schedule-person" className="sr-only">
              {t("Person")}
            </Label>
            <PeoplePicker
              id="schedule-person"
              people={personOptions}
              value={chosenList.map((p) => p._id)}
              onChange={setPersonChoices}
            />
          </div>
        </div>

      </section>

      {view === "month" && placeId !== null ? (
        <MonthView
          monthStart={shownMonth}
          locationId={placeId as Id<"locations">}
          employeeId={chosen?._id}
          employeeIds={picked && !chosen ? [...picked] as Id<"employees">[] : undefined}
          today={today}
          onOpenWeek={openWeekOf}
        />
      ) : week === undefined ? (
        <LoadingBlocks />
      ) : (
        <>
          {/* Colour key only (Nilesh 2026-11-17: no counts line; every box carries its word). */}
          <ScheduleKey />
          {/* Phones: no "Status and notes" link or list (Nilesh 2026-11-17: hidden); status
              and notes are set from the laptop week table (tap a name). */}
          {people.length === 0 && (
            <p className="text-lg md:hidden">{emptyText}</p>
          )}

          {/* Phones: one day at a time. The strip shows every day of the week with how many
              are on (or the chosen person's shifts); tap a day to see it. */}
          <div className="flex flex-col gap-4 md:hidden">
            <div
              role="group"
              aria-label={t("Day")}
              className="grid grid-cols-7 border-t border-l border-foreground"
            >
              {days.map((d) => {
                const n = chosen
                  ? week.plans.filter((p) => p.date === d && p.employeeId === chosen._id).length
                  : uniquePeople(
                      week.plans.filter(
                        (p) => p.date === d && (!picked || picked.has(p.employeeId)),
                      ),
                    );
                const on = d === phoneDay;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${dayName(d, t)} ${formatDateKey(d)}: ${
                      chosen
                        ? t.plural(n, "{n} shift", "{n} shifts")
                        : `${n} ${t("staff on")}`
                    }`}
                    onClick={() => setPhoneDayChoice(d)}
                    className={cn(
                      "flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 border-r border-b border-foreground py-1 focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                      on
                        ? "bg-foreground text-background"
                        : d === today
                          ? "bg-table-head-today hover:bg-muted"
                          : "hover:bg-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "label-mono text-xs",
                        d === today && !on && "text-brand",
                      )}
                    >
                      {dayName(d, t)}
                    </span>
                    <span className="text-sm font-bold tabular-nums">
                      {Number(d.slice(8))}
                    </span>
                    <span className="label-mono text-[0.6875rem] tabular-nums opacity-70">
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>
            {days.filter((d) => d === phoneDay).map((d) => {
              const dayPlans = week.plans.filter(
                (p) => p.date === d && (!picked || picked.has(p.employeeId)),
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
                  aria-label={`${dayName(d, t)} ${formatDateKey(d)}`}
                  aria-current={d === today ? "date" : undefined}
                  className="border-t border-foreground"
                >
                  <div className="flex min-h-11 items-center justify-between gap-2 px-1 pt-1">
                    <h2 className="label-mono text-sm">
                      {dayName(d, t)} {shortDate(d)}
                      {d === today && (
                        <span className="text-brand"> · {t("Today")}</span>
                      )}
                    </h2>
                    {/* Day summary: at the Hotel, booked rooms that night (tap to change),
                        then staff on (or the chosen person's shifts): "23 ROOMS ✎ · 2 STAFF ON". */}
                    <div className="flex items-center gap-2">
                      {hasRooms && placeId !== null && (
                        <>
                          <RoomsCell
                            withWord
                            locationId={placeId as Id<"locations">}
                            date={d}
                            dayLabel={`${dayName(d, t)} ${shortDate(d)}`}
                            rooms={roomsOn(d)}
                          />
                          <span aria-hidden className="text-muted-foreground">
                            ·
                          </span>
                        </>
                      )}
                      <span className="label-mono text-xs whitespace-nowrap">
                        {chosen ? (
                          <>
                            <span className="text-sm font-bold">
                              {dayPlans.length}
                            </span>{" "}
                            {t.plural(dayPlans.length, "shift", "shifts")}
                          </>
                        ) : (
                          <>
                            <span className="text-sm font-bold">
                              {uniquePeople(dayPlans)}
                            </span>{" "}
                            {t("staff on")}
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                  <ul className="flex flex-col gap-1">
                    {dayPlans.map((p) => {
                      const flag = flagFor(p);
                      const outcome = outcomeOf(p);
                      return (
                        <li key={p._id}>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className={cn(
                              "flex min-h-12 w-full items-baseline justify-between gap-3 border px-2 py-2 text-left hover:border-foreground hover:bg-foreground hover:text-background focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                              flag
                                ? `border-2 ${PLAN_REPLAN}`
                                : outcome === "missed"
                                  ? `border-2 ${PLAN_MISSED}`
                                  : outcome === "worked"
                                    ? PLAN_DONE
                                    : PLAN_OK,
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
                                <span className="label-mono text-xs font-bold">
                                  {planFlagText(flag, t)}
                                </span>
                              )}
                              {jobName(p.jobId) && (
                                <span className="label-mono text-xs opacity-80">
                                  {jobName(p.jobId)}
                                </span>
                              )}
                              {outcome === "worked" && now !== null && (
                                <WorkedLine
                                  shifts={workedBy(p)}
                                  workedOfPerson={workedOfPerson(p.employeeId)}
                                  now={now}
                                />
                              )}
                              {outcome === "missed" && !flag && <MissedWord />}
                            </span>
                            <span className="flex shrink-0 flex-col items-end">
                              <span className="text-base whitespace-nowrap tabular-nums">
                                {timeRange(p)}
                              </span>
                              {!!p.breakMin && (
                                <span className="label-mono text-xs opacity-80">
                                  {t("{min}m break", { min: p.breakMin })}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {now !== null &&
                      people
                        .filter((x) => !picked || picked.has(x._id))
                        .flatMap((x) =>
                          unplannedHere(x._id, d).map((w) => ({ w, x })),
                        )
                        .map(({ w, x }) => (
                          <li key={w._id} className="flex items-start gap-2">
                            <span className="min-w-0 flex-1">
                              <span className="label-mono block px-1 text-xs text-muted-foreground">
                                {x.name}
                              </span>
                              <UnplannedBox
                                shift={w}
                                workedOfPerson={workedOfPerson(x._id)}
                                now={now}
                              />
                            </span>
                          </li>
                        ))}
                    {dayElsewhere.map((p) => (
                      <li
                        key={p._id}
                        className={cn(
                          "label-mono flex min-h-12 items-center justify-between gap-3 border px-1 py-2 text-xs",
                          PLAN_ELSEWHERE,
                        )}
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
                    <Plus aria-hidden className="size-4" /> {t("Plan a shift")}
                    <span className="sr-only">
                      {" "}
                      {chosen
                        ? t("for {name} on {day}", {
                            name: chosen.name,
                            day: `${dayName(d, t)} ${formatDateKey(d)}`,
                          })
                        : t("on {day}", {
                            day: `${dayName(d, t)} ${formatDateKey(d)}`,
                          })}
                    </span>
                  </Button>
                </section>
              );
            })}

            {/* Phones: everyone on this place's list, to set status (sick, on vacation…)
                and read or write the note. On laptops the name in the table does this. */}
            {SHOW_PHONE_PEOPLE && shownPeople.length > 0 && (
              <section
                id="schedule-people"
                aria-labelledby="schedule-people-heading"
                className="scroll-mt-4 border-t border-foreground"
              >
                <h2
                  id="schedule-people-heading"
                  className="label-mono px-1 pt-2 text-sm"
                >
                  {t("Status and notes")}
                </h2>
                <ul className="divide-y divide-border">
                  {[...shownPeople]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((person) => (
                      <li key={person._id}>
                        <button
                          type="button"
                          onClick={() => openNote(person)}
                          aria-label={t("{name}: status and note", {
                            name: person.name,
                          })}
                          className="flex min-h-12 w-full items-center justify-between gap-3 px-1 py-2 text-left hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="text-base font-medium">
                              {person.name}
                            </span>
                            {person.note && (
                              <span className="line-clamp-1 text-xs text-muted-foreground">
                                {t("Note: {note}", { note: person.note })}
                              </span>
                            )}
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <StatusTag status={person.status} />
                            <Pencil
                              aria-hidden
                              className="size-4 text-muted-foreground"
                            />
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </div>

          {/* Laptops and tablets: people × days. */}
          {/* `relative` makes this the containing block of the hidden (sr-only, absolute) place
              labels inside the table, so they are clipped here and can't widen the whole page. */}
          {/* Tablets and small laptops: the week is wider than the screen; say so. */}
          <p className="hidden text-sm text-muted-foreground md:block xl:hidden">
            {t("Scroll the table sideways to see every day and the hours.")}
          </p>
          <div className="relative hidden overflow-x-auto border-t border-foreground md:block">
            {/* 58rem fits next to the sidebar on a 1280px laptop (Sunday and Hours stay in view);
                narrower screens scroll sideways with the names pinned. */}
            <table className="w-full min-w-[58rem] table-fixed border-collapse text-sm [&_:is(td,th)]:border-r [&_:is(td,th)]:border-border [&_:is(td,th):last-child]:border-r-0">
              {/* Column widths here: with table-fixed the first row decides them, and that is
                  now the summary row, not the day names. */}
              <colgroup>
                <col className="w-[144px]" />
                {days.map((d) => (
                  <col key={d} />
                ))}
                <col className="w-[84px]" />
              </colgroup>
              <thead>
                {/* Day summary above the day names: at the Hotel, booked rooms that night
                    (click to change; first, Nilesh 2026-11-15), then staff on (unique people,
                    so a split day counts once; always everyone, also with one person picked). */}
                {hasRooms && placeId !== null && (
                  <tr className="border-b border-border">
                    <th
                      scope="row"
                      className="label-mono sticky left-0 z-10 bg-background p-2 text-left text-xs font-normal"
                    >
                      {t("Rooms booked")}
                    </th>
                    {days.map((d) => (
                      <td
                        key={d}
                        className={cn("px-1 py-0", d === today && "bg-muted")}
                      >
                        <RoomsCell
                          locationId={placeId as Id<"locations">}
                          date={d}
                          dayLabel={`${dayName(d, t)} ${shortDate(d)}`}
                          rooms={roomsOn(d)}
                          className="w-full px-1"
                        />
                      </td>
                    ))}
                    <td />
                  </tr>
                )}
                <tr className="border-b border-border">
                  <th
                    scope="row"
                    className="label-mono sticky left-0 z-10 bg-background p-2 text-left text-xs font-normal"
                  >
                    {t("Staff on")}
                    {picked && (
                      <span className="block text-muted-foreground">
                        {t("Everyone")}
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
                <tr className="border-b border-foreground">
                  <th
                    scope="col"
                    className="thead-band sticky left-0 z-10 w-36 p-2 text-left text-xs"
                  >
                    {t("Person")}
                  </th>
                  {days.map((d) => (
                    <th
                      key={d}
                      scope="col"
                      className={cn(
                        "thead-band p-2 text-left text-xs",
                        d === today && "[--th-bg:var(--table-head-today)]",
                      )}
                    >
                      {dayName(d, t)} {shortDate(d)}
                      {d === today && (
                        <span className="block text-brand">{t("Today")}</span>
                      )}
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="thead-band w-20 p-2 text-right text-xs"
                  >
                    {t("Hours")}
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
                    const total = plannedTotal(mine);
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
                            aria-label={t("{name}: status and note", {
                              name: person.name,
                            })}
                            title={t("Status & note")}
                            className="group block min-h-11 w-full text-left focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
                          >
                            {/* Name + a small pencil; the "STATUS & NOTE" line under every name
                                was noise (Hallmark audit 2026-11-21). The label is the
                                button's aria-label and tooltip. */}
                            <span className="block text-base font-medium underline-offset-4 group-hover:underline">
                              {person.name}
                              <Pencil
                                aria-hidden
                                className="ml-1.5 inline size-3 align-baseline text-muted-foreground group-hover:text-foreground"
                              />
                            </span>
                          </button>
                          {person.fromElsewhere && person.homeLocationName && (
                            <span className="label-mono block text-xs text-muted-foreground">
                              {t("usually {place}", {
                                place: person.homeLocationName,
                              })}
                            </span>
                          )}
                          {person.status !== "working" && (
                            <span className="mt-1 block">
                              <StatusTag status={person.status} />
                            </span>
                          )}
                          {person.note && (
                            <span
                              className="mt-1 line-clamp-2 border-l-2 border-foreground pl-2 text-xs text-muted-foreground"
                              title={person.note}
                            >
                              <span className="label-mono text-foreground">
                                {t("Note:")}
                              </span>{" "}
                              {person.note}
                            </span>
                          )}
                        </th>
                        {days.map((d) => {
                          const cell = mine.filter((p) => p.date === d);
                          const other = away.filter((p) => p.date === d);
                          const unplanned = unplannedHere(person._id, d);
                          return (
                            <td
                              key={d}
                              className={cn("p-1", d === today && "bg-muted")}
                            >
                              <div className="flex flex-col gap-1">
                                {cell.map((p) => {
                                  // Green = planned. Sick, on vacation, Not coming…: orange
                                  // with the word ("SICK · REPLAN"), so it stands out.
                                  const flag = flagFor(p);
                                  const outcome = outcomeOf(p);
                                  return (
                                    <button
                                      key={p._id}
                                      type="button"
                                      onClick={() => openEdit(p)}
                                      aria-label={t(
                                        "{name}, {day}, {times}{details}. Change",
                                        {
                                          name: person.name,
                                          day: `${dayName(d, t)} ${formatDateKey(d)}`,
                                          times: planRangeLong(p, t),
                                          details: `${planBreak(p, t)}${jobName(p.jobId) ? `, ${jobName(p.jobId)}` : ""}${flag ? `, ${planFlagText(flag, t)}` : ""}${outcome === "missed" ? `, ${t("Missed")}` : ""}`,
                                        },
                                      )}
                                      className={cn(
                                        "min-h-11 border px-1 py-1 text-left text-[0.8125rem] whitespace-nowrap tabular-nums hover:border-foreground hover:bg-foreground hover:text-background focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none",
                                        flag
                                          ? `border-2 ${PLAN_REPLAN}`
                                          : outcome === "missed"
                                            ? `border-2 ${PLAN_MISSED}`
                                            : outcome === "worked"
                                              ? PLAN_DONE
                                              : PLAN_OK,
                                      )}
                                    >
                                      {timeRange(p)}
                                      {/* Planned break: subtle, under the time. */}
                                      {!!p.breakMin && (
                                        <span className="label-mono block text-[0.6875rem] opacity-80">
                                          {t("{min}m break", { min: p.breakMin })}
                                        </span>
                                      )}
                                      {/* Label on its own line (never cut), the reason under it. */}
                                      {flag && (
                                        <span
                                          className="label-mono block text-xs font-bold whitespace-normal"
                                          title={planFlagText(flag, t)}
                                        >
                                          {replanLabel(flag, t)}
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
                                      {/* What really happened: worked (with the times) or missed. */}
                                      {outcome === "worked" && now !== null && (
                                        <WorkedLine
                                          shifts={workedBy(p)}
                                          workedOfPerson={workedOfPerson(person._id)}
                                          now={now}
                                        />
                                      )}
                                      {outcome === "missed" && !flag && <MissedWord />}
                                    </button>
                                  );
                                })}
                                {other.map((p) => (
                                  // Planned at another place: a 1-letter place tint (as in the
                                  // worker calendar) so the time fits on one line (audit #9).
                                  <span
                                    key={p._id}
                                    className={cn(
                                      "flex items-center gap-1 border px-1 py-1 text-xs whitespace-nowrap tabular-nums",
                                      PLAN_ELSEWHERE,
                                    )}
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
                                {now !== null &&
                                  unplanned.map((w) => (
                                    <UnplannedBox
                                      key={w._id}
                                      shift={w}
                                      workedOfPerson={workedOfPerson(person._id)}
                                      now={now}
                                    />
                                  ))}
                                {cell.length === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => openAdd(d, person._id)}
                                    aria-label={t("Plan {name} on {day}", {
                                      name: person.name,
                                      day: `${dayName(d, t)} ${formatDateKey(d)}`,
                                    })}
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
                          {total.ms > 0 ? formatPlannedTotal(total) : "–"}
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
        // Everyone active can be planned (names only; "usually works at …" is a note once
        // chosen). Deactivated people aren't listed (2026-11-15).
        people={(week?.staff ?? []).map((p) => ({
          _id: p._id,
          name: p.name,
          jobId: p.jobId,
          note: p.note,
          status: p.status,
          placeIds: p.placeIds,
          homePlaceName: p.homeLocationName,
        }))}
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
        places={places}
        showAction={showAction}
        jobs={jobs.filter((j) => j.active)}
        onClose={() => setDialog(null)}
        onPlanAnother={(employeeId, date) => openAdd(date, employeeId)}
      />
      <NoteDialog person={notePerson} onClose={() => setNotePerson(null)} />
    </AdminPage>
  );
}

/** The colour key above the week table: quiet, no rules around it (every box also carries its word). */
function ScheduleKey() {
  const t = useT();
  const key = "inline-block h-3 w-5 border align-[-2px]";
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span><span aria-hidden className={cn(key, PLAN_OK)} /> {t("Planned")}</span>
      <span><span aria-hidden className={cn(key, PLAN_DONE)} /> {t("Worked as planned")}</span>
      <span><span aria-hidden className={cn(key, "border-2", PLAN_MISSED)} /> {t("Missed")}</span>
      <span><span aria-hidden className={cn(key, WORKED_UNPLANNED)} /> {t("Worked, not planned")}</span>
      <span><span aria-hidden className={cn(key, "border-2", PLAN_REPLAN)} /> {t("Needs re-planning")}</span>
    </p>
  );
}

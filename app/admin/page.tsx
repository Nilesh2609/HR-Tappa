"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { Plus } from "lucide-react";
import { Fragment, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorMessage } from "@/lib/errors";
import { StateTag } from "@/components/StateTag";
import { Button } from "@/components/ui/button";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import {
  ReasonField,
  ShiftDialog,
  type ShiftDialogMode,
} from "@/components/admin/ShiftDialog";
import { PlaceTags, STATUS_LABELS } from "@/components/admin/StaffStatus";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  berlinDateKey,
  formatDate,
  formatDateKey,
  formatDateRange,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { useNow } from "@/lib/useNow";
import { planRange } from "@/lib/plan";
import {
  DAILY_LIMIT_MS,
  DAILY_WARN_MS,
  dayWords,
  timeWords,
} from "@/lib/worktime";
import { LongDayDialog, type LongDay } from "@/components/admin/LongDayDialog";
import { dayBreakdown, reachesAt } from "@/lib/breaks";

type OpenShift = FunctionReturnType<typeof api.shifts.openNow>[number];

/** Same rule as the tap and My hours: open longer than this = forgot to clock out (rule 9). */
const STALE_OPEN_MS = 12 * 60 * 60 * 1000;
/** Planned, no tap this long after the planned start = "Not clocked in". */
const LATE_MS = 15 * 60 * 1000;

/** "51m" under an hour, else "1h 05m"-style via formatDuration ("started 51m ago" reads better than "0h 51m"). */
function sinceText(ms: number): string {
  return ms < 60 * 60 * 1000
    ? `${Math.max(0, Math.floor(ms / 60000))}m`
    : formatDuration(ms);
}

// Admin dashboard: who's in now, open shifts that need attention and today's schedule. Updates live.
// Desktop-first: stats strip across the top, work on the left, today's plan on the right.
// Same language as Schedule / Timesheet / Staff (2026-11-15): header band with a mono "where"
// line, mono section heads with counts, tables with the header band and place colour tags.
export default function AdminDashboard() {
  const open = useQuery(api.shifts.openNow);
  const places = useQuery(api.locations.list);
  // For the header's "Add worked shift" (same dialog as the Timesheet).
  const employees = useQuery(api.employees.list);
  const now = useNow();
  // The page's own Berlin date: at midnight it changes, so the schedule moves on to the new
  // day by itself (the query can't notice time passing).
  const todayKey = now === null ? null : berlinDateKey(now);
  const planned = useQuery(
    api.rota.today,
    todayKey === null ? "skip" : { date: todayKey },
  );
  // The page's clock, rounded to 5 minutes, so finished long days appear when a shift turns
  // into a forgotten one or the 31-day window moves at midnight (a query doesn't re-run by itself).
  const longDays = useQuery(
    api.shifts.longDays,
    now === null ? {} : { now: Math.floor(now / 300_000) * 300_000 },
  );
  const [checkDay, setCheckDay] = useState<LongDay | null>(null);
  const [dialog, setDialog] = useState<ShiftDialogMode | null>(null);
  const [notComing, setNotComing] = useState<NotComingPlan | null>(null);
  const setAbsence = useMutation(api.rota.setAbsence);

  async function undoAbsence(id: Id<"plannedShifts">, message: string) {
    try {
      await setAbsence({ id });
      toast.success(message);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (
    open === undefined ||
    places === undefined ||
    now === null ||
    todayKey === null
  ) {
    return <LoadingBlocks />;
  }

  const needsAttention = (s: OpenShift) =>
    !s.active || now - s.clockIn > STALE_OPEN_MS;
  const attention = open.filter(needsAttention);
  const inNow = open
    .filter((s) => !needsAttention(s))
    .sort((a, b) => a.name.localeCompare(b.name));
  // 10-hour limit (ArbZG §3), live: today's total = their other shifts today + this one so far.
  // Shown as a heads-up, not counted as urgent: there's nothing to fix yet, only someone to
  // talk to. Once the day is over it comes back as "needs check" (longDays), which counts.
  // Working time: breaks (tapped, declared, the legal minimum) are not working time (rule 11).
  const dayTotal = (s: OpenShift) => dayBreakdown(s.day, now).netMs;
  // This shift so far, its tapped breaks taken off (what "Time in" shows).
  const shiftWorked = (s: OpenShift) =>
    dayBreakdown(s.day, now).shifts.find((p) => p.shift._id === s.shiftId)?.netMs ??
    now - s.clockIn;
  const nearLimit = inNow
    .filter((s) => dayTotal(s) >= DAILY_WARN_MS)
    .sort((a, b) => dayTotal(b) - dayTotal(a));
  // Planned today, start more than 15 min ago, and no tap for that plan (Nilesh: catch it
  // the same day). Plans marked "Not coming" are left out (deactivated people's plans
  // never come back from the server). Someone
  // whose status isn't Working (e.g. Sick) still shows, but as a heads-up, not urgent.
  type Planned = NonNullable<typeof planned>[number];
  const isLate = (r: Planned) =>
    !r.tappedIn && !r.absence && now - r.start > LATE_MS;
  // Plans at places that are still active (the lists below are per active place). Rows also
  // hold yesterday's night shifts that run past midnight (r.date = yesterday).
  const plannedHere = (planned ?? []).filter((r) =>
    places.some((p) => p._id === r.locationId),
  );
  // Counts people, not shifts: a split day is one person (same as the Schedule).
  const plannedPeople = new Set(
    plannedHere.filter((r) => r.date === todayKey).map((r) => r.employeeId),
  ).size;
  const late = plannedHere.filter(isLate);
  const notIn = late.filter((r) => r.status === "working");
  const notInInfo = late.filter((r) => r.status !== "working");
  const attentionCount =
    attention.length + notIn.length + (longDays?.length ?? 0);
  const infoCount = nearLimit.length + notInInfo.length;

  const placeList = places.map((p) => ({ _id: p._id, name: p.name }));
  const addShiftFor = (r: Planned) =>
    setDialog({
      kind: "add",
      employees: [{ _id: r.employeeId, name: r.name }],
      places: placeList,
      defaultPlace: r.locationId,
      defaultEmployee: r.employeeId,
      planned: { start: r.start, end: r.end, now },
      today: berlinDateKey(now),
    });
  const clockOutFor = (s: OpenShift) =>
    setDialog({
      kind: "edit",
      shift: { _id: s.shiftId, name: s.name, clockIn: s.clockIn },
    });

  // "Not clocked in" (urgent, or a heads-up when their status says Sick etc.).
  const notInItem = (r: Planned, urgent: boolean) => (
    <AttentionItem
      key={`notin-${r._id}`}
      urgent={urgent}
      state="Not clocked in"
      place={r.locationName}
      extra={
        r.status !== "working" ? `Marked ${STATUS_LABELS[r.status]}` : undefined
      }
      name={r.name}
      detail={
        <>
          Planned{r.date !== todayKey && " yesterday"}{" "}
          <span className="font-bold whitespace-nowrap tabular-nums">
            {planRange(r)}
          </span>
          {r.jobName && ` · ${r.jobName}`} ·{" "}
          {now > r.end
            ? "no tap during the whole shift"
            : `started ${sinceText(now - r.start)} ago`}
        </>
      }
      todo={
        urgent
          ? undefined
          : `Marked ${STATUS_LABELS[r.status]}, so probably not coming. Mark it, or add the worked shift if they came.`
      }
      actions={
        <>
          <Button
            variant={urgent ? "brand" : "outline"}
            className={ROW_BUTTON}
            aria-label={`Add a worked shift for ${r.name}`}
            onClick={() => addShiftFor(r)}
          >
            Add worked shift
          </Button>
          <Button
            variant="outline"
            className={ROW_BUTTON}
            aria-label={`Mark ${r.name} as not coming today`}
            onClick={() => setNotComing(r)}
          >
            Not coming today
          </Button>
        </>
      }
    />
  );

  // "In now" per place (where they tapped in). Shifts with no place (old manual entries) go in
  // a last "Place not set" group, shown only if there are any.
  const groups = [
    ...places.map((p) => ({
      key: p._id as string,
      title: p.name as string | null,
      people: inNow.filter((s) => s.locationId === p._id),
    })),
    {
      key: "none",
      title: null,
      people: inNow.filter(
        (s) =>
          s.locationId === undefined ||
          !places.some((p) => p._id === s.locationId),
      ),
    },
  ].filter((g) => g.key !== "none" || g.people.length > 0);

  const inNowBlock = (
    <section aria-labelledby="in-now-heading" className="scroll-mt-4">
      <SectionHead id="in-now-heading" title="In now" count={inNow.length} />
      {inNow.length === 0 ? (
        <p className="py-4 text-base text-muted-foreground">
          Nobody is clocked in right now.
        </p>
      ) : (
        // One table with a header band; each place is a group row with its colour tag
        // (like the Schedule's job groups), so the columns line up across places.
        <Table className="sm:table-fixed">
          <colgroup>
            <col />
            {/* Phones: Since and Time in move under the name (no truncated names). */}
            <col className="sm:w-24" />
            <col className="sm:w-28" />
            <col className="sm:w-36" />
          </colgroup>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden sm:table-cell">Since</TableHead>
              <TableHead className="hidden sm:table-cell">Time in</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((g) => (
              <Fragment key={g.key}>
                <GroupRow
                  cols={4}
                  place={g.title}
                  count={`${g.people.length} in`}
                />
                {g.people.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={4}
                      className="text-sm text-muted-foreground"
                    >
                      Nobody here right now.
                    </TableCell>
                  </TableRow>
                ) : (
                  g.people.map((s) => (
                    <TableRow key={s.shiftId}>
                      <TableCell className="whitespace-normal">
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-base font-medium">
                            {s.name}
                          </span>
                          {/* Helping out at another place than usual. */}
                          {s.homeLocationName && !s.worksHere && (
                            <span className="label-mono truncate text-xs text-muted-foreground">
                              Usually {s.homeLocationName}
                            </span>
                          )}
                          {/* Tapped "Start break": the word, and since when. */}
                          {s.onBreakSince !== undefined && (
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              <StateTag tone="info">On break</StateTag>
                              <span className="label-mono text-xs text-muted-foreground tabular-nums">
                                since {formatTime(s.onBreakSince)} ·{" "}
                                {formatDuration(now - s.onBreakSince)}
                              </span>
                            </span>
                          )}
                          <span className="label-mono text-xs text-muted-foreground tabular-nums sm:hidden">
                            Since {formatTime(s.clockIn)} ·{" "}
                            <span className="font-bold text-foreground">
                              {formatDuration(shiftWorked(s))}
                            </span>
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-sm tabular-nums sm:table-cell">
                        {formatTime(s.clockIn)}
                      </TableCell>
                      <TableCell className="hidden text-sm font-bold tabular-nums sm:table-cell">
                        {/* Breaks taken off: it stands still while they're on a break. */}
                        {formatDuration(shiftWorked(s))}
                      </TableCell>
                      <TableCell className="text-right">
                        {/* Left without tapping out? Fix it here instead of on the Timesheet. */}
                        <Button
                          variant="ghost"
                          className="h-11 px-2 text-sm text-foreground underline underline-offset-4"
                          aria-label={`${s.name} left without clocking out? Add the clock-out time`}
                          onClick={() => clockOutFor(s)}
                        >
                          Clocked out?
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );

  const openAdd = () =>
    employees &&
    setDialog({
      kind: "add",
      today: todayKey,
      employees: employees.filter((e) => e.active),
      places: placeList,
    });
  const urgentLabel = `${attentionCount} need${attentionCount === 1 ? "s" : ""} attention`;

  return (
    <AdminPage>
      <PageHeader
        title="Dashboard"
        // Like Schedule / Timesheet: where you are, in mono, no explanation. The word LIVE
        // sits next to the light, so it never relies on colour or blinking.
        description={
          <span className="label-mono inline-flex flex-wrap items-center gap-x-2 text-sm">
            <span>Today</span>
            <span aria-hidden>·</span>
            <span className="font-sans text-sm font-medium normal-case tracking-normal text-foreground">
              {formatWeekday(now)} {formatDateRange(todayKey, todayKey)}
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <span aria-hidden className="live-blink size-2.5 bg-brand" />
              Live
            </span>
          </span>
        }
        actions={
          // Main action (maroon, same exception as "Plan schedule" / "Add worked shift" on the
          // Timesheet): the dashboard is where missed taps show up.
          <Button
            variant="brand"
            className="h-11 w-full px-5 text-base sm:w-auto"
            disabled={employees === undefined}
            onClick={openAdd}
          >
            <Plus aria-hidden className="size-4" /> Add worked shift
          </Button>
        }
      />

      <dl className="grid grid-cols-3 border-b border-foreground">
        <Stat label="In now" value={inNow.length} href="#in-now-heading" />
        <Stat
          label="Needs attention"
          value={attentionCount}
          urgent={attentionCount > 0}
          href="#attention-heading"
        />
        <Stat
          label="Planned today"
          value={planned === undefined ? "–" : plannedPeople}
          href="#rota-heading"
        />
      </dl>

      {/* Desktop: the work (attention + who's in) on the left, today's plan on the right. */}
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,2fr)_minmax(22rem,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          {/* Always shown, so "nothing to do" is a clear answer too. */}
          <section aria-labelledby="attention-heading" className="scroll-mt-4">
            <SectionHead
              id="attention-heading"
              title="Needs attention"
              count={attentionCount}
              right={
                attentionCount > 0 ? (
                  <span title={urgentLabel}>
                    <StateTag tone="action">Urgent</StateTag>
                  </span>
                ) : undefined
              }
            />
            {attentionCount + infoCount === 0 ? (
              <p className="py-4 text-base text-muted-foreground">
                Nothing needs attention right now.
              </p>
            ) : (
              <ul className="flex flex-col">
                {notIn.map((r) => notInItem(r, true))}
                {attention.map((s) => {
                  const forgot = now - s.clockIn > STALE_OPEN_MS;
                  return (
                    <AttentionItem
                      key={s.shiftId}
                      urgent
                      state={
                        forgot
                          ? "Forgot to clock out"
                          : "Still clocked in after being deactivated"
                      }
                      place={s.locationName}
                      name={s.name}
                      detail={
                        <>
                          Clocked in {formatWeekday(s.clockIn)}{" "}
                          {formatDate(s.clockIn)} at{" "}
                          <span className="font-bold tabular-nums">
                            {formatTime(s.clockIn)}
                          </span>
                          {forgot
                            ? ", never clocked out"
                            : `, ${formatDuration(now - s.clockIn)} ago`}
                        </>
                      }
                      actions={
                        <Button
                          variant="brand"
                          className={ROW_BUTTON}
                          aria-label={`Add ${s.name}'s clock-out time`}
                          onClick={() => clockOutFor(s)}
                        >
                          Add clock-out time
                        </Button>
                      }
                    />
                  );
                })}
                {(longDays ?? []).map((d) => (
                  <AttentionItem
                    key={`day-${d.employeeId}-${d.date}`}
                    urgent
                    state="Over 10 hours"
                    extra="Needs check"
                    name={d.name}
                    detail={
                      <>
                        <span className="font-bold whitespace-nowrap tabular-nums">
                          {formatDuration(d.totalMs)}
                        </span>{" "}
                        on {formatDateKey(d.date)}
                        {d.shifts.length > 1 &&
                          ` (${d.shifts.length} shifts)`}{" "}
                        · check the times and write why
                      </>
                    }
                    actions={
                      <Button
                        variant="brand"
                        className={ROW_BUTTON}
                        aria-label={`Review ${d.name}'s long day on ${formatDateKey(d.date)}`}
                        onClick={() => setCheckDay(d)}
                      >
                        Review day
                      </Button>
                    }
                  />
                ))}
                {notInInfo.map((r) => notInItem(r, false))}
                {nearLimit.map((s) => {
                  const total = dayTotal(s);
                  const over = total > DAILY_LIMIT_MS;
                  // Steps over the legal-minimum break, so "reaches 10h at" is the real moment.
                  const at = over
                    ? now - (total - DAILY_LIMIT_MS) // working time grows 1:1 past 9h45
                    : (reachesAt(s.day, now, DAILY_LIMIT_MS) ?? now);
                  return (
                    <AttentionItem
                      key={`limit-${s.shiftId}`}
                      urgent={false}
                      state={over ? "Over 10 hours" : "Almost 10 hours"}
                      place={s.locationName}
                      name={s.name}
                      detail={
                        <>
                          <span className="font-bold whitespace-nowrap tabular-nums">
                            {formatDuration(total)}
                          </span>{" "}
                          {/* Rule 3: a night shift's day is the day it started, not "today". */}
                          {dayWords(s.clockIn, now)} ·{" "}
                          {over
                            ? `over the limit since ${timeWords(at, now)}`
                            : `reaches 10h at ${timeWords(at, now)}`}
                        </>
                      }
                      todo={
                        over
                          ? `Ask ${s.name} to finish now. After they clock out, the day comes back here to review.`
                          : `Ask ${s.name} to finish by ${timeWords(at, now)}.`
                      }
                    />
                  );
                })}
              </ul>
            )}
          </section>
          {inNowBlock}
        </div>

        <aside className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="rota-heading" className="scroll-mt-4">
            <SectionHead
              id="rota-heading"
              title="Today's schedule"
              count={planned === undefined ? undefined : plannedPeople}
              right={
                <Link
                  href="/schedule"
                  className="label-mono inline-flex h-11 items-center text-xs underline underline-offset-4 hover:text-brand"
                >
                  Open schedule
                </Link>
              }
            />
            {planned === undefined ? null : plannedHere.length === 0 ? (
              <p className="py-4 text-base text-muted-foreground">
                Nothing planned for today.
              </p>
            ) : (
              <Table className="sm:table-fixed">
                <colgroup>
                  <col />
                  <col className="sm:w-28" />
                  {/* Phones: the state tags sit under the name instead. */}
                  <col className="sm:w-40" />
                </colgroup>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      State
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {places.map((p) => {
                    const rows = plannedHere.filter(
                      (r) => r.locationId === p._id,
                    );
                    const people = new Set(rows.map((r) => r.employeeId)).size;
                    return (
                      <Fragment key={p._id}>
                        <GroupRow
                          cols={3}
                          place={p.name}
                          count={`${people} planned`}
                        />
                        {rows.length === 0 && (
                          <TableRow className="hover:bg-transparent">
                            <TableCell
                              colSpan={3}
                              className="text-sm text-muted-foreground"
                            >
                              Nothing planned here.
                            </TableCell>
                          </TableRow>
                        )}
                        {rows.map((r) => {
                          // In now for this shift: tapped in for it and in at this place
                          // (not on every row of someone with a split day).
                          const isIn =
                            r.tappedIn &&
                            inNow.some(
                              (s) =>
                                s.employeeId === r.employeeId &&
                                s.locationId === r.locationId,
                            );
                          const notOut =
                            !isIn &&
                            attention.some(
                              (s) =>
                                s.employeeId === r.employeeId &&
                                now - s.clockIn > STALE_OPEN_MS,
                            );
                          const tags = (
                            <>
                              {isIn && <StateTag tone="live">In now</StateTag>}
                              {notOut && (
                                <StateTag tone="action">
                                  Not clocked out
                                </StateTag>
                              )}
                              {isLate(r) && (
                                <StateTag tone="action">Not in</StateTag>
                              )}
                              {/* Marked Not coming but tapped in anyway: they came, so
                                  don't say both; Clear below takes it away. */}
                              {r.absence && !r.tappedIn && (
                                <StateTag tone="info">Not coming</StateTag>
                              )}
                            </>
                          );
                          return (
                            <TableRow key={r._id}>
                              <TableCell className="align-top whitespace-normal">
                                <span className="flex min-w-0 flex-col">
                                  <span className="text-base font-medium">
                                    {r.name}
                                  </span>
                                  {r.jobName && (
                                    <span className="label-mono text-xs text-muted-foreground">
                                      {r.jobName}
                                    </span>
                                  )}
                                  {r.absence && (
                                    <span className="flex flex-wrap items-center gap-x-1">
                                      <span className="text-sm text-muted-foreground">
                                        {r.tappedIn
                                          ? `Came after all · was marked Not coming (${r.absence.reason})`
                                          : `Not coming · ${r.absence.reason} · ${r.absence.byName}`}
                                      </span>
                                      <Button
                                        variant="ghost"
                                        className="h-11 px-2 text-sm text-foreground underline underline-offset-4"
                                        aria-label={
                                          r.tappedIn
                                            ? `Clear "Not coming" for ${r.name}`
                                            : `Undo: ${r.name} is coming after all`
                                        }
                                        onClick={() =>
                                          void undoAbsence(
                                            r._id,
                                            r.tappedIn
                                              ? `"Not coming" cleared for ${r.name}`
                                              : `${r.name} is expected again`,
                                          )
                                        }
                                      >
                                        {r.tappedIn ? "Clear" : "Undo"}
                                      </Button>
                                    </span>
                                  )}
                                  <span className="mt-1 flex flex-wrap gap-1 empty:hidden sm:hidden">
                                    {tags}
                                  </span>
                                </span>
                              </TableCell>
                              <TableCell className="align-top text-sm tabular-nums">
                                {planRange(r)}
                                {r.date !== todayKey && (
                                  <span className="label-mono block text-xs text-muted-foreground">
                                    Yesterday
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="align-top whitespace-normal max-sm:hidden">
                                <span className="flex flex-col items-start gap-1">
                                  {tags}
                                </span>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </section>

          {/* A quiet ruled row: help is one tap away without taking up a block. */}
          <section
            aria-labelledby="sticker-heading"
            className="flex flex-wrap items-center justify-between gap-x-4 border-y border-border py-1"
          >
            <h2 id="sticker-heading" className="text-sm">
              <span className="font-bold">Sticker not working?</span>{" "}
              <span className="text-muted-foreground">
                Help and each place&apos;s link.
              </span>
            </h2>
            <Link
              href="/admin/sticker"
              className="label-mono inline-flex h-11 items-center text-xs underline underline-offset-4 hover:text-brand"
            >
              Places &amp; stickers
            </Link>
          </section>
        </aside>
      </div>
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
      <LongDayDialog day={checkDay} onClose={() => setCheckDay(null)} />
      <NotComingDialog plan={notComing} onClose={() => setNotComing(null)} />
    </AdminPage>
  );
}

/** Row buttons in Needs attention: one control tall, compact text. */
const ROW_BUTTON = "h-11 px-4 text-sm";

/**
 * Section heading like the Schedule job groups and Staff groups: mono caps bold · count on a
 * firm ink rule, optional extra on the right (Urgent tag, Open schedule link).
 */
function SectionHead({
  id,
  title,
  count,
  right,
}: {
  id: string;
  title: string;
  count?: number;
  right?: ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-end justify-between gap-3 border-b border-foreground pb-1">
      <h2 id={id}>
        <span className="label-mono text-sm font-bold">{title}</span>
        {count !== undefined && (
          <span className="label-mono text-xs text-muted-foreground">
            {" "}
            · {count}
          </span>
        )}
      </h2>
      {right}
    </div>
  );
}

/** A place's group row inside a dashboard table: colour tag + how many. */
function GroupRow({
  cols,
  place,
  count,
}: {
  cols: number;
  place: string | null;
  count: string;
}) {
  return (
    <TableRow className="border-b-border hover:bg-transparent">
      <TableCell colSpan={cols} className="pt-3 pb-1">
        <span className="flex items-center gap-2">
          <PlaceTags names={place === null ? [] : [place]} />
          <span className="label-mono text-xs text-muted-foreground">
            {count}
          </span>
        </span>
      </TableCell>
    </TableRow>
  );
}

// One number in the ruled strip at the top; the whole cell jumps to its section. "Urgent"
// makes it maroon; the word URGENT sits on the Needs attention heading below.
function Stat({
  label,
  value,
  urgent = false,
  href,
}: {
  label: string;
  value: number | string;
  urgent?: boolean;
  href: string;
}) {
  return (
    <div className="relative flex flex-col gap-0.5 border-foreground py-2 pr-3 not-first:border-l not-first:pl-4 hover:bg-muted">
      <dt className="label-mono text-xs text-muted-foreground">{label}</dt>
      <dd>
        <a
          href={href}
          className={`text-3xl font-bold tabular-nums after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:ring-4 after:focus-visible:ring-ring/50 ${urgent ? "text-brand" : ""}`}
        >
          {value}
          <span className="sr-only"> {label}: go to the list</span>
        </a>
      </dd>
    </div>
  );
}

// One row under Needs attention, tidy like a Timesheet row: state tag + name + place tag on
// the first line, one fact line, buttons on the right. Urgent rows are counted in the number
// and their main button is maroon; heads-ups say "Heads-up", use an outline tag and keep their
// one-line "what to do" (they have no button, or only quiet ones).
function AttentionItem({
  urgent,
  state,
  place,
  extra,
  name,
  detail,
  todo,
  actions,
}: {
  urgent: boolean;
  /** The state word, shown as a StateTag (maroon = needs action, outline = heads-up). */
  state: string;
  /** Place name, shown as its colour tag. */
  place?: string;
  /** Extra context after the place, in mono (e.g. "Marked Sick", "Needs check"). */
  extra?: string;
  name: string;
  detail: ReactNode;
  todo?: string;
  actions?: ReactNode;
}) {
  return (
    <li className="grid gap-x-4 gap-y-2 border-b border-border py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {!urgent && (
            <span className="label-mono text-xs text-muted-foreground">
              Heads-up
            </span>
          )}
          <StateTag tone={urgent ? "action" : "info"}>{state}</StateTag>
          <span className="text-base font-bold">{name}</span>
          {place && <PlaceTags names={[place]} />}
          {extra && (
            <span className="label-mono text-xs text-muted-foreground">
              {extra}
            </span>
          )}
        </div>
        <p className="text-sm">{detail}</p>
        {todo && <p className="text-sm text-muted-foreground">{todo}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap gap-2 sm:justify-end">{actions}</div>
      )}
    </li>
  );
}

type NotComingPlan = { _id: Id<"plannedShifts">; name: string };

const ABSENCE_REASONS = ["Sick", "Day off", "No-show", "Swapped shift"];

/**
 * "Not coming today": records why on the planned shift (never on worked hours), so the
 * "Not clocked in" alert goes away without adding a fake shift. Undo in Today's schedule.
 */
function NotComingDialog({
  plan,
  onClose,
}: {
  plan: NotComingPlan | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={plan !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {plan && <NotComingForm plan={plan} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function NotComingForm({
  plan,
  onDone,
}: {
  plan: NotComingPlan;
  onDone: () => void;
}) {
  const setAbsence = useMutation(api.rota.setAbsence);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await setAbsence({ id: plan._id, reason });
      toast.success(`${plan.name}: not coming today`, {
        action: {
          label: "Undo",
          onClick: () => void setAbsence({ id: plan._id }),
        },
      });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{plan.name} is not coming today?</DialogTitle>
        <DialogDescription>
          The alert goes away and today&apos;s schedule shows &ldquo;Not
          coming&rdquo; with your reason. No hours are added or removed. You can
          undo it in Today&apos;s schedule.
        </DialogDescription>
      </DialogHeader>
      <ReasonField
        value={reason}
        onChange={setReason}
        suggestions={ABSENCE_REASONS}
      />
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
          {saving ? "Saving…" : "Mark as not coming"}
        </Button>
      </DialogFooter>
    </form>
  );
}

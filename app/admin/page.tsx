"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useState, type FormEvent, type ReactNode } from "react";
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
import { STATUS_LABELS } from "@/components/admin/StaffStatus";
import {
  berlinDateKey,
  formatDate,
  formatDateKey,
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
export default function AdminDashboard() {
  const open = useQuery(api.shifts.openNow);
  const places = useQuery(api.locations.list);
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
  const dayTotal = (s: OpenShift) => s.dayDoneMs + (now - s.clockIn);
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
      where={`${r.locationName}${
        r.status !== "working" ? ` / Marked ${STATUS_LABELS[r.status]}` : ""
      }`}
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
          ? "Came in but didn't tap? Add the worked shift. Not coming today? Mark it."
          : `Marked ${STATUS_LABELS[r.status]}, so probably not coming. Mark it, or add the worked shift if they came.`
      }
      actions={
        <>
          <Button
            aria-label={`Add a worked shift for ${r.name}`}
            onClick={() => addShiftFor(r)}
          >
            Add worked shift
          </Button>
          <Button
            variant="outline"
            aria-label={`Mark ${r.name} as not coming today`}
            onClick={() => setNotComing(r)}
          >
            Not coming today
          </Button>
        </>
      }
    />
  );

  // "In now", one block per place (where they tapped in). Shifts with no place (old manual
  // entries) go in a last "Place not set" block, shown only if there are any.
  const groups = [
    ...places.map((p) => ({
      key: p._id as string,
      title: p.name,
      people: inNow.filter((s) => s.locationId === p._id),
    })),
    {
      key: "none",
      title: "Place not set",
      people: inNow.filter(
        (s) =>
          s.locationId === undefined ||
          !places.some((p) => p._id === s.locationId),
      ),
    },
  ].filter((g) => g.key !== "none" || g.people.length > 0);

  // Who's in now, one block per place.
  const inNowBlock = (
    <section aria-labelledby="in-now-heading">
      <h2
        id="in-now-heading"
        className="border-b border-foreground pb-2 text-xl font-bold"
      >
        In now
      </h2>
      {inNow.length === 0 ? (
        <p className="py-4 text-base text-muted-foreground">
          Nobody is clocked in right now.
        </p>
      ) : (
        <div className="grid gap-x-8 md:grid-cols-2">
          {groups.map((g) => (
            <section
              key={g.key}
              aria-label={`In now at ${g.title}`}
              className="pt-3"
            >
              <h3 className="flex items-baseline justify-between gap-3 border-b border-border pb-1">
                <span className="label-mono text-sm">{g.title}</span>
                <span className="label-mono text-sm">
                  <span className="text-lg font-bold tabular-nums">
                    {g.people.length}
                  </span>{" "}
                  in
                </span>
              </h3>
              {g.people.length === 0 ? (
                <p className="py-3 text-base text-muted-foreground">
                  Nobody here right now.
                </p>
              ) : (
                // One grid for the whole list (rows are subgrids), so the SINCE column
                // starts at the same x on every row and names stay on one line (audit #2).
                <ul className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 divide-y divide-border">
                  {g.people.map((s) => (
                    <li
                      key={s.shiftId}
                      className="col-span-3 grid grid-cols-subgrid items-center py-2"
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-lg font-medium">
                          {s.name}
                        </span>
                        {/* Helping out at another place than usual. */}
                        {s.homeLocationName && !s.worksHere && (
                          <span className="label-mono truncate text-xs text-muted-foreground">
                            Usually {s.homeLocationName}
                          </span>
                        )}
                      </span>
                      <span className="flex flex-col tabular-nums">
                        <span className="label-mono text-xs whitespace-nowrap text-muted-foreground">
                          Since {formatTime(s.clockIn)}
                        </span>
                        <span className="text-base font-bold whitespace-nowrap">
                          {formatDuration(now - s.clockIn)}
                        </span>
                      </span>
                      {/* Left without tapping out? Fix it here instead of on the Timesheet. */}
                      <Button
                        variant="ghost"
                        className="h-11 px-2 text-sm text-foreground underline underline-offset-4"
                        aria-label={`${s.name} left without clocking out? Add the clock-out time`}
                        onClick={() => clockOutFor(s)}
                      >
                        Clocked out?
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <AdminPage>
      <PageHeader
        title="Dashboard"
        // The word LIVE sits next to the light, so it never relies on colour or blinking.
        status={
          <span className="inline-flex items-center gap-2 label-mono text-sm">
            <span aria-hidden className="live-blink size-2.5 bg-brand" />
            Live
          </span>
        }
        description={`${formatWeekday(now)} ${formatDate(now)}. Updates by itself when someone taps in or out.`}
      />

      <dl className="grid grid-cols-3 border-y border-foreground">
        <Stat label="In now" value={inNow.length} />
        <Stat
          label="Needs attention"
          value={attentionCount}
          urgent={attentionCount > 0}
        />
        <Stat
          label="Planned today"
          value={planned === undefined ? "–" : plannedPeople}
        />
      </dl>

      {/* Desktop: the work (attention + who's in) on the left, today's plan on the right. */}
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          {/* Always shown, so "nothing to do" is a clear answer too. */}
          <section aria-labelledby="attention-heading">
            <h2
              id="attention-heading"
              className="flex items-center gap-3 border-b border-foreground pb-2 text-xl font-bold"
            >
              Needs attention
              {attentionCount > 0 && (
                <StateTag tone="action">Urgent</StateTag>
              )}
            </h2>
            {attentionCount + infoCount === 0 ? (
              <p className="py-4 text-base text-muted-foreground">
                Nothing needs attention right now.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-border">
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
                      where={s.locationName}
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
                      todo="Add the time they left. Their hours count once it's in."
                      actions={
                        <Button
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
                    where="needs check"
                    name={d.name}
                    detail={
                      <>
                        <span className="font-bold whitespace-nowrap tabular-nums">
                          {formatDuration(d.totalMs)}
                        </span>{" "}
                        on {formatDateKey(d.date)}
                        {d.shifts.length > 1 && ` (${d.shifts.length} shifts)`}
                      </>
                    }
                    todo="Check the times and write why it was a long day."
                    actions={
                      <Button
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
                  const at = s.clockIn + (DAILY_LIMIT_MS - s.dayDoneMs);
                  return (
                    <AttentionItem
                      key={`limit-${s.shiftId}`}
                      urgent={false}
                      state={over ? "Over 10 hours" : "Almost 10 hours"}
                      where={s.locationName}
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
          <section aria-labelledby="rota-heading">
            <h2
              id="rota-heading"
              className="flex items-baseline justify-between gap-3 border-b border-foreground pb-2 text-xl font-bold"
            >
              Today&apos;s schedule
              <Link
                href="/schedule"
                className="label-mono inline-flex h-11 items-center text-sm font-normal underline underline-offset-4 hover:text-brand"
              >
                Open schedule
              </Link>
            </h2>
            {planned === undefined ? null : plannedHere.length === 0 ? (
              <p className="py-4 text-base text-muted-foreground">
                Nothing planned for today.
              </p>
            ) : (
              <div className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-1">
                {places.map((p) => {
                  const rows = plannedHere.filter(
                    (r) => r.locationId === p._id,
                  );
                  const people = new Set(rows.map((r) => r.employeeId)).size;
                  return (
                    <section
                      key={p._id}
                      aria-label={`Planned today at ${p.name}`}
                      className="pt-3"
                    >
                      <h3 className="flex items-baseline justify-between gap-3 border-b border-border pb-1">
                        <span className="label-mono text-sm">{p.name}</span>
                        <span className="label-mono text-sm">
                          <span className="text-lg font-bold tabular-nums">
                            {people}
                          </span>{" "}
                          planned
                        </span>
                      </h3>
                      {rows.length === 0 ? (
                        <p className="py-3 text-base text-muted-foreground">
                          Nothing planned here.
                        </p>
                      ) : (
                        // Rows share one grid: name | state tag | time, so the tags form a
                        // straight column instead of starting where each name ends (audit #3).
                        <ul className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 divide-y divide-border">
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
                            return (
                              <li
                                key={r._id}
                                className="col-span-3 grid grid-cols-subgrid items-baseline py-2"
                              >
                                <span className="flex min-w-0 flex-col">
                                  <span className="text-base font-medium">
                                    {r.name}
                                  </span>
                                  {r.jobName && (
                                    <span className="label-mono text-xs text-muted-foreground">
                                      {r.jobName}
                                    </span>
                                  )}
                                </span>
                                <span className="flex flex-col items-start gap-1">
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
                                      don't say both; the line below offers to clear it. */}
                                  {r.absence && !r.tappedIn && (
                                    <StateTag tone="info">Not coming</StateTag>
                                  )}
                                </span>
                                <span className="flex flex-col items-end text-base whitespace-nowrap tabular-nums">
                                  {planRange(r)}
                                  {r.date !== todayKey && (
                                    <span className="label-mono text-xs text-muted-foreground">
                                      Yesterday
                                    </span>
                                  )}
                                </span>
                                {r.absence && (
                                  <span className="col-span-3 flex items-center justify-between gap-3">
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
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </section>

          <section
            aria-labelledby="sticker-heading"
            className="flex flex-col items-start gap-3 border-y border-foreground py-4"
          >
            <div>
              <h2 id="sticker-heading" className="text-lg font-bold">
                Sticker not working?
              </h2>
              <p className="text-sm text-muted-foreground">
                Step-by-step help, and the link for each place&apos;s sticker.
              </p>
            </div>
            <div className="flex flex-wrap">
              <Link
                href="/admin/sticker"
                className="inline-flex h-11 items-center border border-foreground px-4 text-base font-medium hover:bg-muted"
              >
                Places &amp; stickers
              </Link>
            </div>
          </section>
        </aside>
      </div>
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
      <LongDayDialog day={checkDay} onClose={() => setCheckDay(null)} />
      <NotComingDialog plan={notComing} onClose={() => setNotComing(null)} />
    </AdminPage>
  );
}

// One number in the ruled strip at the top. "Urgent" makes it maroon; the word URGENT sits on
// the Needs attention heading below, so it isn't shown twice.
function Stat({
  label,
  value,
  urgent = false,
}: {
  label: string;
  value: number | string;
  urgent?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 border-foreground py-3 pr-3 not-first:border-l not-first:pl-4">
      <dt className="label-mono text-xs text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-2">
        <span
          className={`text-4xl font-bold tabular-nums ${urgent ? "text-brand" : ""}`}
        >
          {value}
        </span>
      </dd>
    </div>
  );
}

// One row under Needs attention: what it is, who, the facts, what to do, and the buttons.
// Urgent rows have a maroon edge (counted in the number); heads-ups a grey one + "Heads-up".
function AttentionItem({
  urgent,
  state,
  where,
  name,
  detail,
  todo,
  actions,
}: {
  urgent: boolean;
  /** The state word, shown as a StateTag (maroon = needs action, outline = heads-up). */
  state: string;
  /** Place or extra context after the tag, in mono. */
  where?: string;
  name: string;
  detail: ReactNode;
  todo: string;
  actions?: ReactNode;
}) {
  // The left rule wraps the text AND the buttons, so each item reads as one unit (audit #5).
  return (
    <li className="py-4">
      <div
        className={`flex flex-col gap-3 border-l-4 pl-3 sm:flex-row sm:items-center sm:justify-between ${urgent ? "border-brand" : "border-muted-foreground"}`}
      >
        <div className="flex flex-col gap-1">
          <span className="label-mono flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {!urgent && <span>Heads-up /</span>}
            <StateTag tone={urgent ? "action" : "info"}>{state}</StateTag>
            {where && <span>/ {where}</span>}
          </span>
          <span className="text-lg font-bold">{name}</span>
          <span className="text-base">{detail}</span>
          <span className="text-sm text-muted-foreground">{todo}</span>
        </div>
        {actions && (
          <div className="flex flex-wrap gap-2 sm:shrink-0">{actions}</div>
        )}
      </div>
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

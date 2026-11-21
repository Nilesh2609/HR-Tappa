"use client";

import { useT } from "@/components/LanguageProvider";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { CalendarOff, Download, DoorClosed } from "lucide-react";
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
import { HeaderIconButton, PageHeader } from "@/components/admin/PageHeader";
import {
  ReasonField,
  ShiftDialog,
  type ShiftDialogMode,
} from "@/components/admin/ShiftDialog";
import { PlaceTags, statusLabel } from "@/components/admin/StaffStatus";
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
import { ReportDialog } from "@/components/admin/ReportDialog";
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
  const t = useT();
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
  // "Started earlier?" requests from the last 31 days (page clock, rounded like longDays).
  const startRequests = useQuery(
    api.shifts.startRequests,
    now === null ? "skip" : { from: Math.floor(now / 300_000) * 300_000 - 31 * 86_400_000 },
  );
  const decideStart = useMutation(api.shifts.decideStart);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [checkDay, setCheckDay] = useState<LongDay | null>(null);
  const [dialog, setDialog] = useState<ShiftDialogMode | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [notComing, setNotComing] = useState<NotComingPlan | null>(null);
  const setAbsence = useMutation(api.rota.setAbsence);

  async function decide(
    r: NonNullable<typeof startRequests>[number],
    approve: boolean,
  ) {
    setDeciding(r.shiftId);
    try {
      await decideStart({
        shiftId: r.shiftId,
        approve,
        seenClockIn: r.clockIn,
        reason: t("Forgot to tap in; start time asked by them, confirmed"),
      });
      toast.success(
        approve
          ? t("{name}'s start is now {time}.", { name: r.name, time: formatTime(r.at) })
          : t("Kept {name}'s tap-in time ({time}).", { name: r.name, time: formatTime(r.clockIn) }),
      );
    } catch (err) {
      toast.error(t.message(errorMessage(err)));
    } finally {
      setDeciding(null);
    }
  }

  async function undoAbsence(id: Id<"plannedShifts">, message: string) {
    try {
      await setAbsence({ id });
      toast.success(message);
    } catch (err) {
      toast.error(t.message(errorMessage(err)));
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
    attention.length + notIn.length + (longDays?.length ?? 0) + (startRequests?.length ?? 0);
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
      shift: {
        _id: s.shiftId,
        name: s.name,
        clockIn: s.clockIn,
        locationName: s.locationName,
      },
    });

  // "Not clocked in" (urgent, or a heads-up when their status says Sick etc.).
  const notInItem = (r: Planned, urgent: boolean) => (
    <AttentionItem
      key={`notin-${r._id}`}
      urgent={urgent}
      state={t("Not clocked in")}
      place={r.locationName}
      extra={
        r.status !== "working"
          ? t("Marked {status}", { status: statusLabel(r.status, t) })
          : undefined
      }
      name={r.name}
      detail={
        <>
          {r.date !== todayKey
            ? t.rich("Planned yesterday <b>{range}</b>", BOLD, {
                range: planRange(r, t),
              })
            : t.rich("Planned <b>{range}</b>", BOLD, { range: planRange(r, t) })}
          {r.jobName && ` · ${r.jobName}`} ·{" "}
          {now > r.end
            ? t("no tap during the whole shift")
            : t("started {since} ago", { since: sinceText(now - r.start) })}
        </>
      }
      todo={
        urgent
          ? undefined
          : t(
              "Marked {status}, so probably not coming. Mark it, or add the worked shift if they came.",
              { status: statusLabel(r.status, t) },
            )
      }
      actions={
        <>
          <Button
            variant={urgent ? "brand" : "outline"}
            className={ROW_BUTTON}
            aria-label={t("Add a worked shift for {name}", { name: r.name })}
            onClick={() => addShiftFor(r)}
          >
            {t("Add worked shift")}
          </Button>
          <Button
            variant="outline"
            className={ROW_BUTTON}
            aria-label={t("Mark {name} as not coming today", { name: r.name })}
            onClick={() => setNotComing(r)}
          >
            {t("Not coming today")}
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
      <SectionHead id="in-now-heading" title={t("In now")} count={inNow.length} />
      {inNow.length === 0 ? (
        <EmptyTable
          heads={[t("Name"), t("Since"), t("Time in")]}
          icon={<DoorClosed aria-hidden className="size-9" strokeWidth={1.5} />}
          line={t("Nobody is clocked in right now. They'll show up here when they tap the sticker.")}
        />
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
              <TableHead>{t("Name")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("Since")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("Time in")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("Actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((g) => (
              <Fragment key={g.key}>
                <GroupRow
                  cols={4}
                  place={g.title}
                  count={t("{n} in", { n: g.people.length })}
                />
                {g.people.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={4}
                      className="text-sm text-muted-foreground"
                    >
                      {t("Nobody here right now.")}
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
                              {t("Usually {place}", { place: s.homeLocationName })}
                            </span>
                          )}
                          {/* Tapped "Start break": the word, and since when. */}
                          {s.onBreakSince !== undefined && (
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              <StateTag tone="info">{t("On break")}</StateTag>
                              <span className="label-mono text-xs text-muted-foreground tabular-nums">
                                {t("from {time}", { time: formatTime(s.onBreakSince) })} ·{" "}
                                {formatDuration(now - s.onBreakSince)}
                              </span>
                            </span>
                          )}
                          <span className="label-mono text-xs text-muted-foreground tabular-nums sm:hidden">
                            {t("Since {time}", { time: formatTime(s.clockIn) })} ·{" "}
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
                          aria-label={t("{name} left without clocking out? Add the clock-out time", {
                            name: s.name,
                          })}
                          onClick={() => clockOutFor(s)}
                        >
                          {t("Clocked out?")}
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

  const urgentLabel = t.plural(attentionCount, "{n} needs attention", "{n} need attention");

  return (
    <AdminPage>
      <PageHeader
        title={t("Dashboard")}
        // Like Schedule / Timesheet: where you are, in mono, no explanation. The word LIVE
        // sits next to the light, so it never relies on colour or blinking.
        description={
          <span className="label-mono inline-flex flex-wrap items-center gap-x-2 text-sm">
            <span>{t("Today")}</span>
            <span aria-hidden>·</span>
            <span className="font-sans text-sm font-medium normal-case tracking-normal text-foreground">
              {formatWeekday(now, t.locale)} {formatDateRange(todayKey, todayKey, t.locale)}
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <span aria-hidden className="live-blink size-2.5 bg-brand" />
              {t("Live")}
            </span>
          </span>
        }
        // Phones: the report as a download icon on the title line (Nilesh 2026-11-21).
        phoneActions={
          <HeaderIconButton
            label={t("Download report")}
            tip={t("Download an Excel report for the days you pick")}
            onClick={() => setReportOpen(true)}
          >
            <Download aria-hidden className="size-5" />
          </HeaderIconButton>
        }
        actions={
          // Main action (maroon, same exception as "Plan schedule"): a report of everything
          // that happened between two days.
          <Button
            variant="brand"
            className="h-11 w-full px-5 text-base sm:w-auto"
            onClick={() => setReportOpen(true)}
          >
            <Download aria-hidden className="size-4" /> {t("Download report")}
          </Button>
        }
      />

      <dl className="grid grid-cols-3 border-b border-foreground">
        <Stat label={t("In now")} value={inNow.length} href="#in-now-heading" />
        <Stat
          label={t("Needs attention")}
          value={attentionCount}
          urgent={attentionCount > 0}
          href="#attention-heading"
        />
        <Stat
          label={t("Planned today")}
          value={planned === undefined ? "–" : plannedPeople}
          href="#rota-heading"
        />
      </dl>

      {/* Desktop: the work (attention + who's in) on the left, today's plan on the right. */}
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,2fr)_minmax(22rem,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          {/* Hidden when there is nothing to do (Nilesh 2026-11-21); the 0 in the numbers strip
              above already says so. */}
          {attentionCount + infoCount > 0 && (
          <section aria-labelledby="attention-heading" className="scroll-mt-4">
            <SectionHead
              id="attention-heading"
              title={t("Needs attention")}
              count={attentionCount}
              right={
                attentionCount > 0 ? (
                  <span title={urgentLabel}>
                    <StateTag tone="action">{t("Urgent")}</StateTag>
                  </span>
                ) : undefined
              }
            />
            {(
              <ul className="flex flex-col">
                {notIn.map((r) => notInItem(r, true))}
                {(startRequests ?? []).map((r) => (
                  // Forgot to tap in (Nilesh 2026-11-20): they say when they really started.
                  <AttentionItem
                    key={`start-${r.shiftId}`}
                    urgent
                    state={t("Started earlier?")}
                    place={r.locationName}
                    name={r.name}
                    detail={
                      r.planStart !== undefined
                        ? t.rich(
                            "Tapped in at <b>{tapped}</b>, says they started at <b>{asked}</b> (planned {planned})",
                            BOLD,
                            {
                              tapped: timeWords(r.clockIn, now, t),
                              asked: formatTime(r.at),
                              planned: formatTime(r.planStart),
                            },
                          )
                        : t.rich("Tapped in at <b>{tapped}</b>, says they started at <b>{asked}</b>", BOLD, {
                            tapped: timeWords(r.clockIn, now, t),
                            asked: formatTime(r.at),
                          })
                    }
                    actions={
                      <>
                        <Button
                          variant="outline"
                          className={ROW_BUTTON}
                          disabled={deciding === r.shiftId}
                          aria-label={t("Keep {name}'s tap-in time", { name: r.name })}
                          onClick={() => void decide(r, false)}
                        >
                          {t("Keep tap-in")}
                        </Button>
                        <Button
                          variant="brand"
                          className={ROW_BUTTON}
                          disabled={deciding === r.shiftId}
                          aria-label={t("Confirm {name} started at {time}", {
                            name: r.name,
                            time: formatTime(r.at),
                          })}
                          onClick={() => void decide(r, true)}
                        >
                          {t("Confirm {time}", { time: formatTime(r.at) })}
                        </Button>
                      </>
                    }
                  />
                ))}
                {attention.map((s) => {
                  const forgot = now - s.clockIn > STALE_OPEN_MS;
                  return (
                    <AttentionItem
                      key={s.shiftId}
                      urgent
                      state={
                        forgot
                          ? t("Forgot to clock out")
                          : t("Still clocked in after being deactivated")
                      }
                      place={s.locationName}
                      name={s.name}
                      detail={
                        forgot
                          ? t.rich(
                              "Clocked in {day} {date} at <b>{time}</b>, never clocked out",
                              BOLD,
                              {
                                day: formatWeekday(s.clockIn, t.locale),
                                date: formatDate(s.clockIn),
                                time: formatTime(s.clockIn),
                              },
                            )
                          : t.rich(
                              "Clocked in {day} {date} at <b>{time}</b>, {ago} ago",
                              BOLD,
                              {
                                day: formatWeekday(s.clockIn, t.locale),
                                date: formatDate(s.clockIn),
                                time: formatTime(s.clockIn),
                                ago: formatDuration(now - s.clockIn),
                              },
                            )
                      }
                      actions={
                        <Button
                          variant="brand"
                          className={ROW_BUTTON}
                          aria-label={t("Add {name}'s clock-out time", { name: s.name })}
                          onClick={() => clockOutFor(s)}
                        >
                          {t("Add clock-out time")}
                        </Button>
                      }
                    />
                  );
                })}
                {(longDays ?? []).map((d) => (
                  <AttentionItem
                    key={`day-${d.employeeId}-${d.date}`}
                    urgent
                    state={t("Over 10 hours")}
                    extra={t("Needs check")}
                    name={d.name}
                    detail={
                      d.shifts.length > 1
                        ? t.rich(
                            "<b>{duration}</b> on {date} ({n} shifts) · check the times and write why",
                            BOLD,
                            {
                              duration: formatDuration(d.totalMs),
                              date: formatDateKey(d.date),
                              n: d.shifts.length,
                            },
                          )
                        : t.rich(
                            "<b>{duration}</b> on {date} · check the times and write why",
                            BOLD,
                            {
                              duration: formatDuration(d.totalMs),
                              date: formatDateKey(d.date),
                            },
                          )
                    }
                    actions={
                      <Button
                        variant="brand"
                        className={ROW_BUTTON}
                        aria-label={t("Review {name}'s long day on {date}", {
                          name: d.name,
                          date: formatDateKey(d.date),
                        })}
                        onClick={() => setCheckDay(d)}
                      >
                        {t("Review day")}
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
                      state={over ? t("Over 10 hours") : t("Almost 10 hours")}
                      place={s.locationName}
                      name={s.name}
                      detail={(() => {
                        const values = {
                          total: formatDuration(total),
                          // Rule 3: a night shift's day is the day it started, not "today".
                          day: dayWords(s.clockIn, now, t),
                          time: timeWords(at, now, t),
                        };
                        return over
                          ? t.rich(
                              "<b>{total}</b> {day} · over the limit since {time}",
                              BOLD,
                              values,
                            )
                          : t.rich(
                              "<b>{total}</b> {day} · reaches 10h at {time}",
                              BOLD,
                              values,
                            );
                      })()}
                      todo={
                        over
                          ? t(
                              "Ask {name} to finish now. After they clock out, the day comes back here to review.",
                              { name: s.name },
                            )
                          : t("Ask {name} to finish by {time}.", {
                              name: s.name,
                              time: timeWords(at, now, t),
                            })
                      }
                    />
                  );
                })}
              </ul>
            )}
          </section>
          )}
          {inNowBlock}
        </div>

        <aside className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="rota-heading" className="scroll-mt-4">
            <SectionHead
              id="rota-heading"
              title={t("Today's schedule")}
              count={planned === undefined ? undefined : plannedPeople}
            />
            {planned === undefined ? null : plannedHere.length === 0 ? (
              <EmptyTable
                heads={[t("Name"), t("Time"), t("State")]}
                icon={<CalendarOff aria-hidden className="size-9" strokeWidth={1.5} />}
                line={t("Nothing planned for today. Shifts planned on the Schedule show up here.")}
              />
            ) : (
              // Phones keep the State column and scroll sideways (Nilesh 2026-11-21).
              <Table className="min-w-[30rem] table-fixed sm:min-w-0">
                <colgroup>
                  <col />
                  <col className="w-28" />
                  {/* State: tags may wrap onto two lines, so "NICHT AUSGESTEMPELT" isn't cut at
                      1280px (Hallmark German audit 2026-11-21). */}
                  <col className="w-40" />
                </colgroup>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Name")}</TableHead>
                    <TableHead>{t("Time")}</TableHead>
                    <TableHead>{t("State")}</TableHead>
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
                          count={t("{n} planned", { n: people })}
                        />
                        {rows.length === 0 && (
                          <TableRow className="hover:bg-transparent">
                            <TableCell
                              colSpan={3}
                              className="text-sm text-muted-foreground"
                            >
                              {t("Nothing planned here.")}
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
                              {isIn && <StateTag tone="live" wrap>{t("In now")}</StateTag>}
                              {notOut && (
                                <StateTag tone="action" wrap>
                                  {t("Not clocked out")}
                                </StateTag>
                              )}
                              {isLate(r) && (
                                <StateTag tone="action" wrap>{t("Not in")}</StateTag>
                              )}
                              {/* Marked Not coming but tapped in anyway: they came, so
                                  don't say both; Clear below takes it away. */}
                              {r.absence && !r.tappedIn && (
                                <StateTag tone="info" wrap>{t("Not coming")}</StateTag>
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
                                          ? t(
                                              "Came after all · was marked Not coming ({reason})",
                                              { reason: r.absence.reason },
                                            )
                                          : t("Not coming · {reason} · {name}", {
                                              reason: r.absence.reason,
                                              name: r.absence.byName,
                                            })}
                                      </span>
                                      <Button
                                        variant="ghost"
                                        className="h-11 px-2 text-sm text-foreground underline underline-offset-4"
                                        aria-label={
                                          r.tappedIn
                                            ? t("Clear “Not coming” for {name}", { name: r.name })
                                            : t("Undo: {name} is coming after all", { name: r.name })
                                        }
                                        onClick={() =>
                                          void undoAbsence(
                                            r._id,
                                            r.tappedIn
                                              ? t("“Not coming” cleared for {name}", { name: r.name })
                                              : t("{name} is expected again", { name: r.name }),
                                          )
                                        }
                                      >
                                        {r.tappedIn ? t("Clear") : t("Undo")}
                                      </Button>
                                    </span>
                                  )}
                                </span>
                              </TableCell>
                              <TableCell className="align-top text-sm tabular-nums">
                                {planRange(r, t)}
                                {r.date !== todayKey && (
                                  <span className="label-mono block text-xs text-muted-foreground">
                                    {t("Yesterday")}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="align-top whitespace-normal">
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

        </aside>
      </div>
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
      <ReportDialog open={reportOpen} today={todayKey} onClose={() => setReportOpen(false)} />
      <LongDayDialog day={checkDay} onClose={() => setCheckDay(null)} />
      <NotComingDialog plan={notComing} onClose={() => setNotComing(null)} />
    </AdminPage>
  );
}

/** Row buttons in Needs attention: one control tall, compact text. */
const ROW_BUTTON = "h-11 px-4 text-sm";
// <b>…</b> in a dashboard sentence.
const BOLD = {
  b: (c: ReactNode) => (
    <span className="font-bold whitespace-nowrap tabular-nums">{c}</span>
  ),
};

/**
 * Section heading like the Schedule job groups and Staff groups: mono caps bold · count on a
 * firm ink rule, optional extra on the right (Urgent tag).
 */
/**
 * Empty In now / Today's schedule (Nilesh 2026-11-21): the table keeps its header band, and
 * its one row shows a small line drawing and one line of help. The drawing is an open-source
 * Lucide icon (ISC licence, the icon set the app already uses) in an ink frame with a maroon
 * corner, in the hotel's print style; no extra image file or dependency.
 */
function EmptyTable({
  heads,
  icon,
  line,
}: {
  heads: string[];
  icon: ReactNode;
  line: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {heads.map((h) => (
            <TableHead key={h}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={heads.length} className="whitespace-normal">
            <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
              <span className="relative inline-flex size-20 items-center justify-center border border-foreground bg-card text-foreground">
                {icon}
                <span aria-hidden className="absolute -top-px -right-px size-3 bg-brand" />
              </span>
              <p className="max-w-xs text-sm text-muted-foreground">{line}</p>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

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
  const t = useT();
  return (
    <div className="relative flex min-w-0 flex-col justify-between gap-0.5 border-foreground py-2 pr-2 not-first:border-l not-first:pl-2 hover:bg-muted sm:pr-3 sm:not-first:pl-4">
      {/* Long German words ("Aufmerksamkeit") wrap with a hyphen on phones instead of running
          into the next cell. */}
      <dt className="label-mono text-xs text-muted-foreground hyphens-auto [overflow-wrap:anywhere]">
        {label}
      </dt>
      <dd>
        <a
          href={href}
          className={`text-3xl font-bold tabular-nums after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:ring-4 after:focus-visible:ring-ring/50 ${urgent ? "text-brand" : ""}`}
        >
          {value}
          <span className="sr-only"> {t("{label}: go to the list", { label })}</span>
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
  const t = useT();
  return (
    <li className="grid gap-x-4 gap-y-2 border-b border-border py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {!urgent && (
            <span className="label-mono text-xs text-muted-foreground">
              {t("Heads-up")}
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
  const t = useT();
  const ABSENCE_REASONS = [t("Sick"), t("Day off"), t("No-show"), t("Swapped shift")];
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
      toast.success(t("{name}: not coming today", { name: plan.name }), {
        action: {
          label: t("Undo"),
          onClick: () => void setAbsence({ id: plan._id }),
        },
      });
      onDone();
    } catch (err) {
      setError(t.message(errorMessage(err)));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t("{name} is not coming today?", { name: plan.name })}</DialogTitle>
        <DialogDescription>
          {t(
            "The alert goes away and today's schedule shows “Not coming” with your reason. No hours are added or removed. You can undo it in Today's schedule.",
          )}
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
          {t("Cancel")}
        </Button>
        <Button type="submit" variant="brand" className="h-11 px-5 text-base" disabled={saving}>
          {saving ? t("Saving…") : t("Mark as not coming")}
        </Button>
      </DialogFooter>
    </form>
  );
}

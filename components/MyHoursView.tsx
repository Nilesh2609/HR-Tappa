"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Check,
  ChevronDown,
  Clock,
  Coffee,
  LogOut,
  Settings,
} from "lucide-react";
import { useState } from "react";
import { rowToggleClick } from "@/components/admin/HoursCards";
import { PlaceTags } from "@/components/admin/StaffStatus";
import { api } from "@/convex/_generated/api";
import Link from "next/link";
import { BrandBar } from "@/components/BrandBar";
import { useInAdminShell } from "@/components/admin/AdminShell";
import { useT } from "@/components/LanguageProvider";
import {
  DayStatus,
  NextShift,
  WorkerCalendar,
  calendarRange,
} from "@/components/WorkerCalendar";
import { Segmented } from "@/components/Segmented";
import {
  DAILY_LIMIT_MS,
  DAILY_WARN_MS,
  dailyLimitNote,
  dayWords,
} from "@/lib/worktime";
import { SignOutButton } from "@clerk/nextjs";
import { dayBreakdown, minutes, type ShiftBreakdown } from "@/lib/breaks";
import { StateTag } from "@/components/StateTag";
import { Stamp } from "@/components/Stamp";
import {
  berlinDateKey,
  formatDate,
  formatDateKey,
  formatDateRange,
  formatDuration,
  formatMonth,
  formatTime,
  formatWeekday,
  monthKey,
  monthRange,
  weekDateKeys,
} from "@/lib/time";

export type Shift = FunctionReturnType<typeof api.shifts.mine>[number];

/** Same rule as the tap: an open shift older than this is a forgotten clock-out (rule 9). */
const STALE_OPEN_MS = 12 * 60 * 60 * 1000;

/**
 * The "My hours" screen (/me): your own status, totals, calendar and shifts. Everyone who
 * taps in uses it, admins and managers included.
 */
export function MyHoursView({
  name,
  shifts,
  now,
  back,
}: {
  name: string | undefined;
  shifts: Shift[];
  now: number;
  back?: { href: string; label: string }; // admins/managers: way back to their own pages
}) {
  const t = useT();
  const inShell = useInAdminShell(); // admins and managers: the sidebar replaces the top bar
  // Open shifts: the current one (≤ 12h) counts as "clocked in"; older ones are forgotten.
  const open = shifts.filter((s) => s.clockOut === undefined);
  const current = open.find((s) => now - s.clockIn <= STALE_OPEN_MS) ?? null;
  const forgotten = open.filter((s) => s !== current);
  const lastOut = shifts.find((s) => s.clockOut !== undefined)?.clockOut;

  // Paid (working) time of each shift: breaks taken off, with the legal minimum per day
  // (lib/breaks.ts). The current shift counts up to now, forgotten ones count 0.
  const byDay = new Map<string, Shift[]>();
  for (const s of shifts) {
    const key = berlinDateKey(s.clockIn);
    byDay.set(key, [...(byDay.get(key) ?? []), s]);
  }
  const pay = new Map<string, ShiftBreakdown>();
  for (const list of byDay.values())
    for (const p of dayBreakdown(list, now).shifts) pay.set(p.shift._id, p);
  const worked = (s: Shift) => pay.get(s._id)?.netMs ?? 0;
  const onBreakSince = current ? pay.get(current._id)?.openBreakSince : undefined;

  const todayKey = berlinDateKey(now);
  // The calendar's month and the chosen day (today to start with). The chosen day is shown in
  // words as the first row of the shifts table.
  const [monthStart, setMonthStart] = useState(monthRange(todayKey).from);
  const [selectedDay, setSelectedDay] = useState(todayKey);
  const [tab, setTab] = useState<"upcoming" | "worked">("upcoming");
  const calendar = useQuery(api.rota.myCalendar, calendarRange(monthStart));
  // Their next planned shifts (the page's own clock drops ones that have started).
  const upcoming = (calendar?.upcoming ?? []).filter((p) => p.start > now);
  // The 10-hour limit counts the whole day (split days together). The day is the date its
  // shifts started (rule 3): after midnight on a night shift that's still yesterday.
  const limitDayStart = current?.clockIn ?? now;
  const limitDayKey = berlinDateKey(limitDayStart);
  const dayMs = shifts
    .filter((s) => berlinDateKey(s.clockIn) === limitDayKey)
    .reduce((sum, s) => sum + worked(s), 0);
  const week = weekDateKeys(todayKey);
  const thisMonth = monthKey(todayKey);
  const inWeek = shifts.filter((s) => week.includes(berlinDateKey(s.clockIn)));
  const inMonth = shifts.filter(
    (s) => monthKey(berlinDateKey(s.clockIn)) === thisMonth,
  );
  const sum = (list: Shift[]) =>
    list.reduce((total, s) => total + worked(s), 0);
  // Forgotten open shifts count 0h, so they don't count as a day worked either.
  const daysWorked = (list: Shift[]) =>
    new Set(
      list
        .filter((s) => !forgotten.includes(s))
        .map((s) => berlinDateKey(s.clockIn)),
    ).size;

  // Recent list, grouped by the Berlin date each shift started (rule 3). Newest first.
  const groups = new Map<string, Shift[]>();
  for (const s of shifts) {
    const key = berlinDateKey(s.clockIn);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  return (
    <>
      {/* Settings and Sign out sit in the top bar (where people look for them). */}
      {!inShell && (
      <BrandBar href="/me">
        {back && (
          <Link
            href={back.href}
            className="label-mono inline-flex h-11 items-center px-2 text-sm whitespace-nowrap underline underline-offset-4 hover:text-brand"
          >
            {back.label}
          </Link>
        )}
        <Link
          href="/settings"
          aria-label={t("Settings")}
          title={t("Settings")}
          className="inline-flex size-11 shrink-0 items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Settings aria-hidden className="size-5" />
        </Link>
        {/* With a back link there's no room for two words: same icon as the admin sidebar. */}
        {back && (
          <SignOutButton>
            <button
              type="button"
              aria-label={t("Sign out")}
              title={t("Sign out")}
              className="inline-flex size-11 shrink-0 items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <LogOut aria-hidden className="size-5" />
            </button>
          </SignOutButton>
        )}
        {!back && (
          <SignOutButton>
            <button
              type="button"
              className="label-mono inline-flex h-11 items-center px-2 text-sm underline underline-offset-4 hover:text-brand"
            >
              {t("Sign out")}
            </button>
          </SignOutButton>
        )}
      </BrandBar>
      )}
      {/* Page header band, as on the admin pages (2026-11-15): title + where "this week" is.
          No explanation sentence; the status band below says what to do. */}
      <header className="border-b border-foreground bg-page-head">
        <div className="mx-auto flex w-full max-w-md items-end justify-between gap-3 px-4 pt-4 pb-3 md:max-w-5xl md:px-6 md:pt-6 md:pb-5">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-3xl font-bold tracking-tight">
              {t("My hours")}
            </h1>
            <p className="text-sm text-muted-foreground">
              <span className="label-mono">{t("This week")}</span> ·{" "}
              {formatDateRange(week[0], week[6], t.locale)}
            </p>
          </div>
          {name && (
            <p className="label-mono min-w-0 truncate pb-0.5 text-sm text-muted-foreground">
              {name.split(" ")[0]}
            </p>
          )}
        </div>
      </header>
      {/* Phone first: one column (status → next shift → totals → calendar → shifts). From
          tablet width two columns: now on the left, calendar and history on the right. */}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col p-4 md:max-w-5xl md:p-6">
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
          {/* From 768px the left column (status, next shift, totals) stays in view while the
              calendar and history scroll. */}
          <div className="flex min-w-0 flex-col gap-4 md:sticky md:top-6 md:self-start">
            {/* Status: stamp + words, not just colour. One ruled receipt like the tap screen
                (audit #10, #13): a maroon band when in, a paper band between ink rules when out. */}
            <section
              aria-live="polite"
              aria-label={t("Status")}
              className={
                onBreakSince !== undefined
                  ? "bg-foreground p-4 text-background" // on a break: the tap screen's ink band
                  : current
                    ? "bg-brand p-4 text-brand-foreground"
                    : "border-y border-foreground py-4"
              }
            >
              <div className="flex items-start gap-3">
                <Stamp>
                  {onBreakSince !== undefined ? (
                    <Coffee className="size-7" />
                  ) : current ? (
                    <Check className="size-7" strokeWidth={3} />
                  ) : (
                    <Clock className="size-7" />
                  )}
                </Stamp>
                <div className="min-w-0">
                  <p
                    className={`label-mono text-sm ${current ? "" : "text-muted-foreground"}`}
                  >
                    {current
                      ? `${onBreakSince !== undefined ? t("Status: On break") : t("Status: In")}${current.locationName ? ` · ${current.locationName}` : ""}`
                      : t("Status: Out")}
                  </p>
                  <p className="text-2xl leading-tight font-bold">
                    {onBreakSince !== undefined
                      ? t("On break since {time}", {
                          time: formatTime(onBreakSince),
                        })
                      : current
                        ? t("Clocked in since {time}", {
                            time: formatTime(current.clockIn),
                          })
                        : t("Not clocked in")}
                  </p>
                  <p
                    className={
                      current ? "text-lg" : "text-lg text-muted-foreground"
                    }
                  >
                    {onBreakSince !== undefined
                      ? t("Break {break} · worked {worked} so far", {
                          break: formatDuration(now - onBreakSince),
                          worked: formatDuration(worked(current!)),
                        })
                      : current
                        ? t("{worked} worked so far", {
                            worked: formatDuration(worked(current)),
                          })
                        : lastOut !== undefined
                          ? t("Last out {time} on {date}", {
                              time: formatTime(lastOut),
                              date: formatDate(lastOut),
                            })
                          : shifts.length === 0
                            ? t("No shifts yet")
                            : t("Tap the sticker to clock in")}
                  </p>
                  {/* How it works, in one quiet line (was a separate paragraph). */}
                  <p
                    className={`mt-1 text-sm ${current ? "opacity-90" : "text-muted-foreground"}`}
                  >
                    {onBreakSince !== undefined
                      ? t("Tap the sticker when your break is over.")
                      : current
                        ? t("Tap the sticker again for a break or to clock out.")
                        : t("Tap your phone on the sticker at the entrance.")}
                  </p>
                </div>
              </div>
            </section>

            {dayMs >= DAILY_WARN_MS && (
              <p
                role="note"
                className="flex flex-col gap-1 border-l-4 border-brand py-1 pl-4 text-base"
              >
                <span>
                  <StateTag tone="action">
                    {dayMs > DAILY_LIMIT_MS
                      ? t("Over 10 hours")
                      : t("Almost 10 hours")}
                  </StateTag>
                </span>
                {/* Same words as on the tap screen. */}
                <span>
                  {dailyLimitNote(dayMs, dayWords(limitDayStart, now, t), t)}
                </span>
              </p>
            )}

            {forgotten.map((s) => (
              <p
                key={s._id}
                role="note"
                className="flex flex-col gap-1 border-l-4 border-brand py-1 pl-4 text-base"
              >
                <span>
                  <StateTag tone="action">{t("Forgot to clock out")}</StateTag>
                </span>
                <span>
                  {t(
                    "You didn't clock out on {day} (in since {time}). Tell your manager what time you left.",
                    {
                      day: `${formatWeekday(s.clockIn, t.locale)} ${formatDate(s.clockIn)}`,
                      time: formatTime(s.clockIn),
                    },
                  )}
                </span>
              </p>
            ))}

            {/* What people open this screen for most: when do I work next? */}
            <NextShift upcoming={calendar?.upcoming} now={now} />

            {/* A ruled 2-up strip, like the dashboard numbers (no floating cards). */}
            <div>
              <dl className="grid grid-cols-2 border-y border-foreground">
                <TotalCard
                  title={t("This week")}
                  subtitle={formatDateRange(week[0], week[6], t.locale)}
                  total={sum(inWeek)}
                  days={daysWorked(inWeek)}
                />
                <TotalCard
                  title={t("This month")}
                  subtitle={formatMonth(todayKey, t.locale)}
                  total={sum(inMonth)}
                  days={daysWorked(inMonth)}
                />
              </dl>
              {current && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("Totals include your current shift so far.")}
                </p>
              )}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-8">
            {/* Calendar: planned (from the Schedule) and worked shifts, past and future. */}
            <WorkerCalendar
              now={now}
              monthStart={monthStart}
              onMonthChange={setMonthStart}
              selected={selectedDay}
              onSelect={setSelectedDay}
              data={calendar}
            />
            <section
              aria-labelledby="shifts-heading"
              className="flex min-w-0 flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Section heading like the Staff / Schedule groups: MONO CAPS · count. */}
                <h2
                  id="shifts-heading"
                  className="label-mono flex flex-wrap items-baseline gap-x-2 text-sm"
                >
                  <span className="font-bold">{t("Shifts")}</span>
                  <span className="text-muted-foreground">
                    ·{" "}
                    {tab === "upcoming"
                      ? upcoming.length
                      : t("Last 6 weeks") + " · " + shifts.length}
                  </span>
                </h2>
                <Segmented
                  label={t("Show")}
                  options={[
                    { value: "upcoming", label: t("Upcoming shifts") },
                    { value: "worked", label: t("Worked shifts") },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
              </div>
              {/* A table: header band, the chosen day first (today to start with), then the list. */}
              <div className="border-t border-foreground">
                <div
                  aria-hidden
                  className="thead-band grid grid-cols-[5.5rem_1fr_auto] gap-x-3 py-1 pl-2 pr-1 text-xs"
                >
                  <span>{t("Date")}</span>
                  <span>{t("Shift")}</span>
                  <span className="text-right">{t("Hours")}</span>
                </div>
                <DayStatus day={selectedDay} now={now} data={calendar} />
                {tab === "upcoming" ? (
                  <>
                    {upcoming.length === 0 && (
                      <p className="border-t border-border py-3 pl-2 text-base text-muted-foreground">
                        {t("No shifts planned yet. Your manager adds them on the schedule.")}
                      </p>
                    )}
                    <ul className="divide-y divide-border">
                      {upcoming.map((p, i) => {
                        const key = berlinDateKey(p.start);
                        const first = i === 0 || berlinDateKey(upcoming[i - 1].start) !== key;
                        return (
                          <li
                            key={`${p.start}-${i}`}
                            className="grid grid-cols-[5.5rem_1fr_auto] gap-x-3 py-2 pl-2"
                          >
                            <p className="label-mono text-xs">
                              {first && (
                                <>
                                  <span className="font-bold">
                                    {formatWeekday(p.start, t.locale)}
                                  </span>
                                  <span className="block text-muted-foreground">
                                    {formatDateKey(key).slice(0, 5)}
                                  </span>
                                </>
                              )}
                            </p>
                            <div className="flex min-w-0 flex-col gap-1">
                              <span className="text-lg tabular-nums">
                                {formatTime(p.start)}–
                                {p.openEnd ? t("open") : formatTime(p.end)}
                              </span>
                              {(p.locationName || p.jobName) && (
                                <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                                  {p.locationName && (
                                    <PlaceTags names={[p.locationName]} />
                                  )}
                                  {p.jobName}
                                </span>
                              )}
                              {!!p.breakMin && (
                                <span className="text-sm text-muted-foreground">
                                  {t("{min}m break", { min: p.breakMin })}
                                </span>
                              )}
                            </div>
                            <span className="text-lg font-semibold tabular-nums">
                              {p.openEnd
                                ? "~"
                                : formatDuration(
                                    p.end - p.start - (p.breakMin ?? 0) * 60_000,
                                  )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  <>
                    {groups.size === 0 && (
                      <p className="border-t border-border py-3 pl-2 text-base text-muted-foreground">
                        {t("No worked shifts in the last 6 weeks.")}
                      </p>
                    )}
                    {/* One ruled block per day: the date in the first column, the day's hours
                        under it for split days. */}
                    {[...groups.entries()].map(([key, dayShifts]) => {
                      const dayTotal = dayShifts.reduce((sum, s) => sum + worked(s), 0);
                      return (
                        <ul
                          key={key}
                          aria-label={`${formatWeekday(dayShifts[0].clockIn, t.locale)} ${formatDateKey(key)}`}
                          aria-current={key === todayKey ? "date" : undefined}
                          className="divide-y divide-border border-t border-border"
                        >
                          {dayShifts.map((s, i) => (
                            <li
                              key={s._id}
                              className="grid grid-cols-[5.5rem_1fr] gap-x-3 pl-2"
                            >
                              <p className="label-mono pt-3 text-xs">
                                {i === 0 && (
                                  <>
                                    <span className="font-bold">
                                      {formatWeekday(s.clockIn, t.locale)}
                                    </span>
                                    <span className="block text-muted-foreground">
                                      {formatDateKey(key).slice(0, 5)}
                                    </span>
                                    {dayShifts.length > 1 && dayTotal > 0 && (
                                      <span className="mt-1 block text-sm font-bold normal-case">
                                        {formatDuration(dayTotal)}
                                      </span>
                                    )}
                                  </>
                                )}
                              </p>
                              <ShiftRow
                                shift={s}
                                isCurrent={s === current}
                                isForgotten={forgotten.includes(s)}
                                workedMs={worked(s)}
                                pay={pay.get(s._id)}
                                overLimit={dayTotal > DAILY_LIMIT_MS}
                              />
                            </li>
                          ))}
                        </ul>
                      );
                    })}
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}

function TotalCard({
  title,
  subtitle,
  total,
  days,
}: {
  title: string;
  subtitle: string;
  total: number;
  days: number;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1 border-foreground py-3 pr-3 not-first:border-l not-first:pl-4">
      <dt className="flex flex-col">
        <span className="label-mono text-xs">{title}</span>
        <span className="label-mono text-xs text-muted-foreground">
          {subtitle}
        </span>
      </dt>
      <dd>
        <span className="block text-3xl font-bold tabular-nums">
          {formatDuration(total)}
        </span>
        <span className="text-sm text-muted-foreground">
          {t.plural(days, "{n} day", "{n} days")}
        </span>
      </dd>
    </div>
  );
}

/** Reasons longer than this fold behind the chevron, so the list stays one-handed and quick. */
const LONG_REASON = 48;

/**
 * One worked shift in the list (the day header gives the date): In–Out + duration, then the
 * place tag and state tags, then the manager's reason in quiet text (long ones behind a tap).
 */
function ShiftRow({
  shift,
  isCurrent,
  isForgotten,
  workedMs,
  pay,
  overLimit,
}: {
  shift: Shift;
  isCurrent: boolean;
  isForgotten: boolean;
  workedMs: number;
  pay?: ShiftBreakdown;
  overLimit: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const end =
    shift.clockOut !== undefined
      ? formatTime(shift.clockOut)
      : isCurrent
        ? t("now")
        : t("no clock-out");
  const reason = shift.changeReason;
  const long = reason !== undefined && reason.length > LONG_REASON;
  const detailsId = `my-shift-${shift._id}`;
  const toggle = () => setOpen((o) => !o);
  const onBreak = pay?.openBreakSince !== undefined;
  // "Breaks 12:30–12:45 · declared 30 min · +15 min by law" (only when something came off).
  const breakParts = [
    ...(shift.breaks ?? []).map(
      (b) =>
        `${formatTime(b.start)}–${b.end === undefined ? t("now") : formatTime(b.end)}`,
    ),
    ...(shift.declaredBreakMin
      ? [t("you said {min} min", { min: shift.declaredBreakMin })]
      : []),
    ...(pay && pay.legalMs > 0
      ? [t("+{min} min by law", { min: minutes(pay.legalMs) })]
      : []),
  ];
  const tags =
    onBreak ||
    (pay?.tappedMs ?? 0) + (pay?.declaredMs ?? 0) > 0 ||
    isCurrent ||
    isForgotten ||
    overLimit ||
    shift.source === "manual" ||
    shift.changedByManager;
  return (
    <div
      onClick={long ? rowToggleClick(toggle) : undefined}
      className={`flex flex-col gap-1.5 py-2 pl-1 ${long ? "cursor-pointer" : ""} ${open ? "bg-muted/50" : ""}`}
    >
      <div className="flex min-h-9 items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className="text-lg tabular-nums">
            {formatTime(shift.clockIn)} – {end}
            {shift.clockOut !== undefined &&
              berlinDateKey(shift.clockOut) !==
                berlinDateKey(shift.clockIn) && (
                <span className="label-mono text-xs text-muted-foreground">
                  {" "}
                  {t("+1 day")}
                </span>
              )}
          </span>
          {shift.locationName && <PlaceTags names={[shift.locationName]} />}
        </span>
        <span className="flex shrink-0 items-center">
          <span className="text-lg font-semibold tabular-nums">
            {shift.clockOut === undefined && !isCurrent
              ? "–"
              : formatDuration(workedMs)}
          </span>
          {long && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={detailsId}
              aria-label={
                open ? t("Hide the full reason") : t("Show the full reason")
              }
              title={open ? t("Hide") : t("Show all")}
              onClick={(e) => {
                e.stopPropagation(); // the row's own click would toggle it back
                toggle();
              }}
              className="inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            >
              <ChevronDown
                aria-hidden
                className={`size-5 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
              />
            </button>
          )}
        </span>
      </div>
      {tags && (
        <div className="flex flex-wrap items-center gap-1.5">
          {isCurrent && !onBreak && (
            <StateTag tone="live">{t("Clocked in")}</StateTag>
          )}
          {onBreak && <StateTag tone="live">{t("On break")}</StateTag>}
          {!onBreak && (pay?.tappedMs ?? 0) + (pay?.declaredMs ?? 0) > 0 && (
            <StateTag tone="info">{t("Break")}</StateTag>
          )}
          {isForgotten && (
            <StateTag tone="action">{t("Forgot to clock out")}</StateTag>
          )}
          {overLimit && <StateTag tone="info">{t("Over 10h")}</StateTag>}
          {shift.source === "manual" ? (
            <StateTag tone="info">{t("Added by hand")}</StateTag>
          ) : (
            shift.changedByManager && (
              <StateTag tone="info">{t("Edited")}</StateTag>
            )
          )}
        </div>
      )}
      {breakParts.length > 0 && (pay?.breakMs ?? 0) > 0 && (
        <p className="text-sm text-muted-foreground tabular-nums">
          {t("Breaks {parts} · {duration} not paid", {
            parts: breakParts.join(" · "),
            duration: formatDuration(pay!.breakMs),
          })}
        </p>
      )}
      {reason && (
        <p
          id={detailsId}
          className={`text-sm text-muted-foreground ${long && !open ? "truncate" : ""}`}
        >
          {shift.source === "manual"
            ? t("Added by your manager: “{reason}”", { reason })
            : t("Changed by your manager: “{reason}”", { reason })}
        </p>
      )}
    </div>
  );
}

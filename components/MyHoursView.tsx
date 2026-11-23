"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Check,
  ChevronRight,
  Clock,
  Coffee,
  LogOut,
  Settings,
} from "lucide-react";
import { useCallback, useState } from "react";
import { ShiftReceipt } from "@/components/TapScreen";
import { greeting, lastOutWords } from "@/lib/relative";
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
import {
  DAILY_LIMIT_MS,
  DAILY_WARN_MS,
  dailyLimitNote,
  dayWords,
} from "@/lib/worktime";
import { SignOutButton } from "@clerk/nextjs";
import { dayBreakdown, type ShiftBreakdown } from "@/lib/breaks";
import { StateTag } from "@/components/StateTag";
import { NotificationBell } from "@/components/NotificationBell";
import { Stamp } from "@/components/Stamp";
import {
  berlinDateKey,
  formatDate,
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
  const [receiptOpen, setReceiptOpen] = useState(false);
  const closeReceipt = useCallback(() => setReceiptOpen(false), []);

  const todayKey = berlinDateKey(now);
  // The calendar's month and the chosen day (today to start with). The chosen day is shown in
  // words as the first row of the shifts table.
  const [monthStart, setMonthStart] = useState(monthRange(todayKey).from);
  const [selectedDay, setSelectedDay] = useState(todayKey);
  const calendar = useQuery(api.rota.myCalendar, calendarRange(monthStart));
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
        {/* Workers reach their own Timesheet from here (admins and managers use the menu). */}
        {!back && (
          <Link
            href="/timesheet"
            title={t("Timesheet")}
            className="label-mono inline-flex h-11 min-w-11 items-center justify-center px-1 text-sm whitespace-nowrap underline underline-offset-4 hover:text-brand max-[399px]:px-0.5 max-[399px]:text-xs max-[399px]:tracking-normal min-[480px]:px-2"
          >
            {/* The word, not an icon (a clipboard wasn't recognised; Hallmark 2026-11-21). On
                small phones Sign out leaves the bar to make room; it's in Settings. */}
            {t("Timesheet")}
          </Link>
        )}
        <NotificationBell />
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
              className="inline-flex size-11 shrink-0 max-[479px]:hidden items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <LogOut aria-hidden className="size-5" />
            </button>
          </SignOutButton>
        )}
        {!back && (
          <SignOutButton>
            <button
              type="button"
              aria-label={t("Sign out")}
              title={t("Sign out")}
              className="inline-flex size-11 shrink-0 max-[479px]:hidden items-center justify-center hover:bg-muted hover:text-brand focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <LogOut aria-hidden className="size-5" />
            </button>
          </SignOutButton>
        )}
      </BrandBar>
      )}
      {/* Page header band, as on the admin pages (2026-11-15): title + where "this week" is.
          No explanation sentence; the status band below says what to do. */}
      <header className="border-b border-foreground bg-page-head">
        {/* Phones: greeting on its own line under the date, so neither is cut (2026-11-21). */}
        <div className="mx-auto flex w-full max-w-md flex-col gap-1 px-4 pt-4 pb-3 md:max-w-5xl md:flex-row md:items-end md:justify-between md:gap-3 md:px-6 md:pt-6 md:pb-5">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="page-title">
              {t("My shifts")}
            </h1>
            <p className="text-sm text-muted-foreground">
              <span className="label-mono">{t("This week")}</span> ·{" "}
              <span className="whitespace-nowrap">
                {formatDateRange(week[0], week[6], t.locale)}
              </span>
            </p>
          </div>
          {name && (
            <p className="label-mono min-w-0 pb-0.5 text-sm text-muted-foreground md:truncate">
              {greeting(now, name, t)}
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
              {(() => {
                const body = (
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
                            ? lastOutWords(lastOut, now, t)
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
                );
                // Clocked in or on a break: the whole band opens the tap receipt again
                // (Nilesh 2026-11-20), with a chevron as the only extra sign.
                return current ? (
                  <button
                    type="button"
                    onClick={() => setReceiptOpen(true)}
                    aria-haspopup="dialog"
                    title={t("Show my clock-in receipt")}
                    className="flex w-full items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current"
                  >
                    <span className="min-w-0 flex-1">{body}</span>
                    <ChevronRight aria-hidden className="size-6 shrink-0 opacity-80" />
                    <span className="sr-only">{t("Show my clock-in receipt")}</span>
                  </button>
                ) : (
                  body
                );
              })()}
            </section>
            {receiptOpen && current && (
              <ShiftReceipt
                clockIn={current.clockIn}
                placeName={current.locationName}
                person={name}
                onBreakSince={onBreakSince}
                onClose={closeReceipt}
                startedEarlier={(() => {
                  // Same rule as the tap: tapped in 15+ min after a plan here that hadn't ended.
                  const late = calendar?.planned.find(
                    (p) =>
                      p.locationName === current.locationName &&
                      p.start <= current.clockIn - 15 * 60_000 &&
                      p.end > current.clockIn &&
                      current.clockIn - p.start <= 16 * 3_600_000,
                  );
                  if (current.startClaim === undefined && (late === undefined || current.changedByManager))
                    return undefined;
                  return {
                    shiftId: current._id,
                    planStart: late?.start,
                    asked: current.startClaim,
                  };
                })()}
              />
            )}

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
                    "You clocked in on {day} at {time} and didn't clock out. Tell your manager what time you left.",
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
            {/* The day chosen in the calendar (today to start with), in words. */}
            <div className="-mt-6 border-t border-foreground">
              <DayStatus day={selectedDay} now={now} data={calendar} />
            </div>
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
        {/* Plain text, same style as the header's "16 – 22 Nov 2026" (not mono caps). */}
        <span className="text-xs text-muted-foreground">{subtitle}</span>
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

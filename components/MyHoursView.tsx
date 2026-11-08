"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, Clock, LogOut } from "lucide-react";
import { api } from "@/convex/_generated/api";
import Link from "next/link";
import { BrandBar } from "@/components/BrandBar";
import {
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
import { StateTag } from "@/components/StateTag";
import { Stamp } from "@/components/Stamp";
import {
  berlinDateKey,
  formatDate,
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
  // Open shifts: the current one (≤ 12h) counts as "clocked in"; older ones are forgotten.
  const open = shifts.filter((s) => s.clockOut === undefined);
  const current = open.find((s) => now - s.clockIn <= STALE_OPEN_MS) ?? null;
  const forgotten = open.filter((s) => s !== current);
  const lastOut = shifts.find((s) => s.clockOut !== undefined)?.clockOut;

  // Worked time of a shift; the current shift counts up to now, forgotten ones count 0.
  const worked = (s: Shift) =>
    s.clockOut !== undefined
      ? s.clockOut - s.clockIn
      : s === current
        ? now - s.clockIn
        : 0;

  const todayKey = berlinDateKey(now);
  // Same arguments as the calendar's first month, so this shares its live query.
  const calendar = useQuery(
    api.rota.myCalendar,
    calendarRange(monthRange(todayKey).from),
  );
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
      {/* Sign out sits in the top bar (where people look for it), out of the content's way. */}
      <BrandBar href="/me">
        {back && (
          <Link
            href={back.href}
            className="label-mono inline-flex h-11 items-center px-2 text-sm whitespace-nowrap underline underline-offset-4 hover:text-brand"
          >
            {back.label}
          </Link>
        )}
        {/* With a back link there's no room for two words: same icon as the admin sidebar. */}
        {back && (
          <SignOutButton>
            <button
              type="button"
              aria-label="Sign out"
              title="Sign out"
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
              Sign out
            </button>
          </SignOutButton>
        )}
      </BrandBar>
      {/* Phone first: one column (status → totals → recent shifts). From tablet width two
          columns: what's happening now on the left, the shift history on the right. */}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4 md:max-w-5xl md:p-6">
        <div>
          {name && (
            <p className="label-mono text-sm text-muted-foreground">
              Hi {name.split(" ")[0]}
            </p>
          )}
          <h1 className="text-3xl font-bold tracking-tight">My hours</h1>
        </div>
        <div className="grid gap-x-10 gap-y-4 md:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            {/* Status: stamp + words, not just colour. One ruled receipt like the tap screen
                (audit #10, #13): a maroon band when in, a paper band between ink rules when out. */}
            <section
              aria-live="polite"
              aria-label="Status"
              className={
                current
                  ? "bg-brand p-4 text-brand-foreground"
                  : "border-y border-foreground py-4"
              }
            >
              <div className="flex items-start gap-3">
                <Stamp>
                  {current ? (
                    <Check className="size-7" strokeWidth={3} />
                  ) : (
                    <Clock className="size-7" />
                  )}
                </Stamp>
                <div className="min-w-0">
                  <p
                    className={`label-mono text-sm ${current ? "" : "text-muted-foreground"}`}
                  >
                    {current ? "Status: In" : "Status: Out"}
                  </p>
                  <p className="text-2xl leading-tight font-bold">
                    {current
                      ? `Clocked in since ${formatTime(current.clockIn)}`
                      : "Not clocked in"}
                  </p>
                  <p
                    className={
                      current ? "text-lg" : "text-lg text-muted-foreground"
                    }
                  >
                    {current
                      ? `${formatDuration(now - current.clockIn)} so far`
                      : lastOut !== undefined
                        ? `Last clocked out ${formatTime(lastOut)} on ${formatDate(lastOut)}`
                        : shifts.length === 0
                          ? "No shifts yet"
                          : "Tap the sticker to clock in"}
                  </p>
                </div>
              </div>
            </section>

            {/* What people open this screen for most: when do I work next? */}
            <NextShift upcoming={calendar?.upcoming} now={now} />

            {dayMs >= DAILY_WARN_MS && (
              <p
                role="note"
                className="flex flex-col gap-1 border-l-4 border-brand py-1 pl-4 text-base"
              >
                <span>
                  <StateTag tone="action">
                    {dayMs > DAILY_LIMIT_MS
                      ? "Over 10 hours"
                      : "Almost 10 hours"}
                  </StateTag>
                </span>
                {/* Same words as on the tap screen. */}
                <span>
                  {dailyLimitNote(dayMs, dayWords(limitDayStart, now))}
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
                  <StateTag tone="action">Forgot to clock out</StateTag>
                </span>
                <span>
                  You didn&apos;t clock out on {formatWeekday(s.clockIn)}{" "}
                  {formatDate(s.clockIn)} (in since {formatTime(s.clockIn)}).
                  Tell your manager what time you left.
                </span>
              </p>
            ))}

            <p className="text-base text-muted-foreground">
              To clock in or out, tap your phone on the sticker at the entrance.
            </p>

            {/* A ruled 2-up strip, like the dashboard numbers (no floating cards). */}
            <dl className="grid grid-cols-2 border-y border-foreground">
              <TotalCard
                title="This week"
                subtitle={`${formatDateShort(week[0])} – ${formatDateShort(week[6])}`}
                total={sum(inWeek)}
                days={daysWorked(inWeek)}
              />
              <TotalCard
                title="This month"
                subtitle={formatMonth(todayKey)}
                total={sum(inMonth)}
                days={daysWorked(inMonth)}
              />
            </dl>
            {current && (
              <p className="-mt-2 text-sm text-muted-foreground">
                Totals include your current shift so far.
              </p>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-8">
            {/* Calendar: planned (from the Schedule) and worked shifts, past and future. */}
            <WorkerCalendar now={now} />
            <section
              aria-labelledby="recent-heading"
              className="flex min-w-0 flex-col gap-3"
            >
              <h2 id="recent-heading" className="text-xl font-bold">
                Worked shifts (last 6 weeks)
              </h2>
              {groups.size === 0 && (
                <p className="text-base text-muted-foreground">
                  No worked shifts in the last 6 weeks.
                </p>
              )}
              {[...groups.entries()].map(([key, dayShifts]) => (
                <div key={key} className="border-t border-foreground">
                  <h3 className="px-1 pt-2 label-mono text-sm">
                    {formatWeekday(dayShifts[0].clockIn)}{" "}
                    {formatDate(dayShifts[0].clockIn)}
                  </h3>
                  <ul>
                    {dayShifts.map((s) => (
                      <ShiftRow
                        key={s._id}
                        shift={s}
                        isCurrent={s === current}
                        workedMs={worked(s)}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}

/** "02.11." from "2026-11-02" */
function formatDateShort(key: string): string {
  const [, m, d] = key.split("-");
  return `${d}.${m}.`;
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
          {days} {days === 1 ? "day" : "days"}
        </span>
      </dd>
    </div>
  );
}

function ShiftRow({
  shift,
  isCurrent,
  workedMs,
}: {
  shift: Shift;
  isCurrent: boolean;
  workedMs: number;
}) {
  const end =
    shift.clockOut !== undefined
      ? formatTime(shift.clockOut)
      : isCurrent
        ? "now"
        : "no clock-out time";
  return (
    <li className="flex flex-col gap-1 border-b border-border px-1 py-3 last:border-b-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-lg tabular-nums">
          {formatTime(shift.clockIn)} – {end}
          {shift.locationName && (
            <span className="label-mono text-xs text-muted-foreground">
              {" "}
              · {shift.locationName}
            </span>
          )}
        </span>
        <span className="text-lg font-semibold tabular-nums">
          {shift.clockOut === undefined && !isCurrent
            ? "–"
            : formatDuration(workedMs)}
        </span>
      </div>
      {(isCurrent || shift.source === "manual" || shift.changedByManager) && (
        <div className="flex flex-wrap items-center gap-2">
          {isCurrent && <StateTag tone="live">Clocked in</StateTag>}
          {shift.source === "manual" ? (
            <StateTag tone="info">Added by manager</StateTag>
          ) : (
            shift.changedByManager && (
              <StateTag tone="info">Changed by manager</StateTag>
            )
          )}
          {shift.changeReason && (
            <span className="text-sm text-muted-foreground">
              “{shift.changeReason}”
            </span>
          )}
        </div>
      )}
    </li>
  );
}

"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingBlocks } from "@/components/LoadingBlocks";
import { AdminPage } from "@/components/admin/AdminShell";
import { PageHeader } from "@/components/admin/PageHeader";
import {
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
import { DAILY_LIMIT_MS, DAILY_WARN_MS } from "@/lib/worktime";
import { LongDayDialog, type LongDay } from "@/components/admin/LongDayDialog";

type OpenShift = FunctionReturnType<typeof api.shifts.openNow>[number];

/** Same rule as the tap and My hours: open longer than this = forgot to clock out (rule 9). */
const STALE_OPEN_MS = 12 * 60 * 60 * 1000;
/** Planned, no tap this long after the planned start = "Not clocked in". */
const LATE_MS = 15 * 60 * 1000;

// Admin dashboard: who's in now, open shifts that need attention and today's schedule. Updates live.
// Desktop-first: stats strip across the top, work on the left, today's plan on the right.
export default function AdminDashboard() {
  const open = useQuery(api.shifts.openNow);
  const places = useQuery(api.locations.list);
  const planned = useQuery(api.rota.today);
  const longDays = useQuery(api.shifts.longDays);
  const [checkDay, setCheckDay] = useState<LongDay | null>(null);
  const now = useNow();
  const [dialog, setDialog] = useState<ShiftDialogMode | null>(null);

  if (open === undefined || places === undefined || now === null) {
    return <LoadingBlocks />;
  }

  const needsAttention = (s: OpenShift) =>
    !s.active || now - s.clockIn > STALE_OPEN_MS;
  const attention = open.filter(needsAttention);
  const inNow = open
    .filter((s) => !needsAttention(s))
    .sort((a, b) => a.name.localeCompare(b.name));
  // 10-hour limit (ArbZG §3), live: today's total = their other shifts today + this one so far.
  const dayTotal = (s: OpenShift) => s.dayDoneMs + (now - s.clockIn);
  const nearLimit = inNow
    .filter((s) => dayTotal(s) >= DAILY_WARN_MS)
    .sort((a, b) => dayTotal(b) - dayTotal(a));
  // Planned today, start more than 15 min ago, and no tap for that plan (Nilesh: catch it
  // the same day). Deactivated people are left out; a person marked Sick etc. still shows,
  // with that word, because the plan says they're due.
  const isLate = (r: { start: number; tappedIn: boolean; active: boolean }) =>
    r.active && !r.tappedIn && now - r.start > LATE_MS;
  const notIn = (planned ?? []).filter(isLate);
  const attentionCount =
    attention.length +
    nearLimit.length +
    notIn.length +
    (longDays?.length ?? 0);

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
      {inNow.length === 0 && groups.length <= 1 ? (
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
                <ul className="flex flex-col divide-y divide-border">
                  {g.people.map((s) => (
                    <li
                      key={s.shiftId}
                      className="flex items-baseline justify-between gap-3 py-3"
                    >
                      <span className="flex flex-col">
                        <span className="text-lg font-medium">{s.name}</span>
                        {/* Helping out at another place than usual. */}
                        {s.homeLocationName && !s.worksHere && (
                          <span className="label-mono text-xs text-muted-foreground">
                            Usually {s.homeLocationName}
                          </span>
                        )}
                      </span>
                      <span className="text-base tabular-nums">
                        <span className="label-mono text-xs text-muted-foreground">
                          Since {formatTime(s.clockIn)}
                        </span>{" "}
                        <span className="font-bold whitespace-nowrap">
                          {formatDuration(now - s.clockIn)}
                        </span>
                      </span>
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
        <Stat label="Planned today" value={planned?.length ?? 0} />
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
              {attentionCount > 0 && <Badge variant="brand">Urgent</Badge>}
            </h2>
            {attentionCount === 0 ? (
              <p className="py-4 text-base text-muted-foreground">
                Nothing needs attention right now.
              </p>
            ) : (
              <>
                <p className="mt-2 max-w-prose text-sm text-muted-foreground">
                  People planned today who haven&apos;t clocked in 15 minutes
                  after their start, forgotten clock-outs (open over 12 hours),
                  people still clocked in after being deactivated, and the
                  10-hour daily limit. Nothing is added, closed or cut
                  automatically: use Add shift, Fix or Check.
                </p>
                <ul className="mt-2 flex flex-col divide-y divide-border">
                  {nearLimit.map((s) => {
                    const total = dayTotal(s);
                    const over = total > DAILY_LIMIT_MS;
                    const at = s.clockIn + (DAILY_LIMIT_MS - s.dayDoneMs);
                    return (
                      <li key={`limit-${s.shiftId}`} className="py-4">
                        <div className="flex flex-col gap-1 border-l-4 border-brand pl-3">
                          <span className="label-mono text-xs text-muted-foreground">
                            {over ? "Over 10 hours" : "Almost 10 hours"}
                            {s.locationName && ` / ${s.locationName}`}
                          </span>
                          <span className="text-lg font-bold">{s.name}</span>
                          <span className="text-base">
                            <span className="font-bold whitespace-nowrap tabular-nums">
                              {formatDuration(total)}
                            </span>{" "}
                            today ·{" "}
                            {over
                              ? `over the limit since ${formatTime(at)}`
                              : `reaches 10h at ${formatTime(at)}`}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                  {notIn.map((r) => {
                    const over = now > r.end;
                    return (
                      <li
                        key={`notin-${r._id}`}
                        className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex flex-col gap-1 border-l-4 border-brand pl-3">
                          <span className="label-mono text-xs text-muted-foreground">
                            Not clocked in / {r.locationName}
                            {r.status !== "working" &&
                              ` / Marked ${STATUS_LABELS[r.status]}`}
                          </span>
                          <span className="text-lg font-bold">{r.name}</span>
                          <span className="text-base">
                            Planned{" "}
                            <span className="font-bold whitespace-nowrap tabular-nums">
                              {formatTime(r.start)}–{formatTime(r.end)}
                            </span>
                            {r.jobName && ` · ${r.jobName}`} ·{" "}
                            {over
                              ? "no tap during the whole shift"
                              : `started ${formatDuration(now - r.start)} ago`}
                          </span>
                        </div>
                        <Button
                          className="self-start sm:self-center"
                          aria-label={`Add a shift for ${r.name}`}
                          onClick={() =>
                            setDialog({
                              kind: "add",
                              employees: [{ _id: r.employeeId, name: r.name }],
                              places: places.map((p) => ({
                                _id: p._id,
                                name: p.name,
                              })),
                              defaultPlace: r.locationId,
                              defaultEmployee: r.employeeId,
                              today: berlinDateKey(now),
                            })
                          }
                        >
                          Add shift
                        </Button>
                      </li>
                    );
                  })}
                  {(longDays ?? []).map((d) => (
                    <li
                      key={`day-${d.employeeId}-${d.date}`}
                      className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-col gap-1 border-l-4 border-brand pl-3">
                        <span className="label-mono text-xs text-muted-foreground">
                          Over 10 hours / needs check
                        </span>
                        <span className="text-lg font-bold">{d.name}</span>
                        <span className="text-base">
                          <span className="font-bold whitespace-nowrap tabular-nums">
                            {formatDuration(d.totalMs)}
                          </span>{" "}
                          on {formatDateKey(d.date)}
                          {d.shifts.length > 1 &&
                            ` (${d.shifts.length} shifts)`}
                        </span>
                      </div>
                      <Button
                        className="self-start sm:self-center"
                        aria-label={`Check ${d.name}'s long day on ${formatDateKey(d.date)}`}
                        onClick={() => setCheckDay(d)}
                      >
                        Check
                      </Button>
                    </li>
                  ))}
                  {attention.map((s) => (
                    <li
                      key={s.shiftId}
                      className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-col gap-1 border-l-4 border-brand pl-3">
                        <span className="label-mono text-xs text-muted-foreground">
                          Open since {formatDate(s.clockIn)}{" "}
                          {formatTime(s.clockIn)}
                          {s.locationName && ` / ${s.locationName}`}
                          {!s.active && " / Deactivated"}
                        </span>
                        <span className="text-lg font-bold">{s.name}</span>
                        <span className="text-base">
                          Open for{" "}
                          <span className="font-bold whitespace-nowrap tabular-nums">
                            {formatDuration(now - s.clockIn)}
                          </span>
                        </span>
                      </div>
                      <Button
                        className="self-start sm:self-center"
                        aria-label={`Fix ${s.name}'s shift`}
                        onClick={() =>
                          setDialog({
                            kind: "edit",
                            shift: {
                              _id: s.shiftId,
                              name: s.name,
                              clockIn: s.clockIn,
                            },
                          })
                        }
                      >
                        Fix
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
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
            {planned === undefined ? null : planned.length === 0 ? (
              <p className="py-4 text-base text-muted-foreground">
                Nothing planned for today.
              </p>
            ) : (
              <div className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-1">
                {places.map((p) => {
                  const rows = planned.filter((r) => r.locationId === p._id);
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
                            {rows.length}
                          </span>{" "}
                          planned
                        </span>
                      </h3>
                      {rows.length === 0 ? (
                        <p className="py-3 text-base text-muted-foreground">
                          Nothing planned here.
                        </p>
                      ) : (
                        <ul className="flex flex-col divide-y divide-border">
                          {rows.map((r) => (
                            <li
                              key={r._id}
                              className="flex items-baseline justify-between gap-3 py-2"
                            >
                              <span className="flex items-baseline gap-2">
                                <span className="flex flex-col">
                                  <span className="text-base font-medium">
                                    {r.name}
                                  </span>
                                  {r.jobName && (
                                    <span className="label-mono text-xs text-muted-foreground">
                                      {r.jobName}
                                    </span>
                                  )}
                                </span>
                                {r.inNow && <Badge>In now</Badge>}
                                {isLate(r) && (
                                  <Badge variant="brand">Not in</Badge>
                                )}
                              </span>
                              <span className="text-base whitespace-nowrap tabular-nums">
                                {formatTime(r.start)}–{formatTime(r.end)}
                              </span>
                            </li>
                          ))}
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
                Setup
              </h2>
              <p className="text-sm text-muted-foreground">
                Sticker links: one NFC sticker per place.
              </p>
            </div>
            <div className="flex flex-wrap">
              <Link
                href="/admin/sticker"
                className="inline-flex h-11 items-center border border-foreground px-4 text-base font-medium hover:bg-muted"
              >
                Sticker links
              </Link>
            </div>
          </section>
        </aside>
      </div>
      <ShiftDialog mode={dialog} onClose={() => setDialog(null)} />
      <LongDayDialog day={checkDay} onClose={() => setCheckDay(null)} />
    </AdminPage>
  );
}

// One number in the ruled strip at the top. "Urgent" adds maroon and the word URGENT.
function Stat({
  label,
  value,
  urgent = false,
}: {
  label: string;
  value: number;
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
        {urgent && <Badge variant="brand">Urgent</Badge>}
      </dd>
    </div>
  );
}

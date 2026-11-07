"use client";

import { SignOutButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { Check, CircleAlert, Clock, LogOut } from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { Button } from "@/components/ui/button";
import {
  formatDate,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { DAILY_LIMIT_MS } from "@/lib/worktime";

type TapResult = FunctionReturnType<typeof api.shifts.tap>;
type State =
  { kind: "working" } | { kind: "error" } | { kind: "done"; result: TapResult };

// Full-screen confirmation after tapping the NFC sticker. Used one-handed at the door:
// huge time, 56px buttons at the bottom, and every status has an icon and words, not just a colour.
export function TapScreen({ token }: { token: string | null }) {
  const tap = useMutation(api.shifts.tap);
  // Already loaded by RoleGate, so this costs nothing. Shown so a wrong account is spotted.
  const person = useQuery(api.employees.me)?.name;
  const [state, setState] = useState<State>({ kind: "working" });
  const started = useRef(false);

  const run = useCallback(
    async (confirm: boolean) => {
      if (token === null) return;
      setState({ kind: "working" });
      try {
        const result = await tap({ token, confirm });
        setState({ kind: "done", result });
        // Drop ?t= from the address bar, so reopening or refreshing this tab later can't
        // clock the worker in or out again by accident.
        window.history.replaceState(null, "", "/tap");
      } catch {
        setState({ kind: "error" });
      }
    },
    [tap, token],
  );

  useEffect(() => {
    if (started.current || token === null) return;
    started.current = true; // React may run effects twice in dev; tap only once
    void run(false);
  }, [run, token]);

  if (token === null) {
    return (
      <Screen
        tone="neutral"
        icon={<Clock aria-hidden className="size-7" />}
        title="Tap the sticker"
      >
        <p className="text-xl">
          Hold your phone to the sticker at the entrance to clock in or out.
        </p>
      </Screen>
    );
  }

  if (state.kind === "working") {
    return (
      <Screen
        tone="neutral"
        icon={<Clock aria-hidden className="size-7 animate-pulse" />}
        title="One moment…"
        hoursLink={false}
      />
    );
  }

  if (state.kind === "error") {
    return (
      <Screen
        tone="neutral"
        icon={<CircleAlert aria-hidden className="size-7" />}
        title="That didn't work"
        actions={<BigButton onClick={() => run(false)}>Try again</BigButton>}
      >
        <p className="text-xl">Check your internet connection and try again.</p>
      </Screen>
    );
  }

  const r = state.result;
  switch (r.status) {
    case "clocked_in":
      return (
        <Screen
          tone="in"
          icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
          title="Clocked in"
          hero={formatTime(r.at)}
          person={person}
          facts={[
            ["Place", r.locationName],
            ["Date", formatDate(r.at)], // no weekday: it would wrap at 360px
          ]}
        >
          {r.forgotClockOutSince !== undefined && (
            <Note label="Not clocked out last time">
              You were in since {formatTime(r.forgotClockOutSince)} on{" "}
              {formatDate(r.forgotClockOutSince)}. Your manager will fix it.
            </Note>
          )}
          {/* Second shift the same day (split day): how much is left before the 10h limit. */}
          {r.earlierTodayMs > 0 &&
            (r.earlierTodayMs >= DAILY_LIMIT_MS ? (
              <Note label="Over 10 hours">
                You&apos;ve already worked {formatDuration(r.earlierTodayMs)}{" "}
                today. Please tell your manager.
              </Note>
            ) : (
              <Note label="Today so far">
                {formatDuration(r.earlierTodayMs)}. Max.{" "}
                {formatDuration(DAILY_LIMIT_MS - r.earlierTodayMs)} more today
                (10-hour limit).
              </Note>
            ))}
        </Screen>
      );
    case "clocked_out":
      return (
        <Screen
          tone="out"
          icon={<LogOut aria-hidden className="size-7" />}
          title="Clocked out"
          // When leaving, the number people want is how long they worked.
          hero={formatDuration(r.at - r.clockIn)}
          heroLabel="Worked"
          person={person}
          facts={[
            ["In", formatTime(r.clockIn)],
            ["Out", formatTime(r.at)],
            ["Place", r.locationName],
          ]}
        >
          <p className="label-mono text-sm opacity-80">
            {formatWeekday(r.at)} {formatDate(r.at)}
          </p>
          {/* Over the daily limit: never cut, but flagged for the manager. */}
          {r.dayTotalMs > DAILY_LIMIT_MS ? (
            <Note label="Over 10 hours">
              You worked {formatDuration(r.dayTotalMs)} today. Your manager will
              check it.
            </Note>
          ) : (
            r.dayTotalMs > r.at - r.clockIn + 60_000 && (
              <Note label="Today in total">{formatDuration(r.dayTotalMs)}</Note>
            )
          )}
        </Screen>
      );
    case "confirm": {
      const lastWas = r.wouldClock === "out" ? "clocked in" : "clocked out";
      const ago =
        r.minutesAgo < 1
          ? "less than a minute ago"
          : r.minutesAgo === 1
            ? "1 minute ago"
            : `${r.minutesAgo} minutes ago`;
      return (
        <Screen
          tone="neutral"
          icon={<CircleAlert aria-hidden className="size-7" />}
          title="Are you sure?"
          hoursLink={false}
          actions={
            <>
              <BigButton onClick={() => run(true)}>
                {r.wouldClock === "out"
                  ? "Yes, clock out"
                  : "Yes, clock in again"}
              </BigButton>
              <Link
                href="/me"
                className="inline-flex h-14 w-full items-center justify-center border-2 border-current text-xl font-semibold focus-visible:outline-current"
              >
                No, keep it as it is
              </Link>
            </>
          }
        >
          <p className="text-xl">
            You {lastWas} {ago}, at {formatTime(r.lastEventAt)}.
          </p>
        </Screen>
      );
    }
    case "invalid_tag":
      return (
        <Screen
          tone="neutral"
          icon={<CircleAlert aria-hidden className="size-7" />}
          title="This sticker isn't working"
        >
          <p className="text-xl">
            Please tell your manager. Nothing was recorded.
          </p>
        </Screen>
      );
  }
}

const TONES = {
  in: "bg-brand text-brand-foreground",
  out: "bg-foreground text-background",
  neutral: "bg-background text-foreground",
} as const;

/**
 * Full-screen result, laid out like a printed receipt and read top to bottom:
 * stamp + status, the big number (time of the tap, or hours worked when leaving), whose shift it
 * was, then a ruled strip of facts. Actions sit at the bottom, where the thumb is.
 */
function Screen({
  tone,
  icon,
  title,
  hero,
  heroLabel,
  person,
  facts,
  actions,
  hoursLink = true,
  children,
}: {
  tone: keyof typeof TONES;
  icon: ReactNode;
  title: string;
  hero?: string; // the big number: the recorded time, or hours worked
  heroLabel?: string; // small label above the big number, e.g. "Worked"
  person?: string; // whose shift this was, e.g. "Wendy Worker"
  facts?: [label: string, value: string | undefined][];
  actions?: ReactNode; // main buttons (bottom, thumb zone)
  hoursLink?: boolean;
  children?: ReactNode;
}) {
  const shownFacts = (facts ?? []).filter(([, v]) => v);
  return (
    <main
      className={`flex min-h-dvh flex-1 flex-col px-6 pt-6 pb-8 ${TONES[tone]}`}
    >
      <p className="label-mono mx-auto w-full max-w-md border-b border-current pb-2 text-sm">
        HR-Tappa · Hotel Rennschuh
      </p>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 py-8">
        {/* The status region makes screen readers announce the result; the h1 stays a heading. */}
        <div role="status" className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            {/* Square stamp, matching the print style (no round badges). */}
            <span className="flex size-12 shrink-0 items-center justify-center border-2 border-current">
              {icon}
            </span>
            <h1 className="text-3xl leading-tight font-bold tracking-tight uppercase">
              {title}
            </h1>
          </div>
          {hero && (
            <p className="flex flex-col">
              {heroLabel && (
                <span className="label-mono text-sm opacity-80">
                  {heroLabel}
                </span>
              )}
              <span
                // "8h 24m" is longer than "15:09", so durations get a smaller size to fit 360px.
                className={`leading-none font-bold tracking-tight tabular-nums ${heroLabel ? "text-[4.5rem]" : "text-[6.5rem]"}`}
              >
                {hero}
              </span>
            </p>
          )}
          {person && <p className="text-2xl font-semibold">{person}</p>}
        </div>
        {shownFacts.length > 0 && (
          <dl
            className="grid border-y border-current"
            style={{
              gridTemplateColumns: `repeat(${shownFacts.length}, minmax(0, 1fr))`,
            }}
          >
            {shownFacts.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-col gap-1 border-current py-3 pr-2 not-first:border-l not-first:pl-3"
              >
                <dt className="label-mono text-xs opacity-80">{label}</dt>
                <dd className="text-xl font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {children}
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-3">
        {actions}
        {hoursLink && (
          <Link
            href="/me"
            className="inline-flex h-14 w-full items-center justify-center border-2 border-current text-xl font-semibold focus-visible:outline-current"
          >
            See my hours
          </Link>
        )}
        {person && (
          <SignOutButton>
            <button
              type="button"
              className="label-mono inline-flex h-11 items-center justify-center text-sm underline underline-offset-4 opacity-80 focus-visible:outline-current"
            >
              Not you? Sign out
            </button>
          </SignOutButton>
        )}
      </div>
    </main>
  );
}

// A short ruled note under the facts: label in mono capitals, then one sentence.
function Note({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p role="note" className="border-l-4 border-current pl-4 text-lg">
      <span className="label-mono block text-sm font-bold">{label}</span>
      {children}
    </p>
  );
}

function BigButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button onClick={onClick} className="h-14 w-full text-xl font-semibold">
      {children}
    </Button>
  );
}

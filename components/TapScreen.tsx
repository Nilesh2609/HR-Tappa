"use client";

import { SignOutButton } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { CheckCircle2, CircleAlert, Clock, LogOut } from "lucide-react";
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
import { formatDate, formatDuration, formatTime } from "@/lib/time";
import { DAILY_LIMIT_MS } from "@/lib/worktime";

type TapResult = FunctionReturnType<typeof api.shifts.tap>;
type State =
  { kind: "working" } | { kind: "error" } | { kind: "done"; result: TapResult };

// Full-screen confirmation after tapping the NFC sticker. Used one-handed at the door:
// huge text, 64px buttons, and every status has an icon and words, not just a colour.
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
        icon={<Clock aria-hidden className="size-20" />}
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
        icon={<Clock aria-hidden className="size-20 animate-pulse" />}
        title="One moment…"
      />
    );
  }

  if (state.kind === "error") {
    return (
      <Screen
        tone="neutral"
        icon={<CircleAlert aria-hidden className="size-20" />}
        title="That didn't work"
      >
        <p className="text-xl">Check your internet connection and try again.</p>
        <BigButton onClick={() => run(false)}>Try again</BigButton>
      </Screen>
    );
  }

  const r = state.result;
  switch (r.status) {
    case "clocked_in":
      return (
        <Screen
          tone="in"
          icon={<CheckCircle2 aria-hidden className="size-24" />}
          title="Clocked in"
          person={person}
        >
          <p className="text-7xl font-bold tabular-nums">{formatTime(r.at)}</p>
          <p className="text-xl">
            {r.locationName} · {formatDate(r.at)}
          </p>
          {r.forgotClockOutSince !== undefined && (
            <p
              role="note"
              className="border-l-4 border-current pl-4 text-left text-lg"
            >
              You didn&apos;t clock out last time (in since{" "}
              {formatTime(r.forgotClockOutSince)} on{" "}
              {formatDate(r.forgotClockOutSince)}). Your manager will fix it.
            </p>
          )}
          {/* Second shift the same day (split day): how much is left before the 10h limit. */}
          {r.earlierTodayMs > 0 && (
            <p
              role="note"
              className="border-l-4 border-current pl-4 text-left text-lg"
            >
              {r.earlierTodayMs >= DAILY_LIMIT_MS
                ? `You've already worked ${formatDuration(r.earlierTodayMs)} today, over the 10-hour limit. Please tell your manager.`
                : `Today so far: ${formatDuration(r.earlierTodayMs)}. Max. ${formatDuration(DAILY_LIMIT_MS - r.earlierTodayMs)} more today (10-hour limit).`}
            </p>
          )}
        </Screen>
      );
    case "clocked_out":
      return (
        <Screen
          tone="out"
          icon={<LogOut aria-hidden className="size-24" />}
          title="Clocked out"
          person={person}
        >
          <p className="text-7xl font-bold tabular-nums">{formatTime(r.at)}</p>
          <p className="text-2xl">
            You worked {formatDuration(r.at - r.clockIn)}
          </p>
          <p className="text-lg opacity-80">
            Since {formatTime(r.clockIn)} · {r.locationName}
          </p>
          {/* Over the daily limit: never cut, but flagged for the manager. */}
          {r.dayTotalMs > DAILY_LIMIT_MS ? (
            <p
              role="note"
              className="border-l-4 border-current pl-4 text-left text-lg"
            >
              <span className="label-mono block text-sm font-bold">
                Over 10 hours
              </span>
              You worked {formatDuration(r.dayTotalMs)} today, over the 10-hour
              limit. Your manager will check it.
            </p>
          ) : (
            r.dayTotalMs > r.at - r.clockIn + 60_000 && (
              <p className="text-lg opacity-80">
                Today in total: {formatDuration(r.dayTotalMs)}
              </p>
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
          icon={<CircleAlert aria-hidden className="size-20" />}
          title="Are you sure?"
        >
          <p className="text-xl">
            You {lastWas} {ago}, at {formatTime(r.lastEventAt)}.
          </p>
          <BigButton onClick={() => run(true)}>
            {r.wouldClock === "out" ? "Yes, clock out" : "Yes, clock in again"}
          </BigButton>
          <Link
            href="/me"
            className="inline-flex h-16 w-full items-center justify-center rounded-xl border-2 border-current text-xl font-semibold focus-visible:outline-current"
          >
            No, keep it as it is
          </Link>
        </Screen>
      );
    }
    case "invalid_tag":
      return (
        <Screen
          tone="neutral"
          icon={<CircleAlert aria-hidden className="size-20" />}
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

function Screen({
  tone,
  icon,
  title,
  person,
  children,
}: {
  tone: keyof typeof TONES;
  icon: ReactNode;
  title: string;
  person?: string; // whose shift this was, e.g. "Wendy Worker"
  children?: ReactNode;
}) {
  return (
    <main
      className={`flex min-h-dvh flex-1 flex-col items-center justify-between gap-8 p-6 text-center ${TONES[tone]}`}
    >
      <p className="label-mono w-full max-w-sm border-b border-current pb-2 text-left text-sm">
        HR-Tappa · Hotel Rennschuh
      </p>
      <div className="flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-5">
        {icon}
        {/* The status region makes screen readers announce the result; the h1 stays a heading. */}
        <div role="status">
          <h1 className="text-5xl font-bold tracking-tight uppercase">
            {title}
          </h1>
          {person && <p className="mt-2 text-2xl font-semibold">{person}</p>}
        </div>
        {children}
        {person && (
          <SignOutButton>
            <button
              type="button"
              className="inline-flex h-11 items-center rounded-lg px-3 text-base underline underline-offset-4 opacity-80 outline-none focus-visible:ring-4 focus-visible:ring-ring/50"
            >
              Not you? Sign out
            </button>
          </SignOutButton>
        )}
      </div>
      <Link
        href="/me"
        className="inline-flex h-12 items-center rounded-lg px-4 text-lg font-medium underline underline-offset-4 focus-visible:outline-current"
      >
        See my hours
      </Link>
    </main>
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
    <Button
      onClick={onClick}
      className="h-16 w-full rounded-xl text-xl font-semibold"
    >
      {children}
    </Button>
  );
}

"use client";

import { SignOutButton, useAuth } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import {
  CheckCircle2,
  CircleAlert,
  Clock,
  LogOut,
  MapPin,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { Button } from "@/components/ui/button";
import {
  berlinDateKey,
  formatDate,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { DAILY_LIMIT_MS, dailyLimitNote } from "@/lib/worktime";

type TapArgs = FunctionArgs<typeof api.shifts.tap>;
type TapResult = FunctionReturnType<typeof api.shifts.tap>;
type Choice = Omit<TapArgs, "token">;
type State =
  | { kind: "working"; slow: boolean }
  | { kind: "offline" } // the phone said it had no internet, so nothing was sent
  | { kind: "no_answer" } // sent, but no answer in time (or the connection dropped)
  | { kind: "error"; message: string } // the server said no, e.g. "account switched off"
  | { kind: "done"; result: TapResult }
  | { kind: "kept"; clockedIn: boolean }; // "No, stay clocked in" on the double-tap question

/** After this long "One moment…" adds "Still trying…". */
const SLOW_MS = 4_000;
/** After this long we stop waiting and say the tap may not have been saved. */
const GIVE_UP_MS = 10_000;

class TapTimeout extends Error {}

/**
 * Sends the tap over a plain HTTPS request instead of the live (WebSocket) connection.
 *
 * Why: the live connection keeps a mutation waiting while the phone has no signal and sends
 * it when the signal comes back, even minutes later. The server then records the tap at the
 * time it arrives (rule 1: server time only), so a worker who walked off would get the wrong
 * time without knowing. A plain request either gets through now or fails, and we stop it
 * after GIVE_UP_MS, so a tap can never be saved later in the background. If a stopped
 * request did reach the server after all, "Try again" lands on the 2-minute double-tap
 * question, which says what happened, so nothing is toggled twice.
 */
function useSendTap() {
  const { getToken, sessionClaims } = useAuth();
  return useCallback(
    async (args: TapArgs): Promise<TapResult> => {
      const abort = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const giveUp = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          abort.abort();
          reject(new TapTimeout());
        }, GIVE_UP_MS);
      });
      const send = async () => {
        // Same token the live connection uses (see ConvexProviderWithClerk).
        const jwt =
          sessionClaims?.aud === "convex"
            ? await getToken()
            : await getToken({ template: "convex" });
        if (!jwt) throw new Error("No sign-in token");
        const client = new ConvexHttpClient(
          process.env.NEXT_PUBLIC_CONVEX_URL!,
          {
            logger: false,
            fetch: (input, init) =>
              fetch(input, { ...init, signal: abort.signal }),
          },
        );
        client.setAuth(jwt);
        return await client.mutation(api.shifts.tap, args, { skipQueue: true });
      };
      try {
        return await Promise.race([send(), giveUp]);
      } finally {
        clearTimeout(timer);
      }
    },
    [getToken, sessionClaims?.aud],
  );
}

// Full-screen confirmation after tapping the NFC sticker. Used one-handed at the door:
// huge text, 64px buttons, and every status has an icon and words, not just a colour.
export function TapScreen({ token }: { token: string | null }) {
  const sendTap = useSendTap();
  // Already loaded by RoleGate, so this costs nothing. Shown so a wrong account is spotted.
  const person = useQuery(api.employees.me)?.name;
  const [state, setState] = useState<State>({ kind: "working", slow: false });
  const started = useRef(false);
  const lastChoice = useRef<Choice>({});

  const run = useCallback(
    async (choice: Choice) => {
      if (token === null) return;
      // "Try again" never repeats a "Yes, do it anyway": if the first try did get through,
      // the double-tap question shows up instead of toggling a second time.
      lastChoice.current = { otherPlace: choice.otherPlace };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setState({ kind: "offline" });
        return;
      }
      setState({ kind: "working", slow: false });
      const slowTimer = setTimeout(
        () =>
          setState((s) => (s.kind === "working" ? { ...s, slow: true } : s)),
        SLOW_MS,
      );
      try {
        const result = await sendTap({ token, ...choice });
        setState({ kind: "done", result });
        // Drop ?t= from the address bar, so reopening or refreshing this tab later can't
        // clock the worker in or out again by accident.
        window.history.replaceState(null, "", "/tap");
      } catch (err) {
        if (err instanceof ConvexError && typeof err.data === "string")
          setState({ kind: "error", message: err.data });
        else setState({ kind: "no_answer" });
      } finally {
        clearTimeout(slowTimer);
      }
    },
    [sendTap, token],
  );
  const retry = () => void run(lastChoice.current);

  useEffect(() => {
    if (started.current || token === null) return;
    started.current = true; // React may run effects twice in dev; tap only once
    void run({});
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

  if (state.kind === "working") return <TapWaiting slow={state.slow} />;

  if (state.kind === "offline") {
    return (
      <Screen
        tone="neutral"
        icon={<WifiOff aria-hidden className="size-20" />}
        title="No internet"
      >
        <p className="text-xl">
          Your tap was <strong>not</strong> saved. Move to Wi-Fi or mobile data
          and tap again.
        </p>
        <BigButton onClick={retry}>Try again</BigButton>
      </Screen>
    );
  }

  if (state.kind === "no_answer") {
    return (
      <Screen
        tone="neutral"
        icon={<WifiOff aria-hidden className="size-20" />}
        title="No connection"
      >
        <p className="text-xl">
          We couldn&apos;t reach the server, so your tap was probably{" "}
          <strong>not</strong> saved. Move to Wi-Fi or mobile data and press Try
          again.
        </p>
        <p className="text-lg opacity-80">
          If it did go through, we&apos;ll ask before changing anything.
        </p>
        <BigButton onClick={retry}>Try again</BigButton>
      </Screen>
    );
  }

  if (state.kind === "error") {
    return (
      <Screen
        tone="neutral"
        icon={<CircleAlert aria-hidden className="size-20" />}
        title="That didn't work"
      >
        <p className="text-xl">{state.message}</p>
        <p className="text-lg opacity-80">Nothing was recorded.</p>
        <BigButton onClick={retry}>Try again</BigButton>
      </Screen>
    );
  }

  if (state.kind === "kept") {
    return (
      <Screen
        tone="neutral"
        icon={<CheckCircle2 aria-hidden className="size-20" />}
        title="Nothing changed"
        person={person}
      >
        <p className="text-xl">
          {state.clockedIn
            ? "You're still clocked in."
            : "You're still clocked out."}
        </p>
        <AllDone />
      </Screen>
    );
  }

  const r = state.result;
  switch (r.status) {
    case "clocked_in": {
      // Only on a normal clock-in (not after "clock out of Hotel and clock in here").
      const forgot =
        "forgotClockOutSince" in r ? r.forgotClockOutSince : undefined;
      return (
        <Screen
          tone="in"
          icon={<CheckCircle2 aria-hidden className="size-24" />}
          title="Clocked in"
          person={person}
          recorded
        >
          <p className="text-7xl font-bold tabular-nums">{formatTime(r.at)}</p>
          <p className="text-xl">
            {r.locationName} · {formatDate(r.at)}
          </p>
          {r.closedElsewhere && (
            <Note>
              Clocked out of {r.closedElsewhere.locationName} at{" "}
              {formatTime(r.at)} (in since{" "}
              {formatTime(r.closedElsewhere.clockIn)}). If you left earlier,
              tell your manager what time.
            </Note>
          )}
          {forgot !== undefined && (
            <Note>
              You didn&apos;t clock out on {dayAndDate(forgot)} (in since{" "}
              {formatTime(forgot)}). Tell your manager what time you left.
            </Note>
          )}
          {/* Second shift the same day (split day): how much is left before the 10h limit. */}
          {r.earlierTodayMs > 0 && (
            <Note>{dailyLimitNote(r.earlierTodayMs)}</Note>
          )}
          <AllDone />
        </Screen>
      );
    }
    case "clocked_out":
      return (
        <Screen
          tone="out"
          icon={<LogOut aria-hidden className="size-24" />}
          title="Clocked out"
          person={person}
          recorded
        >
          <p className="text-7xl font-bold tabular-nums">{formatTime(r.at)}</p>
          <p className="text-2xl">
            You worked {formatDuration(r.at - r.clockIn)}
          </p>
          {/* The shift's own place, so "I was still in at the Hotel" is easy to spot. */}
          <p className="text-lg opacity-80">
            Since {formatTime(r.clockIn)} at {r.locationName}
            {r.stickerName && ` (you tapped out at the ${r.stickerName})`}
          </p>
          {/* Over the daily limit: never cut, but flagged for the manager. */}
          {r.dayTotalMs > DAILY_LIMIT_MS ? (
            <Note>
              <span className="label-mono block text-sm font-bold">
                Over 10 hours
              </span>
              You worked {formatDuration(r.dayTotalMs)} today, over the 10-hour
              limit. Your manager will check it.
            </Note>
          ) : (
            r.dayTotalMs > r.at - r.clockIn + 60_000 && (
              <p className="text-lg opacity-80">
                Today in total: {formatDuration(r.dayTotalMs)}
              </p>
            )
          )}
          <AllDone />
        </Screen>
      );
    case "other_place":
      return (
        <Screen
          tone="neutral"
          icon={<MapPin aria-hidden className="size-20" />}
          title={`Still clocked in at ${r.openPlaceName}`}
          person={person}
        >
          <p className="text-xl">
            You clocked in at the {r.openPlaceName} at {formatTime(r.openSince)}
            {berlinDateKey(r.openSince) !== berlinDateKey(r.at) &&
              ` on ${dayAndDate(r.openSince)}`}{" "}
            and didn&apos;t clock out. This sticker is the {r.hereName}.
          </p>
          <BigButton onClick={() => void run({ otherPlace: "switch" })}>
            Clock out of {r.openPlaceName} and clock in here
          </BigButton>
          <BigButton
            variant="outline"
            onClick={() => void run({ otherPlace: "clockOut" })}
          >
            Just clock out of {r.openPlaceName}
          </BigButton>
          <p className="text-base opacity-80">
            Nothing changes until you press a button. If you left the{" "}
            {r.openPlaceName} earlier, tell your manager what time.
          </p>
        </Screen>
      );
    case "confirm": {
      // Most often the phone read the chip twice, so "leave it as it is" is the big button.
      const clockingOut = r.wouldClock === "out";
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
          title={clockingOut ? "Clock out already?" : "Clock in again?"}
          person={person}
        >
          <p className="text-xl">
            You clocked {clockingOut ? "in" : "out"} {ago}, at{" "}
            {formatTime(r.lastEventAt)}
            {r.lastPlaceName && ` (${r.lastPlaceName})`}.
          </p>
          <BigButton
            onClick={() => setState({ kind: "kept", clockedIn: clockingOut })}
          >
            {clockingOut ? "No, stay clocked in" : "No, stay clocked out"}
          </BigButton>
          <BigButton
            variant="outline"
            onClick={() => void run({ confirm: true })}
          >
            {clockingOut ? "Yes, clock out now" : "Yes, clock in again"}
          </BigButton>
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

/**
 * The waiting screen. /tap also shows it while the sign-in is checked (RoleGate's `loading`),
 * so there's one waiting screen from opening the link to the result.
 */
export function TapWaiting({ slow = false }: { slow?: boolean }) {
  return (
    <Screen
      tone="neutral"
      icon={<Clock aria-hidden className="size-20 animate-pulse" />}
      title={slow ? "Still trying…" : "One moment…"}
    >
      {slow && (
        <p className="text-xl">
          Stay here until you see Clocked in or Clocked out.
        </p>
      )}
    </Screen>
  );
}

/** "Fri 06.11.2026" */
function dayAndDate(ms: number) {
  return `${formatWeekday(ms)} ${formatDate(ms)}`;
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p role="note" className="border-l-4 border-current pl-4 text-left text-lg">
      {children}
    </p>
  );
}

/** The quiet "you're finished" line under a result. */
function AllDone() {
  return (
    <p className="text-lg opacity-80">All done. You can lock your phone.</p>
  );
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
  recorded = false,
  children,
}: {
  tone: keyof typeof TONES;
  icon: ReactNode;
  title: string;
  person?: string; // whose account this is, e.g. "Wendy Worker"
  recorded?: boolean; // true when this screen shows a tap that was saved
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
        {/* Shared or borrowed phone: say whose account it is and what to do. */}
        {person && (
          <div className="flex flex-col items-center gap-1 text-base opacity-80">
            <p>
              {recorded
                ? `Not you? This was recorded for ${person}. Sign out, then tell your manager.`
                : "Not you? Sign out. Nothing was recorded."}
            </p>
            <SignOutButton>
              <button
                type="button"
                className="inline-flex h-11 items-center px-3 underline underline-offset-4 outline-none focus-visible:ring-4 focus-visible:ring-ring/50"
              >
                Sign out
              </button>
            </SignOutButton>
          </div>
        )}
      </div>
      <Link
        href="/me"
        className="inline-flex h-12 items-center px-4 text-lg font-medium underline underline-offset-4 focus-visible:outline-current"
      >
        See my hours
      </Link>
    </main>
  );
}

function BigButton({
  onClick,
  variant = "default",
  children,
}: {
  onClick: () => void;
  variant?: "default" | "outline";
  children: ReactNode;
}) {
  return (
    <Button
      onClick={onClick}
      variant={variant}
      className={`h-auto min-h-16 w-full rounded-none px-4 py-3 text-xl font-semibold whitespace-normal ${variant === "outline" ? "border-2 border-current" : ""}`}
    >
      {children}
    </Button>
  );
}

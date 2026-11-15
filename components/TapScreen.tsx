"use client";

import { SignOutButton, useAuth } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import {
  Check,
  CircleAlert,
  Clock,
  Coffee,
  LogOut,
  MapPin,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { Button } from "@/components/ui/button";
import { Stamp } from "@/components/Stamp";
import {
  berlinDateKey,
  formatDate,
  formatDuration,
  formatTime,
  formatWeekday,
} from "@/lib/time";
import { DAILY_LIMIT_MS, dailyLimitNote, dayWords } from "@/lib/worktime";
import { DECLARE_CHOICES, minutes } from "@/lib/breaks";
import { errorMessage } from "@/lib/errors";

type TapArgs = FunctionArgs<typeof api.shifts.tap>;
type TapResult = FunctionReturnType<typeof api.shifts.tap>;
type Choice = Omit<TapArgs, "token" | "tapId">;
type State =
  | { kind: "working"; slow: boolean }
  | { kind: "offline" } // the phone said it had no internet, so nothing was sent
  | { kind: "no_answer" } // sent, but no answer in time (or the connection dropped)
  | { kind: "error"; message: string } // the server said no, e.g. "account switched off"
  | { kind: "done"; result: TapResult }
  | { kind: "kept"; clockedIn: boolean; onBreak?: boolean }; // "No, stay …" on the double-tap question

/** After this long "One moment…" adds "Still trying…". */
const SLOW_MS = 4_000;
/** After this long we stop waiting and say the tap may not have been saved. */
const GIVE_UP_MS = 10_000;
/** Coming back to /tap (Back from My hours) shows the last result for this long. */
const RESTORE_MS = 10 * 60_000;

class TapTimeout extends Error {}
class NoSignIn extends Error {}

/**
 * One tap of the sticker, kept outside React so it survives the screen being unmounted and
 * mounted again (Back from My hours, RoleGate reloading the sign-in). Only a fresh `?t=` in the
 * address bar starts a new tap; the token then lives only here, in memory.
 */
type Session = {
  token: string;
  tapId: string; // sent with every try of this tap, so the server never records it twice
  startedAt: number; // phone clock, only to decide whether to show the result again
  state: State;
  lastChoice: Choice; // answer to repeat on "Try again"
};
/** null = the address bar hasn't been read yet; "none" = no sticker token and no recent tap. */
let store: Session | "none" | null = null;
const listeners = new Set<() => void>();
function setStore(next: Session | "none" | null) {
  store = next;
  listeners.forEach((l) => l());
}
function patchSession(tapId: string, patch: (s: Session) => Partial<Session>) {
  if (store === null || store === "none" || store.tapId !== tapId) return;
  setStore({ ...store, ...patch(store) });
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function newTapId() {
  return typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Sends the tap over a plain HTTPS request instead of the live (WebSocket) connection.
 *
 * Why: the live connection keeps a mutation waiting while the phone has no signal and sends
 * it when the signal comes back, even minutes later. The server then records the tap at the
 * time it arrives (rule 1: server time only), so a worker who walked off would get the wrong
 * time without knowing. A plain request either gets through now or fails, and we stop it
 * after GIVE_UP_MS, so a tap can never be saved later in the background. If a stopped
 * request did reach the server after all, "Try again" sends the same tapId and the server
 * answers "Already saved" instead of toggling a second time.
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
        if (!jwt) throw new NoSignIn();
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
// huge time, 56px buttons at the bottom, and every status has an icon and words, not just a colour.
export function TapScreen() {
  const sendTap = useSendTap();
  // Already loaded by RoleGate, so this costs nothing. Shown so a wrong account is spotted.
  const person = useQuery(api.employees.me)?.name;
  const session = useSyncExternalStore(
    subscribe,
    () => store,
    () => null,
  );

  const run = useCallback(
    async (choice: Choice, opts: { fresh?: boolean } = {}) => {
      if (store === null || store === "none") return;
      // A new action after a recorded one (Clock out on "Break over") is a new tap: new id,
      // or the server would answer "Already saved".
      const token = store.token;
      const tapId = opts.fresh ? newTapId() : store.tapId;
      if (opts.fresh) setStore({ ...store, tapId });
      const setState = (state: State | ((s: State) => State)) =>
        patchSession(tapId, (s) => ({
          state: typeof state === "function" ? state(s.state) : state,
        }));
      // "Try again" repeats an answer ("Clock out of Hotel…") but never a "Yes, do it anyway".
      // Repeating is safe: the same tapId is sent, so a try that did get through isn't redone.
      patchSession(tapId, () => ({
        lastChoice: {
          otherPlace: choice.otherPlace,
          long: choice.long,
          act: choice.act,
        },
      }));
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
        const result = await sendTap({ token, tapId, ...choice });
        setState({ kind: "done", result });
      } catch (err) {
        if (err instanceof ConvexError && typeof err.data === "string")
          setState({ kind: "error", message: err.data });
        else if (err instanceof NoSignIn)
          setState({
            kind: "error",
            message:
              "Your sign-in has run out. Sign out, sign in again, then tap the sticker.",
          });
        else setState({ kind: "no_answer" });
      } finally {
        clearTimeout(slowTimer);
      }
    },
    [sendTap],
  );
  const retry = () => {
    if (store !== null && store !== "none") void run(store.lastChoice);
  };
  const keep = (clockedIn: boolean, onBreak = false) => {
    if (store !== null && store !== "none")
      patchSession(store.tapId, () => ({
        state: { kind: "kept", clockedIn, onBreak },
      }));
  };

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("t");
    if (token) {
      // Clear ?t= BEFORE sending: a reload, a restored tab or Back can then never send this
      // tap again (a later reload shows "Tap the sticker"). The token stays in memory.
      window.history.replaceState(null, "", "/tap");
      setStore({
        token,
        tapId: newTapId(),
        startedAt: Date.now(),
        state: { kind: "working", slow: false },
        lastChoice: {},
      });
      void run({});
      return;
    }
    // Mounted again without a token (Back from My hours, sign-in reload): show the recent
    // result, never send. An old one is dropped so a stale "Clocked in" can't mislead.
    if (
      store === null ||
      (store !== "none" && Date.now() - store.startedAt > RESTORE_MS)
    )
      setStore("none");
  }, [run]);

  if (session === "none") {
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
  if (session === null) return <TapWaiting />;

  const state = session.state;

  if (state.kind === "working") return <TapWaiting slow={state.slow} />;

  if (state.kind === "offline") {
    return (
      <Screen
        tone="neutral"
        icon={<WifiOff aria-hidden className="size-7" />}
        title="No internet"
        actions={<BigButton onClick={retry}>Try again</BigButton>}
      >
        <p className="text-xl">
          Your tap was <strong>not</strong> saved. Move to Wi-Fi or mobile data
          and tap again.
        </p>
      </Screen>
    );
  }

  if (state.kind === "no_answer") {
    return (
      <Screen
        tone="neutral"
        icon={<WifiOff aria-hidden className="size-7" />}
        title="No connection"
        actions={<BigButton onClick={retry}>Try again</BigButton>}
      >
        <p className="text-xl">
          We couldn&apos;t reach the server, so your tap was probably{" "}
          <strong>not</strong> saved. Move to Wi-Fi or mobile data and press Try
          again.
        </p>
        <p className="text-lg opacity-80">
          If it did go through, Try again won&apos;t record it twice.
        </p>
      </Screen>
    );
  }

  if (state.kind === "error") {
    return (
      <Screen
        tone="neutral"
        icon={<CircleAlert aria-hidden className="size-7" />}
        title="That didn't work"
        person={person}
        actions={<BigButton onClick={retry}>Try again</BigButton>}
      >
        <p className="text-xl">{state.message}</p>
        <p className="text-lg opacity-80">Nothing was recorded.</p>
      </Screen>
    );
  }

  if (state.kind === "kept") {
    return (
      <Screen
        tone="neutral"
        icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
        title="Nothing changed"
        person={person}
      >
        <p className="text-xl">
          {state.onBreak
            ? "You're still on your break."
            : state.clockedIn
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
          icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
          title="Clocked in"
          hero={formatTime(r.at)}
          person={person}
          recorded
          facts={[
            ["Place", r.locationName],
            ["Date", formatDate(r.at)], // no weekday: it would wrap at 360px
          ]}
        >
          {r.closedElsewhere && (
            <Note label={`Clocked out of ${r.closedElsewhere.locationName}`}>
              Clocked out of {r.closedElsewhere.locationName} at{" "}
              {formatTime(r.at)} (in since{" "}
              {formatTime(r.closedElsewhere.clockIn)}). If you left earlier,
              tell your manager what time.
            </Note>
          )}
          {forgot !== undefined && (
            <Note label="Not clocked out last time">
              You didn&apos;t clock out on {dayAndDate(forgot)} (in since{" "}
              {formatTime(forgot)}). Tell your manager what time you left.
            </Note>
          )}
          {/* Second shift the same day (split day): how much is left before the 10h limit. */}
          {r.earlierTodayMs > 0 && (
            <Note label="10-hour limit">
              {dailyLimitNote(r.earlierTodayMs)}
            </Note>
          )}
          <AllDone />
        </Screen>
      );
    }
    case "clocked_out":
      return <ClockedOut r={r} person={person} />;
    case "choose":
      // Clocked in here: a break or going home? Nothing changes until they choose.
      return (
        <Screen
          tone="neutral"
          icon={<Clock aria-hidden className="size-7" />}
          title="Break or clock out?"
          hero={formatDuration(r.workedMs)}
          heroLabel="Worked so far"
          person={person}
          hoursLink={false}
          facts={[
            ["In", formatTime(r.clockIn)],
            ["Place", r.placeName],
          ]}
          actions={
            <>
              <BigButton onClick={() => void run({ act: "startBreak" })}>
                <Coffee aria-hidden className="mr-3 size-6 shrink-0" />
                Start break
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() => void run({ act: "clockOut" })}
              >
                <LogOut aria-hidden className="mr-3 size-6 shrink-0" />
                Clock out
              </BigButton>
            </>
          }
        >
          <p className="text-lg opacity-80">
            Nothing changes until you press a button. Breaks are not paid
            working time.
          </p>
        </Screen>
      );
    case "break_started":
      return (
        <Screen
          tone="out"
          icon={<Coffee aria-hidden className="size-7" />}
          title="On break"
          hero={formatTime(r.at)}
          heroLabel="Break started"
          person={person}
          recorded
          facts={[
            ["In since", formatTime(r.clockIn)],
            ["Place", r.placeName],
          ]}
        >
          <Note label="Back to work">
            Tap the sticker again when your break is over. Your break is not
            paid.
          </Note>
          <AllDone />
        </Screen>
      );
    case "break_ended": {
      const other = r.breaksMs - (r.at - r.breakStart);
      return (
        <Screen
          tone="in"
          icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
          title="Break over"
          hero={formatDuration(r.at - r.breakStart)}
          heroLabel="Break"
          person={person}
          recorded
          facts={[
            ["From", formatTime(r.breakStart)],
            ["To", formatTime(r.at)],
            ["Place", r.placeName],
          ]}
          actions={
            <BigButton
              variant="outline"
              onClick={() => void run({ act: "clockOut" }, { fresh: true })}
            >
              <LogOut aria-hidden className="mr-3 size-6 shrink-0" />
              Clock out instead
            </BigButton>
          }
        >
          <p className="text-xl">You&apos;re back at work.</p>
          {other >= 60_000 && (
            <Note label="Breaks this shift">
              {formatDuration(r.breaksMs)} in all.
            </Note>
          )}
        </Screen>
      );
    }
    case "long_shift":
      // Open 12–16h: a long event day or a forgotten clock-out. Clocking out is the usual case.
      return (
        <Screen
          tone="neutral"
          icon={<Clock aria-hidden className="size-7" />}
          title="Clock out now?"
          person={person}
          hoursLink={false}
          actions={
            <>
              <BigButton onClick={() => void run({ long: "clockOut" })}>
                {r.samePlace
                  ? "Yes, clock out"
                  : `Yes, clock out of ${r.openPlaceName}`}
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() => void run({ long: "newShift" })}
              >
                I forgot to clock out – start a new shift
              </BigButton>
            </>
          }
        >
          <p className="text-xl">
            You&apos;ve been clocked in
            {!r.samePlace && ` at the ${r.openPlaceName}`} since{" "}
            {formatTime(r.openSince)}
            {berlinDateKey(r.openSince) !== berlinDateKey(r.at) &&
              ` on ${dayAndDate(r.openSince)}`}{" "}
            ({formatDuration(r.at - r.openSince)}).
            {!r.samePlace && ` This sticker is the ${r.hereName}.`}
          </p>
          <p className="text-base opacity-80">
            Nothing changes until you press a button. If you forgot to clock
            out, start a new shift and tell your manager what time you left.
          </p>
        </Screen>
      );
    case "unchanged":
      return (
        <Screen
          tone="neutral"
          icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
          title={
            r.why === "already_saved" ? "Already saved" : "Nothing changed"
          }
          person={person}
          recorded={r.why === "already_saved"}
        >
          <p className="text-xl">
            {r.why === "already_saved"
              ? "Your tap had already gone through, so nothing was recorded twice."
              : "Your shift was already changed (for example by your manager), so nothing was recorded."}
          </p>
          <p className="text-xl">
            {r.clockedInSince !== undefined
              ? `You're clocked in${r.placeName ? ` at the ${r.placeName}` : ""} since ${formatTime(r.clockedInSince)}.`
              : "You're clocked out."}
            {r.onBreakSince !== undefined &&
              ` You're on a break since ${formatTime(r.onBreakSince)}.`}
          </p>
          {r.why === "changed" && (
            <p className="text-lg opacity-80">
              Tap the sticker again if you want to clock in or out.
            </p>
          )}
        </Screen>
      );
    case "other_place":
      return (
        <Screen
          tone="neutral"
          icon={<MapPin aria-hidden className="size-7" />}
          title={`Still clocked in at ${r.openPlaceName}`}
          person={person}
          hoursLink={false}
          actions={
            <>
              <BigButton onClick={() => void run({ otherPlace: "switch" })}>
                Clock out of {r.openPlaceName} and clock in here
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() => void run({ otherPlace: "clockOut" })}
              >
                Just clock out of {r.openPlaceName}
              </BigButton>
            </>
          }
        >
          <p className="text-xl">
            You clocked in at the {r.openPlaceName} at {formatTime(r.openSince)}
            {berlinDateKey(r.openSince) !== berlinDateKey(r.at) &&
              ` on ${dayAndDate(r.openSince)}`}{" "}
            and didn&apos;t clock out. This sticker is the {r.hereName}.
          </p>
          <p className="text-base opacity-80">
            Nothing changes until you press a button. If you left the{" "}
            {r.openPlaceName} earlier, tell your manager what time.
          </p>
        </Screen>
      );
    case "confirm": {
      // Most often the phone read the chip twice, so "leave it as it is" is the big button.
      const clockingOut = r.wouldClock === "out";
      if (r.wouldClock === "end_break")
        return (
          <Screen
            tone="neutral"
            icon={<CircleAlert aria-hidden className="size-7" />}
            title="End break already?"
            person={person}
            hoursLink={false}
            actions={
              <>
                <BigButton onClick={() => keep(true, true)}>
                  No, stay on break
                </BigButton>
                <BigButton
                  variant="outline"
                  onClick={() => void run({ act: "endBreak" })}
                >
                  Yes, end my break
                </BigButton>
              </>
            }
          >
            <p className="text-xl">
              Your break started{" "}
              {r.minutesAgo < 1
                ? "less than a minute ago"
                : r.minutesAgo === 1
                  ? "1 minute ago"
                  : `${r.minutesAgo} minutes ago`}
              , at {formatTime(r.lastEventAt)}.
            </p>
          </Screen>
        );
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
          title={clockingOut ? "Clock out already?" : "Clock in again?"}
          person={person}
          hoursLink={false}
          actions={
            <>
              <BigButton onClick={() => keep(clockingOut)}>
                {clockingOut ? "No, stay clocked in" : "No, stay clocked out"}
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() =>
                  void run(clockingOut ? { act: "clockOut" } : { confirm: true })
                }
              >
                {clockingOut ? "Yes, clock out now" : "Yes, clock in again"}
              </BigButton>
            </>
          }
        >
          <p className="text-xl">
            You clocked {clockingOut ? "in" : "out"} {ago}, at{" "}
            {formatTime(r.lastEventAt)}
            {r.lastPlaceName && ` (${r.lastPlaceName})`}.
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

type ClockedOutResult = Extract<TapResult, { status: "clocked_out" }>;

/**
 * "Clocked out" receipt. The big number is the paid time (breaks off). A shift of over 6 hours
 * with no break tapped asks "Break taken?" (None · 15 · 30 · 45 min); the answer is saved with
 * `declareBreak` (only within a few minutes, own shift) and the numbers update.
 */
function ClockedOut({ r, person }: { r: ClockedOutResult; person?: string }) {
  const declare = useMutation(api.shifts.declareBreak);
  const [answer, setAnswer] = useState<{
    minutes: number;
    netMs: number;
    breakMs: number;
    legalMs: number;
    dayTotalMs: number;
  } | null>(null);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const netMs = answer?.netMs ?? r.netMs;
  const breakMs = answer?.breakMs ?? r.breakMs;
  const legalMs = answer?.legalMs ?? r.legalMs;
  const dayTotalMs = answer?.dayTotalMs ?? r.dayTotalMs;
  // A night shift belongs to the day it started (rule 3): don't call that day "today".
  const startDay = dayWords(r.clockIn, r.at);

  async function pick(min: number) {
    setSaving(min);
    setError(null);
    try {
      const res = await declare({ shiftId: r.shiftId, minutes: min });
      setAnswer({ minutes: min, ...res });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  }

  const breakWords = [
    r.tappedBreakMs > 0 ? `tapped ${formatDuration(r.tappedBreakMs)}` : null,
    answer && answer.minutes > 0 ? `you said ${answer.minutes} min` : null,
    legalMs > 0 ? `legal minimum ${minutes(legalMs)} min` : null,
  ].filter(Boolean);

  return (
    <Screen
      tone="out"
      icon={<LogOut aria-hidden className="size-7" />}
      title="Clocked out"
      // When leaving, the number people want is how long they worked (paid: breaks off).
      hero={formatDuration(netMs)}
      heroLabel={breakMs > 0 ? "Worked (breaks off)" : "Worked"}
      person={person}
      recorded
      // Place = the shift's own place, so "I was still in at the Hotel" is easy to spot.
      facts={[
        ["In", formatTime(r.clockIn)],
        ["Out", formatTime(r.at)],
        ["Place", r.locationName],
      ]}
    >
      <p className="label-mono text-sm opacity-80">
        {dayAndDate(r.at)}
        {r.stickerName && ` · tapped out at the ${r.stickerName}`}
      </p>
      {r.askBreak && (
        <section
          aria-labelledby="break-taken"
          className="flex flex-col gap-3 border-l-4 border-current pl-4"
        >
          <h2 id="break-taken" className="label-mono text-sm font-bold">
            Break taken?
          </h2>
          <p className="text-lg">
            You worked over 6 hours and didn&apos;t tap a break. How long was
            your break in all?
          </p>
          <div className="grid grid-cols-4 gap-2">
            {DECLARE_CHOICES.map((min) => (
              <button
                key={min}
                type="button"
                aria-pressed={answer?.minutes === min}
                disabled={saving !== null}
                onClick={() => void pick(min)}
                className="h-14 border-2 border-current text-lg font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current aria-pressed:bg-background aria-pressed:text-foreground disabled:opacity-60"
              >
                {min === 0 ? "None" : `${min}`}
                {min > 0 && <span className="sr-only"> minutes</span>}
              </button>
            ))}
          </div>
          <p className="label-mono text-xs opacity-80" aria-live="polite">
            {saving !== null
              ? "Saving…"
              : answer
                ? `Saved: ${answer.minutes === 0 ? "no break" : `${answer.minutes} min`}. You can change it for 10 minutes.`
                : "Minutes · over 6 hours the law needs a 30-min break; what's missing is taken off"}
          </p>
          {error && (
            <p role="alert" className="text-base font-semibold">
              {error}
            </p>
          )}
        </section>
      )}
      {breakMs > 0 && (
        <Note label="Breaks">
          {formatDuration(breakMs)} not paid ({breakWords.join(", ")}).
          {r.endedBreakAt !== undefined &&
            " You were on a break: it ended when you clocked out."}
        </Note>
      )}
      {/* Over the daily limit: never cut, but flagged for the manager. */}
      {dayTotalMs > DAILY_LIMIT_MS ? (
        <Note label="Over 10 hours">
          You worked {formatDuration(dayTotalMs)} {startDay}, over the 10-hour
          limit. Your manager will check it.
        </Note>
      ) : (
        dayTotalMs > netMs + 60_000 && (
          <Note
            label={startDay === "today" ? "Today in total" : `In total ${startDay}`}
          >
            {formatDuration(dayTotalMs)}
          </Note>
        )
      )}
      {/* Clocked in over a planned break? Maybe they forgot to clock out at the break. */}
      {r.plannedBreak && (
        <Note label="Planned break">
          Your schedule had a break from {formatTime(r.plannedBreak.from)} to{" "}
          {formatTime(r.plannedBreak.to)}. If you left during it, tell your
          manager what time. To start your next shift, tap the sticker again.
        </Note>
      )}
      <AllDone />
    </Screen>
  );
}

/**
 * The waiting screen. /tap also shows it while the sign-in is checked (RoleGate's `loading`),
 * so there's one waiting screen from opening the link to the result.
 */
export function TapWaiting({ slow = false }: { slow?: boolean }) {
  return (
    <Screen
      tone="neutral"
      icon={<Clock aria-hidden className="size-7 animate-pulse" />}
      title={slow ? "Still trying…" : "One moment…"}
      hoursLink={false}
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

// A short ruled note under the facts: label in mono capitals, then one sentence.
function Note({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p role="note" className="border-l-4 border-current pl-4 text-lg">
      <span className="label-mono block text-sm font-bold">{label}</span>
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
  recorded = false,
  children,
}: {
  tone: keyof typeof TONES;
  icon: ReactNode;
  title: string;
  hero?: string; // the big number: the recorded time, or hours worked
  heroLabel?: string; // small label above the big number, e.g. "Worked"
  person?: string; // whose account this is, e.g. "Wendy Worker"
  facts?: [label: string, value: string | undefined][];
  actions?: ReactNode; // main buttons (bottom, thumb zone)
  hoursLink?: boolean;
  recorded?: boolean; // true when this screen shows a tap that was saved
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
            <Stamp>{icon}</Stamp>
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
        {/* Shared or borrowed phone: say whose account it is and what to do. */}
        {person && (
          // Left-aligned like the rest of the receipt (audit #8).
          <div className="flex flex-col items-start gap-0 text-left text-sm opacity-80">
            <p>
              {recorded
                ? `Not you? This was recorded for ${person}. Sign out, then tell your manager.`
                : "Not you? Sign out. Nothing was recorded."}
            </p>
            <SignOutButton>
              <button
                type="button"
                className="label-mono inline-flex h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-current"
              >
                Sign out
              </button>
            </SignOutButton>
          </div>
        )}
      </div>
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
      // Long labels ("Clock out of Hotel and clock in here") may take two lines: left-aligned,
      // like the receipt above, so the wrap reads as intended (audit #8).
      className={`h-auto min-h-14 w-full justify-start rounded-none px-4 py-3 text-left text-xl leading-snug font-semibold whitespace-normal ${variant === "outline" ? "border-2 border-current" : ""}`}
    >
      {children}
    </Button>
  );
}

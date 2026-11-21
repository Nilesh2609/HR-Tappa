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
import type { Id } from "@/convex/_generated/dataModel";
import { parseTimeInput } from "@/lib/timeInput";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { Button } from "@/components/ui/button";
import { useT, type T } from "@/components/LanguageProvider";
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
  const t = useT();
  const bold = { b: (c: ReactNode) => <strong>{c}</strong> };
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
        title={t("Tap the sticker")}
      >
        <p className="text-xl">
          {t("Hold your phone to the sticker at the entrance to clock in or out.")}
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
        title={t("No internet")}
        actions={<BigButton onClick={retry}>{t("Try again")}</BigButton>}
      >
        <p className="text-xl">
          {t.rich(
            "Your tap was <b>not</b> saved. Move to Wi-Fi or mobile data and tap again.",
            bold,
          )}
        </p>
      </Screen>
    );
  }

  if (state.kind === "no_answer") {
    return (
      <Screen
        tone="neutral"
        icon={<WifiOff aria-hidden className="size-7" />}
        title={t("No connection")}
        actions={<BigButton onClick={retry}>{t("Try again")}</BigButton>}
      >
        <p className="text-xl">
          {t.rich(
            "We couldn't reach the server, so your tap was probably <b>not</b> saved. Move to Wi-Fi or mobile data and press Try again.",
            bold,
          )}
        </p>
        <p className="text-lg opacity-80">
          {t("If it did go through, Try again won't record it twice.")}
        </p>
      </Screen>
    );
  }

  if (state.kind === "error") {
    return (
      <Screen
        tone="neutral"
        icon={<CircleAlert aria-hidden className="size-7" />}
        title={t("That didn't work")}
        person={person}
        actions={<BigButton onClick={retry}>{t("Try again")}</BigButton>}
      >
        <p className="text-xl">{t.message(state.message)}</p>
        <p className="text-lg opacity-80">{t("Nothing was recorded.")}</p>
      </Screen>
    );
  }

  if (state.kind === "kept") {
    return (
      <Screen
        tone="neutral"
        icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
        title={t("Nothing changed")}
        person={person}
      >
        <p className="text-xl">
          {state.onBreak
            ? t("You're still on your break.")
            : state.clockedIn
              ? t("You're still clocked in.")
              : t("You're still clocked out.")}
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
          title={t("Clocked in")}
          hero={formatTime(r.at)}
          person={person}
          recorded
          facts={[
            [t("Place"), r.locationName],
            [t("Date"), formatDate(r.at)], // no weekday: it would wrap at 360px
          ]}
        >
          {r.closedElsewhere && (
            <Note
              label={t("Clocked out of {place}", {
                place: r.closedElsewhere.locationName,
              })}
            >
              {t(
                "Clocked out of {place} at {time} (in since {since}). If you left earlier, tell your manager what time.",
                {
                  place: r.closedElsewhere.locationName,
                  time: formatTime(r.at),
                  since: formatTime(r.closedElsewhere.clockIn),
                },
              )}
            </Note>
          )}
          {forgot !== undefined && (
            <Note label={t("Not clocked out last time")}>
              {t(
                "You clocked in on {day} at {time} and didn't clock out. Tell your manager what time you left.",
                { day: dayAndDate(forgot, t), time: formatTime(forgot) },
              )}
            </Note>
          )}
          {r.latePlanStart !== undefined && r.shiftId !== undefined && (
            <StartedEarlier shiftId={r.shiftId} planStart={r.latePlanStart} />
          )}
          {/* Second shift the same day (split day): how much is left before the 10h limit. */}
          {r.earlierTodayMs > 0 && (
            <Note label={t("10-hour limit")}>
              {dailyLimitNote(r.earlierTodayMs, undefined, t)}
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
          title={t("Break or clock out?")}
          hero={formatDuration(r.workedMs)}
          heroLabel={t("Worked so far")}
          person={person}
          hoursLink={false}
          facts={[
            [t("In"), formatTime(r.clockIn)],
            [t("Place"), r.placeName],
          ]}
          actions={
            <>
              <BigButton onClick={() => void run({ act: "startBreak" })}>
                <Coffee aria-hidden className="mr-3 size-6 shrink-0" />
                {t("Start break")}
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() => void run({ act: "clockOut" })}
              >
                <LogOut aria-hidden className="mr-3 size-6 shrink-0" />
                {t("Clock out")}
              </BigButton>
            </>
          }
        >
          <p className="text-lg opacity-80">
            {t(
              "Nothing changes until you press a button. Breaks are not paid working time.",
            )}
          </p>
        </Screen>
      );
    case "break_started":
      return (
        <Screen
          tone="out"
          icon={<Coffee aria-hidden className="size-7" />}
          title={t("On break")}
          hero={formatTime(r.at)}
          heroLabel={t("Break started")}
          person={person}
          recorded
          facts={[
            [t("In since"), formatTime(r.clockIn)],
            [t("Place"), r.placeName],
          ]}
        >
          <Note label={t("Back to work")}>
            {t(
              "Tap the sticker again when your break is over. Your break is not paid.",
            )}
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
          title={t("Break over")}
          hero={formatDuration(r.at - r.breakStart)}
          heroLabel={t("Break")}
          person={person}
          recorded
          facts={[
            [t("From"), formatTime(r.breakStart)],
            [t("To"), formatTime(r.at)],
            [t("Place"), r.placeName],
          ]}
          actions={
            <BigButton
              variant="outline"
              onClick={() => void run({ act: "clockOut" }, { fresh: true })}
            >
              <LogOut aria-hidden className="mr-3 size-6 shrink-0" />
              {t("Clock out instead")}
            </BigButton>
          }
        >
          <p className="text-xl">{t("You're back at work.")}</p>
          {other >= 60_000 && (
            <Note label={t("Breaks this shift")}>
              {t("{duration} in all.", { duration: formatDuration(r.breaksMs) })}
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
          title={t("Clock out now?")}
          person={person}
          hoursLink={false}
          actions={
            <>
              <BigButton onClick={() => void run({ long: "clockOut" })}>
                {r.samePlace
                  ? t("Yes, clock out")
                  : t("Yes, clock out of {place}", { place: r.openPlaceName })}
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() => void run({ long: "newShift" })}
              >
                {t("I forgot to clock out – start a new shift")}
              </BigButton>
            </>
          }
        >
          <p className="text-xl">
            {longShiftSentence(t, r, berlinDateKey(r.openSince) !== berlinDateKey(r.at))}
          </p>
          <p className="text-base opacity-80">
            {t(
              "Nothing changes until you press a button. If you forgot to clock out, start a new shift and tell your manager what time you left.",
            )}
          </p>
        </Screen>
      );
    case "unchanged":
      return (
        <Screen
          tone="neutral"
          icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
          title={
            r.why === "already_saved" ? t("Already saved") : t("Nothing changed")
          }
          person={person}
          recorded={r.why === "already_saved"}
        >
          <p className="text-xl">
            {r.why === "already_saved"
              ? t("Your tap had already gone through, so nothing was recorded twice.")
              : t(
                  "Your shift was already changed (for example by your manager), so nothing was recorded.",
                )}
          </p>
          <p className="text-xl">
            {r.clockedInSince !== undefined
              ? r.placeName
                ? t("You're clocked in at the {place} since {time}.", {
                    place: r.placeName,
                    time: formatTime(r.clockedInSince),
                  })
                : t("You're clocked in since {time}.", {
                    time: formatTime(r.clockedInSince),
                  })
              : t("You're clocked out.")}
            {r.onBreakSince !== undefined &&
              ` ${t("You're on a break since {time}.", { time: formatTime(r.onBreakSince) })}`}
          </p>
          {r.why === "changed" && (
            <p className="text-lg opacity-80">
              {t("Tap the sticker again if you want to clock in or out.")}
            </p>
          )}
        </Screen>
      );
    case "other_place":
      return (
        <Screen
          tone="neutral"
          icon={<MapPin aria-hidden className="size-7" />}
          title={t("Still clocked in at {place}", { place: r.openPlaceName })}
          person={person}
          hoursLink={false}
          actions={
            <>
              <BigButton onClick={() => void run({ otherPlace: "switch" })}>
                {t("Clock out of {place} and clock in here", {
                  place: r.openPlaceName,
                })}
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() => void run({ otherPlace: "clockOut" })}
              >
                {t("Just clock out of {place}", { place: r.openPlaceName })}
              </BigButton>
            </>
          }
        >
          <p className="text-xl">
            {berlinDateKey(r.openSince) !== berlinDateKey(r.at)
              ? t(
                  "You clocked in at the {place} at {time} on {day} and didn't clock out. This sticker is the {here}.",
                  {
                    place: r.openPlaceName,
                    time: formatTime(r.openSince),
                    day: dayAndDate(r.openSince, t),
                    here: r.hereName,
                  },
                )
              : t(
                  "You clocked in at the {place} at {time} and didn't clock out. This sticker is the {here}.",
                  {
                    place: r.openPlaceName,
                    time: formatTime(r.openSince),
                    here: r.hereName,
                  },
                )}
          </p>
          <p className="text-base opacity-80">
            {t(
              "Nothing changes until you press a button. If you left the {place} earlier, tell your manager what time.",
              { place: r.openPlaceName },
            )}
          </p>
        </Screen>
      );
    case "confirm": {
      // Most often the phone read the chip twice, so "leave it as it is" is the big button.
      const clockingOut = r.wouldClock === "out";
      const ago =
        r.minutesAgo < 1
          ? t("less than a minute ago")
          : t.plural(r.minutesAgo, "{n} minute ago", "{n} minutes ago");
      if (r.wouldClock === "end_break")
        return (
          <Screen
            tone="neutral"
            icon={<CircleAlert aria-hidden className="size-7" />}
            title={t("End break already?")}
            person={person}
            hoursLink={false}
            actions={
              <>
                <BigButton onClick={() => keep(true, true)}>
                  {t("No, stay on break")}
                </BigButton>
                <BigButton
                  variant="outline"
                  onClick={() => void run({ act: "endBreak" })}
                >
                  {t("Yes, end my break")}
                </BigButton>
              </>
            }
          >
            <p className="text-xl">
              {t("Your break started {ago}, at {time}.", {
                ago,
                time: formatTime(r.lastEventAt),
              })}
            </p>
          </Screen>
        );
      const sentence = clockingOut
        ? r.lastPlaceName
          ? t("You clocked in {ago}, at {time} ({place}).", {
              ago,
              time: formatTime(r.lastEventAt),
              place: r.lastPlaceName,
            })
          : t("You clocked in {ago}, at {time}.", {
              ago,
              time: formatTime(r.lastEventAt),
            })
        : r.lastPlaceName
          ? t("You clocked out {ago}, at {time} ({place}).", {
              ago,
              time: formatTime(r.lastEventAt),
              place: r.lastPlaceName,
            })
          : t("You clocked out {ago}, at {time}.", {
              ago,
              time: formatTime(r.lastEventAt),
            });
      return (
        <Screen
          tone="neutral"
          icon={<CircleAlert aria-hidden className="size-7" />}
          title={clockingOut ? t("Clock out already?") : t("Clock in again?")}
          person={person}
          hoursLink={false}
          actions={
            <>
              <BigButton onClick={() => keep(clockingOut)}>
                {clockingOut
                  ? t("No, stay clocked in")
                  : t("No, stay clocked out")}
              </BigButton>
              <BigButton
                variant="outline"
                onClick={() =>
                  void run(clockingOut ? { act: "clockOut" } : { confirm: true })
                }
              >
                {clockingOut
                  ? t("Yes, clock out now")
                  : t("Yes, clock in again")}
              </BigButton>
            </>
          }
        >
          <p className="text-xl">{sentence}</p>
        </Screen>
      );
    }
    case "invalid_tag":
      return (
        <Screen
          tone="neutral"
          icon={<CircleAlert aria-hidden className="size-7" />}
          title={t("This sticker isn't working")}
        >
          <p className="text-xl">
            {t("Please tell your manager. Nothing was recorded.")}
          </p>
        </Screen>
      );
  }
}

type LongShiftResult = Extract<TapResult, { status: "long_shift" }>;

/** "You've been clocked in … since 08:00 (13h 5m)." as one whole sentence per case. */
function longShiftSentence(t: T, r: LongShiftResult, otherDay: boolean): string {
  const values = {
    time: formatTime(r.openSince),
    day: dayAndDate(r.openSince, t),
    duration: formatDuration(r.at - r.openSince),
    place: r.openPlaceName,
    here: r.hereName,
  };
  if (r.samePlace)
    return otherDay
      ? t("You've been clocked in since {time} on {day} ({duration}).", values)
      : t("You've been clocked in since {time} ({duration}).", values);
  return otherDay
    ? t(
        "You've been clocked in at the {place} since {time} on {day} ({duration}). This sticker is the {here}.",
        values,
      )
    : t(
        "You've been clocked in at the {place} since {time} ({duration}). This sticker is the {here}.",
        values,
      );
}

type ClockedOutResult = Extract<TapResult, { status: "clocked_out" }>;

/**
 * "Clocked out" receipt. The big number is the paid time (breaks off). A shift of over 6 hours
 * with no break tapped asks "Break taken?" (None · 15 · 30 · 45 min); the answer is saved with
 * `declareBreak` (only within a few minutes, own shift) and the numbers update.
 */
function ClockedOut({ r, person }: { r: ClockedOutResult; person?: string }) {
  const t = useT();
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
  const startDay = dayWords(r.clockIn, r.at, t);

  async function pick(min: number) {
    setSaving(min);
    setError(null);
    try {
      const res = await declare({ shiftId: r.shiftId, minutes: min });
      setAnswer({ minutes: min, ...res });
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setSaving(null);
    }
  }

  const breakWords = [
    r.tappedBreakMs > 0
      ? t("tapped {duration}", { duration: formatDuration(r.tappedBreakMs) })
      : null,
    answer && answer.minutes > 0
      ? t("you said {min} min", { min: answer.minutes })
      : null,
    legalMs > 0 ? t("legal minimum {min} min", { min: minutes(legalMs) }) : null,
  ].filter(Boolean);

  return (
    <Screen
      tone="out"
      icon={<LogOut aria-hidden className="size-7" />}
      title={t("Clocked out")}
      // When leaving, the number people want is how long they worked (paid: breaks off).
      hero={formatDuration(netMs)}
      heroLabel={breakMs > 0 ? t("Worked (breaks off)") : t("Worked")}
      person={person}
      recorded
      // Place = the shift's own place, so "I was still in at the Hotel" is easy to spot.
      facts={[
        [t("In"), formatTime(r.clockIn)],
        [t("Out"), formatTime(r.at)],
        [t("Place"), r.locationName],
      ]}
    >
      <p className="label-mono text-sm opacity-80">
        {dayAndDate(r.at, t)}
        {r.stickerName &&
          ` · ${t("tapped out at the {place}", { place: r.stickerName })}`}
      </p>
      {r.askBreak && (
        <section
          aria-labelledby="break-taken"
          className="flex flex-col gap-3 border-l-4 border-current pl-4"
        >
          <h2 id="break-taken" className="label-mono text-sm font-bold">
            {t("Break taken?")}
          </h2>
          <p className="text-lg">
            {t(
              "You worked over 6 hours and didn't tap a break. How long was your break in all?",
            )}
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
                {min === 0 ? t("None") : `${min}`}
                {min > 0 && <span className="sr-only"> {t("minutes")}</span>}
              </button>
            ))}
          </div>
          <p className="text-sm opacity-80" aria-live="polite">
            {saving !== null
              ? t("Saving…")
              : answer
                ? answer.minutes === 0
                  ? t("Saved: no break. You can change it for 10 minutes.")
                  : t("Saved: {min} min. You can change it for 10 minutes.", {
                      min: answer.minutes,
                    })
                : t(
                    "In minutes. Over 6 hours the law needs a 30-minute break; what's missing is taken off.",
                  )}
          </p>
          {error && (
            <p role="alert" className="text-base font-semibold">
              {error}
            </p>
          )}
        </section>
      )}
      {breakMs > 0 && (
        <Note label={t("Breaks")}>
          {t("{duration} not paid ({parts}).", {
            duration: formatDuration(breakMs),
            parts: breakWords.join(", "),
          })}
          {r.endedBreakAt !== undefined &&
            ` ${t("You were on a break: it ended when you clocked out.")}`}
        </Note>
      )}
      {/* Over the daily limit: never cut, but flagged for the manager. */}
      {dayTotalMs > DAILY_LIMIT_MS ? (
        <Note label={t("Over 10 hours")}>
          {t(
            "You worked {duration} {day}, over the 10-hour limit. Your manager will check it.",
            { duration: formatDuration(dayTotalMs), day: startDay },
          )}
        </Note>
      ) : (
        dayTotalMs > netMs + 60_000 && (
          <Note
            label={
              startDay === t("today")
                ? t("Today in total")
                : t("In total {day}", { day: startDay })
            }
          >
            {formatDuration(dayTotalMs)}
          </Note>
        )
      )}
      {/* Clocked in over a planned break? Maybe they forgot to clock out at the break. */}
      {r.plannedBreak && (
        <Note label={t("Planned break")}>
          {t(
            "Your schedule had a break from {from} to {to}. If you left during it, tell your manager what time. To start your next shift, tap the sticker again.",
            {
              from: formatTime(r.plannedBreak.from),
              to: formatTime(r.plannedBreak.to),
            },
          )}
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
  const t = useT();
  return (
    <Screen
      tone="neutral"
      icon={<Clock aria-hidden className="size-7 animate-pulse" />}
      title={slow ? t("Still trying…") : t("One moment…")}
      hoursLink={false}
    >
      {slow && (
        <p className="text-xl">
          {t("Stay here until you see Clocked in or Clocked out.")}
        </p>
      )}
    </Screen>
  );
}

/** "Fri 06.11.2026" */
function dayAndDate(ms: number, t: T) {
  return `${formatWeekday(ms, t.locale)} ${formatDate(ms)}`;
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

/**
 * "Did you start earlier?" (Nilesh 2026-11-20): shown on the clock-in receipt when the tap came
 * more than 15 min after a planned start here. One tap sends the planned start, or they type
 * another time. Nothing changes until an admin confirms it on the Dashboard (rule 1).
 */
export function StartedEarlier({
  shiftId,
  planStart,
  asked,
}: {
  shiftId: Id<"shifts">;
  planStart?: number;
  asked?: { at: number; approved?: boolean }; // already sent (reopened from My shifts)
}) {
  const t = useT();
  const claim = useMutation(api.shifts.claimStart);
  const [sent, setSent] = useState<number | null>(asked?.at ?? null);
  const [other, setOther] = useState(planStart === undefined);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(time: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await claim({ shiftId, time });
      setSent(res.at);
      setOther(false);
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  if (asked?.approved !== undefined)
    return (
      <div role="note" className="border-l-4 border-current pl-4 text-lg">
        <span className="label-mono block text-sm font-bold">{t("Started earlier?")}</span>
        {asked.approved
          ? t("Your manager confirmed your start at {time}.", { time: formatTime(asked.at) })
          : t("Your manager kept your tap-in time. Ask them if this is wrong.")}
      </div>
    );

  return (
    <div role="group" aria-label={t("Started earlier?")} className="flex flex-col gap-3 border-l-4 border-current pl-4 text-lg">
      <span className="label-mono block text-sm font-bold">{t("Started earlier?")}</span>
      {sent !== null ? (
        <p role="status">
          {t("Sent: you started at {time}. Your hours change once your manager confirms it.", {
            time: formatTime(sent),
          })}
        </p>
      ) : (
        <>
          <p>
            {planStart !== undefined
              ? t("You were planned from {time}. If you started earlier and forgot to tap, say when.", {
                  time: formatTime(planStart),
                })
              : t("If you started earlier and forgot to tap, say when.")}
          </p>
          {planStart !== undefined && !other && (
            <div className="flex flex-col items-start gap-1">
              <BigButton variant="outline" onClick={() => void send(formatTime(planStart))}>
                {t("I started at {time}", { time: formatTime(planStart) })}
              </BigButton>
              <button
                type="button"
                onClick={() => setOther(true)}
                className="label-mono inline-flex h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-current"
              >
                {t("Another time")}
              </button>
            </div>
          )}
          {other && (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const time = parseTimeInput(typed);
                if (time === null) setError(t("Type the time as HH:mm, e.g. 10:00."));
                else void send(time);
              }}
            >
              <label className="flex flex-col gap-1">
                <span className="label-mono text-sm">{t("I started at")}</span>
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="10:00"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  className="h-14 w-28 border-2 border-current bg-transparent px-3 text-xl font-semibold tabular-nums placeholder:opacity-50 focus-visible:outline-current"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="h-14 border-2 border-current px-4 text-xl font-semibold focus-visible:outline-current disabled:opacity-60"
              >
                {t("Send")}
              </button>
            </form>
          )}
          {error && (
            <p role="alert" className="text-base font-semibold">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** The quiet "you're finished" line under a result. */
function AllDone() {
  const t = useT();
  return (
    <p className="text-lg opacity-80">
      {t("All done. You can lock your phone.")}
    </p>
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
  onClose,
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
  onClose?: () => void; // opened again from My shifts: the bottom button closes it instead
  children?: ReactNode;
}) {
  const t = useT();
  const shownFacts = (facts ?? []).filter(([, v]) => v);
  return (
    <main
      className={`flex min-h-dvh flex-1 flex-col px-6 pt-6 pb-8 ${TONES[tone]}`}
    >
      <p className="label-mono mx-auto w-full max-w-md border-b border-current pb-2 text-sm">
        {/* Phones: just the name, so it stays on one line (Hallmark audit 2026-11-21). */}
        Hotel Rennschuh
        <span className="hidden sm:inline"> · {t("Shift management")}</span>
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
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="inline-flex h-14 w-full items-center justify-center border-2 border-current text-xl font-semibold focus-visible:outline-current"
          >
            {t("See my shifts")}
          </button>
        ) : hoursLink && (
          <Link
            href="/me"
            className="inline-flex h-14 w-full items-center justify-center border-2 border-current text-xl font-semibold focus-visible:outline-current"
          >
            {t("See my shifts")}
          </Link>
        )}
        {/* Shared or borrowed phone: say whose account it is and what to do. */}
        {person && (
          // Left-aligned like the rest of the receipt (audit #8).
          <div className="flex flex-col items-start gap-0 text-left text-sm opacity-80">
            <p>
              {recorded
                ? t("Not you? This was recorded for {person}. Sign out, then tell your manager.", { person })
                : t("Not you? Sign out. Nothing was recorded.")}
            </p>
            <SignOutButton>
              <button
                type="button"
                className="label-mono inline-flex h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-current"
              >
                {t("Sign out")}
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

/**
 * The clock-in receipt again, opened from My shifts (Nilesh 2026-11-20: the red screen was gone
 * once you left it). Same layout and words as the tap result; nothing is recorded by opening it.
 * Full screen over the page; "See my shifts" or Escape closes it.
 */
export function ShiftReceipt({
  clockIn,
  placeName,
  person,
  onBreakSince,
  onClose,
  startedEarlier,
}: {
  clockIn: number;
  placeName?: string;
  person?: string;
  onBreakSince?: number;
  onClose: () => void;
  // Late for a plan, or already asked: the same "Started earlier?" block as on the tap.
  startedEarlier?: {
    shiftId: Id<"shifts">;
    planStart?: number;
    asked?: { at: number; approved?: boolean };
  };
}) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={onBreakSince !== undefined ? t("On break") : t("Clocked in")}
      data-density="large"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto"
    >
      {onBreakSince !== undefined ? (
        <Screen
          tone="out"
          icon={<Coffee aria-hidden className="size-7" />}
          title={t("On break")}
          hero={formatTime(onBreakSince)}
          heroLabel={t("Break started")}
          person={person}
          recorded
          facts={[
            [t("In since"), formatTime(clockIn)],
            [t("Place"), placeName],
          ]}
          onClose={onClose}
        />
      ) : (
        <Screen
          tone="in"
          icon={<Check aria-hidden className="size-7" strokeWidth={3} />}
          title={t("Clocked in")}
          hero={formatTime(clockIn)}
          person={person}
          recorded
          facts={[
            [t("Place"), placeName],
            [t("Date"), formatDate(clockIn)],
          ]}
          onClose={onClose}
        >
          {startedEarlier && <StartedEarlier {...startedEarlier} />}
        </Screen>
      )}
    </div>
  );
}

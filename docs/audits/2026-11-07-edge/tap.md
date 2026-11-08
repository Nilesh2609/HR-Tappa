# Edge cases: CLOCKING (tap, /tap page, locations, how a tap shows in /me)

Branch read: claude/dazzling-gauss-u3x2ta (read-only). Files: convex/shifts.ts (tap 68-251, mine 267-303),
components/TapScreen.tsx, app/tap/page.tsx, components/RoleGate.tsx, convex/employees.ts (linkMe, me),
convex/locations.ts, convex/rota.ts (calendarFor 384-456, myCalendar 463), components/MyHoursView.tsx,
components/WorkerCalendar.tsx, lib/worktime.ts, lib/useNow.ts, proxy.ts, app/sign-in, app/not-registered.

## Findings

[BUG] [High] Tap — clocking OUT after a shift longer than 12h records a CLOCK-IN and a phantom shift (convex/shifts.ts:135-137, 230-250)
· `currentShift` is null once `now - open.clockIn > 12h`, so a worker who really worked 10:00–22:30 (event day; the
  10h-limit feature expects such days) taps out at 22:30 and gets "CLOCKED IN 22:30" plus "You didn't clock out on …".
  The real 12.5h shift stays open, counts 0h, sits in Needs attention. The new phantom shift B shows them as "In now"
  all night. Next morning's tap at 07:00 is < 12h after B, so it CLOCKS OUT B: a fake 22:30–07:00 (8h30) shift is
  recorded, it is under 10h so nothing flags it, and the worker is now clocked out at the start of their day.
  If the admin fixes only the flagged forgotten shift, the 8h30 phantom is paid/exported as worked time.
· Repro: clock in at a place; set the shift's clockIn to 12h05m ago (or wait); tap the same sticker → "Clocked in";
  tap again 9h later → "Clocked out · Worked 9h 0m".
· Fix: when the open shift is >12h but ≤16h (MAX_SHIFT) old and at this place (or any place), don't toggle silently:
  return a question status like `other_place` ("You've been clocked in since 10:00 (12h 30m). Clock out now?" /
  "I forgot to clock out – start a new shift"). Only the >16h case should auto-start a new shift.

[RISK] [High] /tap — the tap is re-sent when TapScreen mounts again for the same token (components/TapScreen.tsx:156-160, app/tap/page.tsx:11-18)
· The token comes from the server-rendered `searchParams` prop; the only guard is a per-instance `useRef`.
  `history.replaceState(…, "/tap")` (line 131) changes the address bar but not the prop / the Next router tree.
  Any remount re-runs `run({})` with the old token: (a) "See my hours" → /me → browser Back restores the cached
  /tap tree (segment `__PAGE__?{"t":…}`) and mounts a fresh TapScreen; (b) RoleGate hides children whenever
  `useConvexAuth().isLoading` flips (Clerk getToken/session refresh after the phone wakes) and shows them again.
  Within 2 min this shows the "Clock out already?" question; after 2 min it silently toggles (clocks the worker out
  right after clocking in, or back in after leaving).
· Repro (needs a run): tap → result → See my hours → wait 3 min → Back. Watch for a second "Clocked out".
· Fix: read the token from `window.location.search` on mount (after replaceState it is gone, so a restored /tap shows
  "Tap the sticker"), and/or record "sent" for this token+page load in sessionStorage before sending.

[RISK] [High] /tap — `?t=` stays in the address bar after offline / no answer / error, so a later reload sends a real tap at the wrong time (TapScreen.tsx:112-117, 131-137)
· URL is only cleaned on success. Typical: no signal at the door → "Your tap was not saved"; worker leaves; hours
  later at home the phone browser restores/reloads the discarded tab (or they reopen the browser) → the page
  auto-taps with server time = now → clocked in/out from home. Worker may never look at the screen.
· Repro: airplane mode, open /tap?t=…, see "No internet", close browser, re-enable data, reopen browser 3+ min later.
· Fix: `replaceState` to /tap (keep the token in component state) BEFORE the first send; "Try again" uses the
  in-memory token; a reload then shows "Tap the sticker" instead of sending.

[BUG] [Medium] /tap — "Try again" more than 2 minutes after a request that did reach the server toggles a second time (TapScreen.tsx:52-61, 117-119; shifts.ts:197-214)
· The code comment promises the double-tap question catches this, but the guard only covers 2 minutes. On "No
  connection" the worker walks to Wi-Fi and presses Try again after 3 min → the first tap (saved) is undone:
  clocked in then immediately clocked out (a 3-minute shift), or the reverse.
· Fix: send a client-made `tapId` (crypto.randomUUID) with the first try and reuse it on Try again; store it on the
  shift (`tapId` field, or a tiny `taps` table) and return the earlier result when it is seen again.

[BUG] [Medium] Tap — an answer to "Still clocked in at Hotel" can do the opposite of what was pressed (shifts.ts:143-189, then 197-250)
· If the situation changed before the answer arrives, `otherPlace` is ignored and the call falls through to a plain
  toggle. "Just clock out of Hotel" then CLOCKS IN here when: the earlier attempt actually succeeded and Try again
  comes >2 min later (lastChoice keeps `otherPlace`), an admin closed the Hotel shift meanwhile, or the Hotel shift
  crossed 12h while the question was on screen (then it even starts a new shift with "forgot to clock out").
· Fix: when `args.otherPlace` is set but the person is no longer clocked in at another place, return a neutral
  result ("You're already clocked out – nothing changed") instead of toggling.

[RISK] [Medium] Tap — a forgotten clock-out under 12h is recorded as one long shift (shifts.ts:136, 216-229)
· Split day: lunch 10:00–14:00 without tapping out, back at 18:00 → the tap clocks OUT a 10:00–18:00 (8h) shift and
  leaves them clocked out while starting work. The screen says "Clocked out · Worked 8h 0m"; if they tap again
  (confirm question) the inflated 8h stays unless reported. Toggle-only design, but the rota already knows the plan.
· Fix (later, ask first): when today's plans show a gap (planned 10–14 and 18–22) and the open shift started in the
  earlier block, ask "Clock out of the 10:00 shift and clock in now?" like `other_place`.

[BUG] [Low] Tap screen — clock-out after a night shift says "today" for the start date's total (TapScreen.tsx:300-309)
· dayTotalMs is for the Berlin start date (rule 3, correct), but the copy reads "You worked 10h 40m today" at 06:00
  the next morning. Fix: say "on Fri 06.11." when berlinDateKey(clockIn) ≠ berlinDateKey(at).

[BUG] [Low] Dashboard / tap — tapping in after an admin marked "Not coming today" leaves the absence in place (shifts.ts tap never touches plannedShifts.absence; app/admin/page.tsx:472-501)
· Today's schedule then shows "In now" and "Not coming · Sick · Maya" on the same row. Fix: show "Came in after all"
  (or hide the absence tag) when `tappedIn` is true; Undo stays.

[BUG] [Low] /me — "Next shift" and the calendar show plans an admin marked "Not coming" as normal shifts (convex/rota.ts:384-456 never returns `absence`)
· A worker sent home sick sees today's shift as their Next shift. Fix: return `absent: true` and label/skip it.

[RISK] [Low] /me — status uses the phone clock to split "current" vs "forgotten" (MyHoursView.tsx:52-53, lib/useNow.ts)
· A phone set 30+ min wrong can show "Clocked in since 06:00" while the server already treats the shift as forgotten
  (or the reverse) around the 12h mark; "so far" can read 0h 0m. Display-only. Fix: return server `now` with `mine`
  and use the offset, or accept.

[RISK] [Low] /tap — a sign-in token problem is shown as "No connection … probably not saved" (TapScreen.tsx:79, 135-136)
· `getToken()` returning null throws a plain Error, and a rejected JWT is not a ConvexError, so both land in
  `no_answer`. Try again repeats the same failure. Fix: map "No sign-in token"/auth errors to an "error" state with
  "Please sign in again" + Sign out.

[RISK] [Low] /me — `upcoming` uses Date.now() inside a cached query with take(12) (rota.ts:427-434)
· A /me tab kept open for ~2 weeks with no change to that person's plans can return 12 past plans → "No shifts
  planned yet". Fix: take(40), or pass a `since` day from the client.

[RISK] [Low] /not-registered `next` guard accepts "/\evil.example" (app/not-registered/page.tsx:22-25)
· Browsers treat `\` as `/`; it is only passed on as Clerk `redirect_url`, which Clerk checks against allowed
  origins, so likely harmless. Fix: also reject a leading "/\".

## Checked and OK
- Server time only: tap/switch/clockOut all use `Date.now()` in the mutation; HTTP path + 10 s abort means no late replay from the live client's queue.
- Two taps at once (double NFC read, two phones): Convex mutations are serializable; the second sees the first's write and gets `confirm` with the safe big "No" button.
- Double-tap guard ignores voided shifts and runs after the other-place check (different sticker is never a double read).
- 12h boundary is consistent: tap `<=` 12h current (shifts.ts:136), workedMs `<=` (worktime.ts:19), dashboard `>` (admin/page.tsx:83), MyHoursView `<=`, calendar `>`.
- Forgotten (>12h) open shifts count 0h in tap day totals, /me totals and "days worked".
- Rule 3: `shiftsOnDay` uses the Berlin start date; "switch" counts the just-closed shift in today's total; new shift not double-counted.
- DST: all thresholds are ms differences; dates via Intl `berlinDateKey`; no offset maths.
- Invalid / rotated token → `invalid_tag`, nothing written, URL cleaned; old sticker shows "isn't working". No code path deactivates a place, but the check exists.
- Deactivated mid-shift: requireEmployee blocks the tap, RoleGate redirects to /not-registered; open shift shows on Needs attention.
- Auth: tap, mine, myCalendar use requireEmployee and only the caller's own id; myCalendar validates dates and ≤ 42 days; tokens only via admin-only `locations.list`.
- Sign-in return: proxy.ts `auth.protect()` keeps redirect_url; RoleGate runs linkMe on a first deep link so the first tap counts; `linking` ref prevents double linkMe.
- Offline detected before sending ("not saved"); slow → "Still trying…"; 10 s → no_answer.
- Query sizes: every lookup is an index range for one employee (open index, by_employee_clockIn, by_employee_start); fine at 50 people.
- Stale + other place: a >12h shift elsewhere doesn't trigger the question; new shift + "forgot" note instead.

## Top 5
1. [High BUG] Tap-out after >12h becomes a clock-in → phantom overnight shift closed next morning as unflagged worked hours.
2. [High RISK] TapScreen remount (Back from /me, auth flicker) re-sends the tap from the stale `token` prop.
3. [High RISK] `?t=` kept after a failed tap → a later tab restore/reload clocks the worker in/out from home.
4. [Medium BUG] "Try again" >2 min after a request that got through toggles twice (needs an idempotency id).
5. [Medium BUG] "Just clock out of Hotel" can clock IN here when the situation changed before the answer.

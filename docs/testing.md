# Tests

Regression tests for the rules that must never break (CLAUDE.md §4) and for the edge-case
bugs fixed on 2026-11-07/08. They need no network, no Clerk and no Convex deployment.

## Run them

```bash
npm test            # once (about 2 seconds)
npm run test:watch  # re-runs while you edit
npm run check       # typegen + tsc + eslint + the tests
```

A red test means a rule or an earlier fix broke. Read the test's name: it says what must be
true, in plain words.

## How it works

- **vitest** runs the tests (`vitest.config.mts`, two projects):
  - `convex/**/*.test.ts` run the **real Convex functions** on **convex-test**, an
    in-memory copy of the Convex backend, in the `edge-runtime` environment
    (`@edge-runtime/vm`). Every test starts with an empty database.
  - `lib/**/*.test.ts` test plain helpers (time zones, 10-hour limit, Excel export) in Node.
- Sign-in is faked with convex-test's `withIdentity` (Clerk id as `subject`, email,
  `emailVerified`), the same fields `convex/lib/auth.ts` and `employees.linkMe` read.
- Time is frozen with `vi.useFakeTimers` / `vi.setSystemTime` (`setNow`, `advance` in
  `convex/test.helpers.ts`), so "server time" in a mutation is exactly what the test set.
  convex-test never lets a transaction's clock go back before the last write, so after many
  writes in the same frozen millisecond a time can be 1 ms later; `aboutNow()` allows for that.
- Tests run with `TZ=UTC`, so they can't pass just because the laptop is in Berlin.
- `convex/test.helpers.ts` and `*.test.ts` have two dots in their names: the Convex CLI
  skips such files, so tests are never deployed.

## What's covered

| File | What |
|---|---|
| `lib/time.test.ts` | Rule 2/3: Berlin dates and times; both clock changes of 2026 and 2027 (March hour doesn't exist, October hour happens twice, edits keep an untouched time's seconds and summer/winter time), night shifts across a change, weeks, months, date checks, relative words ("Next week", "3 months ago") |
| `lib/breaks.test.ts` | ArbZG §4: legal minimum edge cases (6h00/6h01/6h30/9h00/9h01/9h45), paid time never drops, tapped/declared/smoke breaks, open and clipped breaks, split-day gaps, "reaches 10h at" |
| `convex/breaks.test.ts` | Timesheet list returns breaks; rule 11 counts working time without breaks (and old gross checks still cover); admin edits of breaks (originals, history, validation, night shifts, stale dialog, removal snapshot, add with breaks, access); planned breaks (stored, choices, week/month/calendar, break shifts) |
| `lib/worktime.test.ts` | Rule 9/11: running vs forgotten shifts, day totals, the 10-hour note |
| `lib/timeInput.test.ts` | Typed times ("17", "1730", "5:30" → HH:mm; 24:00, 17:60 refused), 15-minute list, end hints (+1 day), "17:00–open" and "~" totals, quick picks per place |
| `lib/redirects.test.ts` | Renamed pages keep working: `/admin/hours` → `/admin/timesheet` and `/rota` → `/schedule` (permanent; Next passes the query through, checked in the browser with the screenshot harness) |
| `lib/export.test.ts` | Excel: totals by person (same names), removed/open shifts get no hours, `(+1)` nights, OVER 10H note, "Fix first" check, file names |
| `convex/lib/planTaps.test.ts` | "Not clocked in" matching: early taps, split days, forgotten morning, gap rule, nights |
| `convex/tap.test.ts` | Rule 1 (server time, no time argument), rule 8 (double tap), other place question + both answers, 12–16h question + both answers, over 16h, late answers → unchanged, `tapId` never records twice, planned-break note, rule 11 on clock-out; breaks: choose screen, Start break / end on the next tap, double tap on a break, clock-out ends a break, retries, late answers, other place; "Break taken?" window, choices, own shift only |
| `convex/access.test.ts` | Rules 4/5: **every public function** is listed with its level and refuses signed-out, unknown, deactivated callers and the wrong role (a new function fails the test until it's added); workers see only their own shifts/calendar, never notes; `linkMe`; own email change refused; omitted fields kept; internal set-up functions; `resetForPilot` gone; `localSeed` refuses on a cloud deployment |
| `convex/hours.test.ts` | Rule 6 (remove never deletes), rule 7 (originals, who/when/why, history), rule 10 (reason, order, 16h, future, overlap in minutes, one open shift), stale edits, October/March typed times, hours list (rule 3, filters, no clock dependence, row cap), rule 11 checks (confirm, changed total, running day, grows after confirm, old checks), night shifts typed on one date (22:00–06:00 = next day, 16h across midnight, future/overlap/reason, edit round-trip keeps seconds, October/March nights) |
| `convex/schedule.test.ts` | Planning rules (nights, 16h, no double booking, deactivated person/place, clock change), "Not coming" (handover/move clears, job/end keeps, shown on week/month/dashboard, hidden in the worker's calendar, came after all), today by the page's date (midnight), night no-shows, split days, status & note, open end (stored with its expected end, returned everywhere, still blocks overlaps, set/cleared by update), break shifts (two plans, same job, part overlap and clash refused with the part named, nothing saved then), booked rooms (Hotel only: set/change/clear, 0–999 whole numbers, date format, place without rooms refused, workers refused), deactivated people (deactivating deletes only plans from now on, worked shifts and past plans stay, reactivating restores none; week/month/today leave them and their plans out) |

## Known bugs (`it.fails`)

A test marked `it.fails` describes a real bug that isn't fixed yet; it turns red once the bug
is fixed, as a reminder to change it to a plain `it`.

- `convex/hours.test.ts` → `longDays` shows the oldest day of its 31-day window with only
  part of its shifts (wrong total; "Review day" can't confirm it).

## Not covered (and why)

- **Browser-only behaviour**: `/tap` not re-sending on remount, `?t=` cleared before sending,
  night wording on the receipt ("on <date>"), "Planned today" counting people, "Go to date"
  year check, the not-registered `next=` check (inline in `app/not-registered/page.tsx`).
  These need a browser; check them with the screenshot harness (`docs/screenshots.md`).
- **Clerk itself** (email codes, sessions) and the real Convex cloud.

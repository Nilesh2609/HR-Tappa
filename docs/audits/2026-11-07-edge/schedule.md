# Edge cases: Dashboard + Schedule (2026-11-07, branch claude/dazzling-gauss-u3x2ta)

Read: app/admin/page.tsx, convex/rota.ts, app/schedule/page.tsx, components/rota/{PlanDialog,NoteDialog,MonthView}.tsx,
lib/time.ts, convex/lib/auth.ts, components/WorkerCalendar.tsx (NextShift), relevant parts of convex/shifts.ts.
lib/time helpers were run with tsx for DST/year-end inputs.

## Findings

[BUG] [High] Dashboard / rota.today: the dashboard keeps showing **yesterday's** schedule after midnight (convex/rota.ts:280-281, app/admin/page.tsx:61)
- `today` takes the date from `Date.now()` inside a query. A Convex query only runs again when something it read changes, and its reads are: plans in the window around *yesterday* (12:00Z the day before to 12:00Z the day after), each yesterday-planned person's shifts in `[start-24h, end)`, and their employee rows. Today's morning taps fall outside all of these, so nothing triggers a re-run. The page's own clock (`useNow`) moves on, so the header says Sunday 08.11.2026 while "Today's schedule" and "Planned today" still list Saturday's plans.
- Worse: yesterday's no-shows stay in Needs attention as "Not clocked in … no tap during the whole shift", with times but no date. Today's late people never show up.
- Repro: leave the dashboard open on the reception PC overnight. At 07:00, nobody changes a plan in the today/tomorrow window. Someone planned for 06:30 doesn't come and no alert appears. A fresh page load may also get the cached result; that part needs a run to confirm.
- Fix: pass the date as an argument, `useQuery(api.rota.today, { date: berlinDateKey(now) })`, and validate it with `isDateKey` on the server. The query key then changes at midnight. As a quick extra guard, the page can drop rows where `r.date !== berlinDateKey(now)`.

[BUG] [High] Not coming / rota.update: the absence stays on the shift when it is handed to someone else or moved (convex/rota.ts:581-588)
- `update` patches the person, start, end and job but never `absence`.
- Repro: Leon is marked "Not coming · Sick" on the dashboard. A manager opens the Schedule, clicks Leon's shift and picks Noha ("To hand this shift over, pick someone else"). Today's schedule now shows **Noha · Not coming · Sick · Nilesh**. If Noha doesn't show either, `isLate` skips her (`!r.absence`, app/admin/page.tsx:99), so no alert appears. Moving the shift to another day carries the "Not coming" over too, so that day's no-show is also hidden.
- Fix: in `update`, clear `absence: undefined` when `employeeId` or `start` changes. The simplest version clears it on every update.

[BUG] [Medium] Schedule: "Not coming today" is invisible on the Schedule (convex/rota.ts:31-51 planRow/toRow have no `absence`)
- The admin marks Leon "Not coming" on the dashboard, then opens the Schedule to find cover. Leon's shift looks like any normal planned shift, with no flag unless his *status* was also changed. A manager, who never sees the dashboard, has no way of knowing the shift needs covering.
- Fix: return `absence` (the reason) in `week` and `month`. In `flagFor`, show it like the status flag ("NOT COMING · Sick").

[BUG] [Medium] Dashboard: a night-shift no-show disappears at midnight (convex/rota.ts:280-281)
- `today` only loads plans that *start* on today's Berlin date. Example: a 23:00–07:00 plan with nobody tapped in is flagged at 23:15. At 00:00 the plan belongs to "yesterday" and the alert drops out of Needs attention while the shift is still running. (This shows once the stale-cache bug above is fixed.)
- Fix: also load yesterday's plans whose `end > now` (`plansBetween(addDays(date,-1), date)` filtered by `p.date === date || p.end > Date.now()`, or decide this on the page with `now`).

[BUG] [Medium] Dashboard: "Not coming" and "In now" can show together (app/admin/page.tsx:470-505)
- Repro: Leon is marked Not coming (Sick), then turns up and taps in. Today's schedule shows the **In now** badge next to **Not coming** and "Not coming · Sick · Nilesh". Nothing clears the absence.
- Fix: hide the absence when `r.tappedIn` (or show "Came after all · Undo"). Server alternative: ignore `absence` in `isLate` only, and show it only while `!tappedIn`.

[RISK] [Medium] rota.today tappedIn: one tap is credited to two plans on a split day (convex/rota.ts:302-308)
- Any non-voided shift with `clockIn >= p.start - 2h` counts, even one that ended before the plan began. Example: plan A is 08:00–09:30 (Hotel breakfast) and plan B is 10:00–14:00 (Gasthaus). The 07:58 tap-in for A, clocked out at 09:31, also makes B "tapped in". If the person never comes back for B, no "Not clocked in" alert appears.
- Fix: count a shift for a plan only if `(s.clockOut === undefined || s.clockOut > p.start)` *and* `clockIn >= p.start - 2h`. That is the same condition the second branch already uses.

[RISK] [Low] rota.today tappedIn: a forgotten open shift from the morning counts as "tapped in" for the evening plan (convex/rota.ts:306-307)
- Someone tapped in at 07:55, forgot to tap out, and is planned again at 18:00. The open shift (`clockOut === undefined`, same date) marks the 18:00 plan as tapped in, and the Today's schedule row shows "In now". Partly covered by "Forgot to clock out" after 12h (19:55).
- Fix: none needed now. If the fix above is made, keep this case in mind.

[BUG] [Low] NoteDialog / setStatusAndNote: the last save overwrites the other field (components/rota/NoteDialog.tsx:68-79, convex/rota.ts:634-651)
- The form saves the status *and* the note from a snapshot taken when it opened. Admin A opens Leon's dialog. Manager B sets Leon to Sick. A then fixes a typo in the note and saves, which puts Leon back to Working without warning. That flips his future shifts back to normal on the Schedule and turns his no-shows back into urgent alerts.
- Fix: send only the fields that changed, or send `expectedStatus`/`expectedNote` and refuse with "Someone else just changed this" when they differ.

[BUG] [Low] Dashboard counts: "Planned today" and the per-place "N planned" count shifts, not people (app/admin/page.tsx:393, 445)
- A split day (Renn: Hotel 08–13, Gasthaus 18–22) counts twice in the top number. The Schedule was changed to unique-people counts (decision log), so the two screens disagree. Plans at a deactivated place are counted too, but not listed (`locations.list` returns active places only).
- Fix: `new Set(planned.map(r => r.employeeId)).size`, and filter rows to places in `places`.

[BUG] [Low] Dashboard Today's schedule: the "In now" badge goes on every row of that person (app/admin/page.tsx:470-473)
- The check matches the person, not the place or time. Someone clocked in at the Hotel at 09:00 also gets "In now" on their 18:00 Gasthaus row.
- Fix: also require `s.locationId === r.locationId`, or that the plan's time window has started.

[RISK] [Low] myCalendar upcoming: "Next shift" can say "No shifts planned yet" (convex/rota.ts:420-427, components/WorkerCalendar.tsx:54-60)
- `upcoming` holds the first 12 plans after `Date.now()-24h`, with "now" frozen when the query last ran. Its read set (`start > T-24h` for this person) does catch new plans. But if the cached result outlives 12 plans (a manager plans 4 weeks ahead, then changes nothing for about 2.5 weeks), every entry is in the past. `find(p.start > now)` then fails and the worker reads "No shifts planned yet" even though shifts are planned. The same staleness applies to the plan list too.
- Fix: pass `now` rounded to the hour (or today's date) as an argument so the key moves, or fall back to `planned` for the shown range.

[BUG] [Low] Worker calendar shows shifts marked "Not coming" (convex/rota.ts:430-454)
- `absence` isn't passed through. A shift marked "Swapped shift" or "Day off" still shows as the worker's **Next shift**.
- Fix: leave out plans with `absence`, or label them.

[BUG] [Low] Deactivated place: its plans can't be changed or handed over (convex/rota.ts:510-512)
- `update` re-runs `checkPlan` with the plan's own place. If the place is inactive, every edit fails with "That place doesn't exist any more", and the Schedule can't select that place anyway (`locations.names`). Its plans keep showing in worker calendars and in the "Planned today" count.
- Fix: on `update`, skip the place-active check (the place doesn't change), or remove the plans when a place is deactivated.

[RISK] [Low] PlanDialog: an archived job shows as an empty or raw-id select value (components/rota/PlanDialog.tsx:170-175, app/schedule/page.tsx:931)
- `jobs` passed to the dialog is active-only, but the plan's `jobId` can be an archived job. `jobItems` lacks it, so the select has no label. Saving still keeps it, which is fine. This can't happen today, because there is no archive UI since 2026-11-07.

[BUG] [Low] Go to date: typing the year sends the page to 1902–1920 (app/schedule/page.tsx:296-300, lib/time.ts:72-75)
- Chrome emits intermediate valid values while the year is typed ("0002-11-07", "0020-…"). `keyToUtcNoon` uses `Date.UTC(y,…)`, which maps years 0–99 to 1900+y. The page briefly jumps to 1902/1920 and the label reads "6,500 weeks ago". It is harmless once the year is complete.
- Fix: in `jumpTo`, ignore dates whose year is below 2000.

[RISK] [Low] Deactivated person: future plans in later weeks stay silently (app/schedule/page.tsx:62-129)
- "Remove their N shifts this week" only covers this week at this place. Plans in later weeks and at other places stay until someone visits each week (Month view does flag them "Deactivated").
- Fix: have `employees.update` (deactivate) offer to remove future plans, or make `removeMany` "all future plans of X".

## Checked and OK
- end <= start means the next day (`checkPlan`, rota.ts:514). end == start gives 24h and is refused by the 16h max (`>` allows exactly 16h). The preview matches the server.
- 16h max is measured in real UTC: Night 22:00–06:30 on 25.10.2026 = 9h30 (shown correctly), on 28.03.2027 = 7h30.
- Skipped hour (28.03.2027 02:30): `berlinToUtc` returns null and the user gets "That time doesn't exist…". Repeated hour (25.10.2026 02:30) resolves to the later one (01:30Z), the same in the browser and on the server.
- Overlap check across places: indexed by employee over all places, window `start-16h`, strict `<` (shifts that only touch are fine). Concurrent adds are serialised by Convex OCC.
- Week/month navigation: `weekDateKeys`/`addDays`/`monthRange` are pure UTC-noon calendar maths. Checked across year end (28.12.2026–03.01.2027) and Dec→Nov, Jan→Dec. DST has no effect.
- `month` span: a 6-week grid is 41 days, and the server allows ≤ 42.
- Week query only accepts a Monday (`days[0] !== weekStart` is refused).
- Auth: week, month, add, update, remove, removeMany and setStatusAndNote use `requirePlanner`. `today` and `setAbsence` use `requireAdmin`. `myCalendar` uses `requireEmployee` and returns only the caller's own data, with no notes or absence reasons.
- Deactivated people: they can't be chosen in PlanDialog (disabled), the server refuses them, they are left out of "Not clocked in", and they are tagged on the Schedule and in Month view.
- Status not Working: the shift is flagged from today on (`flagFor`, MonthView `flagOf`), and the dashboard shows a heads-up instead of an urgent alert.
- 15-min rule: uses strict `>` and the page clock (refreshed every 30 s), and clears live when they tap or a shift is added (the shifts index is in the read set).
- Early tap (up to 2h before) and the "came in 3h early, still in" case are both handled. Voided shifts are ignored.
- setAbsence: the reason is trimmed, 3–200 characters. Undo = no reason. A plan removed meanwhile gives a clear error.
- Save and plan another: keeps day/place/times and clears person and job. The Who list updates live (the just-saved person shows PLANNED). A double submit is blocked by `saving`.
- Who list: PLANNED (any place, this loaded week) > status > FREE. It shows no hints when the day is outside the loaded week.
- Unique-people counts on the Schedule (header, phone day heads, People footer, Month view).
- The person picker falls back to Everyone when the chosen person isn't on the new place's list.
- Notes: trimmed, max 500, never returned to workers.

## Top 5
1. rota.today uses `Date.now()` for the day, so an open dashboard shows yesterday's schedule and alerts after midnight (High). Pass the date as an argument.
2. `rota.update` keeps `absence` when the shift is handed over or moved, which hides the cover person's no-show (High).
3. "Not coming" isn't shown on the Schedule, so managers can't see that a shift needs cover (Medium).
4. A night-shift no-show alert vanishes at midnight (Medium).
5. A tap for a split day's first shift marks the second plan "tapped in" (RISK Medium). Also "Not coming" and "In now" can show together (Medium).

## Fix status (2026-11-08)
- Fixed: rota.today takes `date` from the page (rolls over at midnight); yesterday's night shifts stay listed today ("Yesterday 23:00–07:00");
  `update` clears "Not coming" when the person or start changes; "Not coming · reason" on Schedule week chips, phone list, Month view and
  in the plan dialog; tapped in + Not coming shows "Came after all … Clear" instead of both; tap matching moved to `convex/lib/planTaps.ts`
  (a shift must still be running at the planned start; an open shift from an earlier plan that ended ≥ 1h before doesn't count);
  "Planned today" / per-place counts = unique people at active places; In now badge only on the row it belongs to; Go to date ignores
  years < 2000; worker calendar leaves out "Not coming" shifts; `update` works on plans at a deactivated place; status & note dialog sends
  only the changed field.
- Not changed: myCalendar `upcoming` staleness, archived-job select label, deactivated person's later-week plans.

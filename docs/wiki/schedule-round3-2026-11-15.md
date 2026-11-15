# Schedule round 3: labels, Who note, Create new schedule (2026-11-15)

Nilesh's six requests after reviewing the Schedule (see the CLAUDE.md decision log, same date).

## Decisions
- **"Staff on" / "Rooms booked"**: the count is unique people planned that day (a split day = one).
  Phone header order "23 ROOMS ✎ · 2 STAFF ON" (number first reads faster than "ROOMS 23").
- **Who list names only**: the old per-option text (FREE / PLANNED 08:30–12:00 Hotel / Sick) made
  the dropdown hard to scan. Sorting is now A–Z (sorting free people first without saying why
  looked random). Nothing is lost: the note under the header repeats it for the chosen person.
- **Note data for any day**: the dialog used to show "free / planned" only for the loaded week.
  It now runs `rota.week` for the chosen day's week when that day is outside it.
- **Maroon main button** in the Plan dialog only (Nilesh's explicit exception). The header's
  "Create new schedule" stays black: two maroon buttons on one screen (plus the menu tab) would
  dilute the "means something" rule.
- **One dialog**: "Create new schedule" is `PlanDialog` in add mode with `choosePlace`; a `ShowAction`
  callback from the page decides whether the saved plan is on screen and builds "Show".

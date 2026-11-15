# Night shifts in Hours, deactivated people off the Schedule (2026-11-15)

Follow-ups to the 2026-11-15 test run and requests from Nilesh. Current rules: `CLAUDE.md`.

## Night shift typed on one date (Hours "Add / Edit worked shift")
- Found in the 2026-11-15 test run: 22:00–06:00 on one date showed a red error and asked to
  change the clock-out date; the Plan dialog already assumed the next day.
- **Decision:** one Date field (the start date, rule 3) + Clock-in | Clock-out. A shift is at
  most 16h, so a clock-out is always on the start date or the next one: one date is enough.
- **Server too** (`berlinEndToUtc`, `lib/time.ts`): the clock-out is tried on the start date;
  if no moment there is after the clock-in, the next date is used. It compares UTC moments,
  not "HH:mm" strings, so 02:30 (summer) → 02:15 (winter) on the October night stays one
  date (45 minutes). `keep` (an untouched stored time) is checked on both dates, so editing a
  night shift round-trips with its seconds.
- Older pages that send the next date for the clock-out still work (the rule only moves a
  clock-out that isn't after the clock-in).
- Changed expectations: "12:00–12:00" and "12:00–11:00" on one date now fail with the 16-hour
  message instead of "after clock-in" (they are 24h / 23h shifts).

## Deactivated people (Schedule, dashboard)
- Before: a deactivated person stayed on the Schedule with a maroon DEACTIVATED tag and chips
  and a "Remove their N shifts this week" button (2026-11-07 UX audit).
- **Decision (Nilesh):** they disappear. The server filters `rota.week`, `rota.month` and
  `rota.today`, so every count (People, planned hours, Planned today, Not clocked in) follows.
- No ghost plans: `employees.setActive(false)` deletes their plans with `start >= now`.
  A plan that already started today, and past plans, stay in the table (hidden). Rule 6
  (`shifts`) is untouched; Hours/export show their worked hours as before.
- The dialog wording says "from now on", not "from today on": a plan that started earlier
  today is not removed, and the count (`employees.plannedFrom`, time from the page) matches
  what the server deletes.
- `rota.removeMany` had no other user and was removed with its test and access entry.

## Same day, more Schedule changes from Nilesh
- **Green / orange shift boxes**: green `#DCEFDF` = planned; orange `#FDBA74` fill + `#C2410C`
  border = needs re-planning, with "SICK · REPLAN" etc. on the box. The orange was chosen
  saturated on purpose: Training's tag is a pale peach (`#F8DFCC`) and Gasthaus a pale ochre
  (`#F3E4C8`); a pale orange would have looked like either. Training was left unchanged.
  Dashboard Today's schedule was not recoloured (a list with its own tags, not boxes).
- **Toolbar range in words** ("9 – 15 Nov 2026"), sans font. Intl en-GB short months; note
  that en-GB writes September as "Sept".
- **Header**: the explanation sentence went; "THIS WEEK · 9 – 15 Nov 2026" instead.
- **Summary sentence above the table removed**, including the one-person line with "Show
  everyone"; the Person picker's Everyone is the way back. Phones keep "Status and notes".
- **Rooms above People** in the week table and the phone day headers.
- Screenshots checked at 390px and 1440px (week Gasthaus, Hotel with Angie sick, Month,
  Hours night shift, Staff deactivate). Fix found: "+1 day" next to Clock-out made that label
  taller than Clock-in's, so the two time fields didn't line up (`leading-none`).

# Hours → Timesheet (2026-11-15)

Nilesh asked to rework the Hours page with the Schedule's patterns, starting with the name.

## Decisions
- Name **Timesheet** wherever users see it; route `/admin/timesheet`, permanent redirect from
  `/admin/hours` (query kept by Next; checked in the browser: `/admin/hours?from=2026-11-02&to=2026-11-08`
  landed on the Timesheet showing "LAST WEEK · 2 – 8 Nov 2026"). Code names (`shifts.*`,
  `HoursCards`, `downloadHoursXlsx`) stay: renaming them changes nothing users see.
- Excel: file `timesheet_…xlsx`; sheet names kept as **Shifts** / **Totals** (they describe the
  contents; accountants' habits with the file don't change).
- Export placement: header, outline button left of the maroon **Add worked shift** (the main
  action, maroon like Schedule's "Plan schedule"). On phones Add comes first, both full width.
  Not in the toolbar: export acts on the whole filtered view, like a page action.
- Custom range: a third segment **Custom** (Week | Month | Custom) that swaps DateNav for
  From / To `DateField`s, so the old "Custom dates" stays and the 3-month limit stays.
  Old presets map: This/Last week = Week + ‹, This/Last month = Month + ‹.
- Place filter: colour tags like the Plan dialog's picker (`PlaceFilter look="tags"`), keeping
  Nilesh's 2026-11-05 rule: no "All places" button, tap the chosen one again for all.
- Add worked shift dialog's own submit stays black: the maroon main-button exception is only
  for the Plan dialog (not widened without asking).

## Lessons
- "Timesheet" made the phone tabs ~7px too wide at 360px; tab padding is now 6px below 400px.
- `label-mono` uppercases everything: a duration inside it needs `normal-case` ("55h 0m", not "55H 0M").

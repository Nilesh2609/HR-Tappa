# Plan a shift dialog: fields, break shift, open end (2026-11-15)

Nilesh asked for a clearer "Plan a shift" dialog: more evident place/day, Who and Day side by
side, modern date and time fields without new dependencies, per-place quick picks, a break
shift (two parts) and shifts whose end isn't fixed.

## Decisions
- **Open end = a flag, not a missing end.** `plannedShifts.openEnd` with `end` kept as the
  expected end. Every check (overlap, 16h, planTaps, planned break on clock-out, "no tap during
  the whole shift") keeps working; only the display changes ("17:00–open", totals "~").
- **Break shift = two plans in one mutation** (`rota.add` with `second`), so a refused second
  part never leaves the first one saved. Errors are prefixed "First part:" / "Second part:" so
  the dialog puts them under the right part. Editing stays one plan.
- **Quick picks by place name** (`lib/quickPicks.ts`), like the place colours; a code change to
  edit them. A place flag in the database was not worth it for two lists.
- **TimeField list is an absolute popover inside the dialog**, not a portal: the dialog scrolls
  inside (max height) and is centred with a transform, so fixed positioning would be off. The
  list sits above the sticky footer (z-30) and may cover it while open.
- **Escape** in the time field closes the list only (`stopPropagation` + native
  `stopImmediatePropagation`); checked with the screenshot harness (dialog stays open).

## Left alone
- Hours Period From/To: a range filter where both typed dates must stay visible.
- DateNav "Go to date": already a hidden native picker behind an icon.
- Hours "Add worked shift" night shift typed as 22:00–06:00 on one date still asks to change the
  clock-out date (open since 2026-11-15 test run; the out-time list now shows durations only
  for later times on the same date).

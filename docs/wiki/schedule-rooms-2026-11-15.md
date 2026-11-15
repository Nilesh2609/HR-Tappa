# Schedule: People and Rooms row (2026-11-15)

- 2026-11-15: Nilesh asked for a per-day summary above the day names on the Schedule week view: people planned, and
  at the Hotel the booked rooms that night, typed in by admins/managers, to plan housekeeping and breakfast against it.
  He confirmed with a screenshot that it must be the **top rows of the week table**, directly above
  PERSON | MON … SUN | HOURS, in the day columns (not a footer, not above the controls).
- 2026-11-15: Hotel is identified by a flag (`locations.hasRooms`), not by name match, so renaming a place can't
  silently hide the rooms. Production needs a one-off `npx convex run setup:enableRooms '{"name":"Hotel"}' --prod`.
- 2026-11-15 lesson: the week table is `table-fixed`, where the **first row** decides the column widths. Once the summary
  row came first, the `w-36` / `w-20` on the day-name row stopped working; widths now live in a `<colgroup>`.
- 2026-11-15: checked with screenshots at 390, 1280 and 1440px: the inline rooms field (48–64px + 44px ✓) fits a
  day column at 1280px and the phone day header at 390px.

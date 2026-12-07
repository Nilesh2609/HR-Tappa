# Visual design critique, 2026-11-07

**Verdict.** The print-like Muster language is in place and the tap screen is the best screen in the app: one focal number, ruled facts, buttons where the thumb is.
The admin side is let down by inconsistency rather than by bad taste. There are three container styles (boxed card, left-ruled panel, plain ruled list), two label styles (mono caps and sentence case), two "Edit" button styles and status tags that change form between screens.
The biggest visible problems are a few awkward wraps and alignments (Schedule hours column, In now names, dashboard tags), phone pages that are too long (Hours cards, Schedule controls) and soft "app" details (blurred dialog backdrop, round icons, floating cards) that undercut the print feel.

Scope: visual design only. Wording, tap safety, counting and alert exits were covered by the UX audit (`docs/wiki/ux-audit-2026-11-07.md`) and are not repeated here.
Method: the local harness (`npm run screenshots`, default list + `scripts/screenshot-states.json`), phone 390px and laptop 1440px, plus reading `app/globals.css`, `components/ui/*` and the page files.
Harness note: on this branch the harness fails. Commit 7ae7086 removed the `LOCAL_AUTH_JWKS` provider from `convex/auth.config.ts`, which the harness needs. The shots were taken from a scratch copy that had the pre-7ae7086 `auth.config.ts`, so no tracked files were changed. The sign-in page shows the local stand-in, not the real Clerk form, so the Clerk form was not reviewed.
Full-page screenshots stretch the sidebar (it is `sticky h-dvh`, `components/admin/AdminShell.tsx:47`). This is a screenshot effect, not a bug.

Screenshots were removed on 7 Dec 2026 because they showed the real hotel name. Priority: P1 = visibly broken or confusing, fix soon. P2 = clear polish gain. P3 = nice to have. Effort: S < 1h, M = half a day, L = more.

---

## 1. Awkward wraps, clipping and alignment (fix first)

1. **Schedule: the Hours column wraps "44h / 0m" onto two lines** (`visual/02-schedule-week-laptop.png`, every row). The column is `w-16` (`app/schedule/page.tsx:688`), which is too narrow for "43h 15m". Fix: `whitespace-nowrap tabular-nums` on the cell (`:853`) and `w-20`. Or show "44h" when the minutes are 0. **P1 · S**
2. **Dashboard In now: names break onto two lines** ("Leon / Fischer") at 1440 and 390px, and the SINCE column starts at a different x on every row (`visual/01-dashboard-laptop.png`, lower part; `admin_admin_phone`). The name column is content-sized. Fix: a fixed 3-column grid `grid-cols-[minmax(10rem,1fr)_auto_auto]` with `whitespace-nowrap` on the name. **P1 · S**
3. **Dashboard Today's schedule: the status tags start wherever the name ends**, so IN NOW / NOT IN / NOT CLOCKED OUT form a ragged column (`visual/01-dashboard-laptop.png`, right panel; `app/admin/page.tsx:462-491`). Fix: put the tag in its own fixed column before the time (`grid-cols-[1fr_auto_auto]`), or under the job line. **P1 · S**
4. **Places & stickers: the two place columns don't line up.** The Hotel link wraps onto two lines and the Gasthaus link doesn't, so every button and paragraph below sits 24px lower on the right (`visual/08-places-stickers-laptop.png`; `app/admin/sticker/page.tsx:182`). Fix: let the link box always take two lines (`min-h-[4.5rem]`), or show the link on one line, truncated in the middle, with the full link in the copy action. **P2 · S**
5. **Phone Dashboard: action buttons sit outside the attention item's left rule.** The rule ends above the buttons, and the buttons start at the page edge (x=34) while the text starts at x=64 (`admin_admin_phone`, every Needs attention item). Fix: put the action row inside the ruled block (`pl-4`, same wrapper as the text), so each item is one unit. **P1 · S**
6. **Hours totals: the "Everyone" row breaks the grid.** Its rule and value end at about 680px, which matches neither column, while the person rows are in three columns (`visual/03-hours-laptop.png`). Fix: span the Everyone row across all columns (`col-span-full`, rule across the full width, value right-aligned to the last column), or give it its own line under the grid. **P2 · S**
7. **The Schedule summary line on phones has very loose line spacing** ("Gasthaus this week: … / planned · 261h 45m."): the second line sits about 34px lower (`admin_schedule_phone`). The inline "Status and notes" link is probably a 44px-tall inline-flex inside running text. Fix: put the link on its own line, or use `inline` with `py-3 -my-3` so the line height stays normal. **P2 · S**
8. **Tap screen: the primary button wraps** ("Clock out of Hotel and clock in / here") at 390px, and the footer text is centred while everything above it is left-aligned (`shots-states/worker_tap-other-place_phone.png`). Fix: a shorter label ("Switch to Gasthaus"), or allow two lines on purpose with `text-left`. Left-align the footer note to match the receipt layout. **P3 · S**
9. **Other-place chips in the week grid wrap** ("HOTEL 21:15– / 03:15", dashed, `visual/02-schedule-week-laptop.png`, Mandala Sat). Fix: the place as a 1-letter tinted prefix (as in the worker calendar: "H"), with the time on one line. **P2 · S**

## 2. One container language (the "floating card" problem)

10. **/me uses three different containers in its first screen**: a bordered card (status), a left-ruled filled panel (Next shift), centred grey text, then two more bordered cards (week/month) (`visual/05-my-hours-phone.png`; `components/MyHoursView.tsx:153-245`). Section 8 says to separate with lines, not floating cards. Fix: one ruled receipt like the tap screen. Status as a full-width band (maroon when In, a paper band with an ink rule when Out), then Next shift / This week / This month as ruled rows or a 2-up ruled strip like the dashboard numbers. Drop `Card` here. **P1 · M**
11. **The Hours Totals panel is the only boxed card on the admin side** (`visual/03-hours-laptop.png`; `app/admin/hours/page.tsx:349`, `border border-foreground bg-card p-4`). Fix: the same treatment as the dashboard numbers strip: a rule above and below, no side borders, no panel fill. **P2 · S**
12. **Dialog backdrop is blurred** (`components/ui/dialog.tsx:34`, `backdrop-blur-xs`). A blur is a soft glass effect and clashes with "no shadows, no gradients". It also makes the page behind the dialog unreadable for reference (e.g. checking the schedule while planning). Fix: remove the blur and use `bg-foreground/20` or a flat paper scrim. **P2 · S**
13. **Round icons in a square world**: the `Clock` / `CheckCircle2` circle in the /me status (`components/MyHoursView.tsx:155-160`), while the tap screen uses a square stamp. Fix: reuse the tap screen's square stamp (`components/TapScreen.tsx`) so both "status" moments look the same. **P2 · S**
14. **Dialog footers are a grey filled band**, the only filled band apart from the brand (`visual/10-add-person-dialog-laptop.png`). Fix: paper background with a top `border-foreground` rule. It still stays sticky. **P3 · S**

## 3. Typography: two label systems, too many sizes

15. **Labels switch between mono caps and sentence case.** Filters on pages use mono caps (SEARCH, WORKS AT, PERIOD), while every dialog uses sentence-case medium labels ("Who", "Job for this shift", "Name"), as do the sticker page ("Name of the place") and the /me totals ("This week") (`visual/10-add-person-dialog-laptop.png` vs `visual/07-staff-laptop.png`). Fix: decide once. Recommended: `Label` (`components/ui/label.tsx`) renders `label-mono text-xs` everywhere, which matches section 8 ("mono capitals for labels"). **P1 · S**
16. **Name weight changes per screen**: bold 18px on the dashboard, medium 16px on the Schedule, regular 15px in the Staff and Hours tables, regular 18px on Hours phone cards. Section 8 says names are Geist bold. Fix: one `.person-name` style (e.g. `font-semibold`) in tables and `font-bold` in lists and cards, and nowhere regular. **P2 · S**
17. **The size scale is wider than it needs to be.** There are 12 distinct sizes in use, including one-offs `text-[0.6rem]`, `text-[0.7rem]`, `text-[0.8rem]`, `text-[0.8125rem]`, `text-[4.5rem]` and `text-[6.5rem]` (grep across `app/` and `components/`). `text-[0.6rem]` (9.6px) is below a readable size. Fix: limit to xs / sm / base / xl / 3xl, plus one display size for the tap number. Map the badge to `text-xs`, and remove `[0.6rem]` (calendar letters) by making the calendar cells taller. **P2 · M**
18. **Mono is used for too much text.** Job names under every person on the Schedule, the per-row "STATUS & NOTE" under every name, the place in the Hours table, the day header and the "N PEOPLE" count all use it. In the week grid, half the text on screen is spaced capitals, so nothing stands out (`visual/02-schedule-week-laptop.png`). Fix: keep mono for column heads, dates and section labels. Jobs and places in rows go back to sans `text-sm text-muted-foreground`. Hide "Status & note" until row hover/focus, or replace it with the pencil icon alone (with an aria-label). **P2 · S**
19. **Page titles vs dialog titles**: the h1 is `text-3xl`, the dialog title is `text-xl` (`dialog.tsx:127`), and section h2s are also `text-xl`. A dialog looks the same rank as a section heading. Fix: dialog title `text-2xl`. **P3 · S**
20. **The /me title block is inconsistent with admin pages**: "HI SABRINA" mono eyebrow + h1, without the `PageHeader` rule, and no rule under "My hours" while admin pages have one (`visual/05-my-hours-phone.png`). Fix: reuse `PageHeader` (title "My hours", description = status sentence). **P3 · S**

## 4. Colour discipline

21. **The green "WORKING" tag on every row is noise** (`visual/07-staff-laptop.png`; `shots-states/manager_schedule-status-list_phone.png`). Nine identical green tags hide the one red SICK. The default state should be quiet. Fix: show Working as plain muted text (or no tag), and use colour only for exceptions (Sick, Vacation, Training, Day off). This keeps the "word on every status" rule. **P1 · S**
22. **Maroon is used on hover where nothing is urgent.** The sign-out icon hover is `hover:text-brand` (`components/admin/AdminShell.tsx:103,127`), and the sidebar/tab active state is a full maroon block (allowed by section 8, but it is the biggest maroon area on every admin page, bigger than the urgent items). Fix: sign-out hover in ink. Consider an ink active tab with a 4px maroon left bar, so maroon stays rarer than the alerts it should flag. Nilesh decides, because section 8 lists "the current menu tab". **P2 · S**
23. **The URGENT tag sits on the Needs attention heading** even though two of the five items are grey heads-ups (`visual/01-dashboard-laptop.png`). The tag repeats what the maroon number and rules already say. Fix: remove the heading tag, or move the heads-ups to their own "Heads-up" sub-list under a grey rule. **P2 · S**
24. **Status words are styled three different ways.** "Still clocked in" is a black filled tag on Hours, plain mono text in the export dialog and part of a sentence elsewhere. "Forgot to clock out" is a maroon tag on Hours and a mono eyebrow on the dashboard (`visual/03-hours-laptop.png`, `shots-states/admin_hours-export-check_laptop.png`). Fix: one `StateTag` component (black = live state, maroon = needs action, outline = info) used on every screen. **P2 · M**
25. **Places are colour-coded on Staff and the calendar but plain mono on Hours, the Schedule header and the sticker page** (`visual/03-hours-laptop.png` PLACE column, `visual/08-places-stickers-laptop.png` headings). Fix: use `PlaceTags` in the Hours place column and next to each place heading on Places & stickers. The colour-tag exception exists so places can be told apart, and that matters most on Hours. **P2 · S**
26. **The tint palette is close to pastel/SaaS** (mint, sky, peach) against the warm paper. Fix: shift the tints slightly towards the paper (lower chroma, warmer: e.g. Working `#E3E8D8`, Hotel `#DCE6E1`) so they read as printed spot colours. Keep the dark text. **P3 · S**
27. **The LIVE square is a pale pink box** in the screenshots (the blink caught at `opacity: .2`, `app/globals.css:151`). At 20% it reads as a disabled pink chip. Fix: blink between maroon and ink, or pulse a 2px ring, so neither state looks broken. **P3 · S**

## 5. Density and use of space on laptop

28. **The Hours table crowds into the left 60% and leaves a gap before Edit/Remove** (`visual/03-hours-laptop.png`). Notes is the only flexible column, so on rows without notes the eye has to travel about 450px of empty space to the actions. Rows are 61px tall, roughly 40% more than the data needs. Fix: `table-fixed` with set widths (Date 9rem, Person 12rem, Place 7rem, In/Out 4rem, Duration 6rem, Notes 1fr, Actions 9rem), rows `h-11` (44px is enough on a laptop), and Edit/Remove as one quiet icon group. **P2 · M**
29. **The Dashboard In now block sits below the fold at half width**, with the right column empty under it (`admin_admin_laptop`, second screen). "Who's in" is the second most-asked question. Fix: from 1280px, put In now in the right column above Today's schedule, or show In now and Today's schedule in one combined "Today" table. **P2 · M**
30. **The dashboard numbers strip is underweighted**: 36px numbers in 370px-wide cells, mostly empty (`visual/01-dashboard-laptop.png`). Fix: `text-5xl` numbers, and put a one-line context next to them ("3 · 1 urgent, 2 checks"), or make the strip narrower (`max-w-3xl`). **P3 · S**
31. **On Staff, the Name column is about 430px wide for 15px names**, so the place and status tags float in the middle of the screen (`visual/07-staff-laptop.png`). Fix: Name `w-[22rem]`, put the remaining width after Status, and move the actions right next to it, or let the note use the extra space. **P3 · S**
32. **Places & stickers is a wall of grey 14–16px text** in two equal columns. Help text has the same weight as the setup tasks (`visual/08-places-stickers-laptop.png`). Fix: one column per place card at the top with only link + actions; put "Sticker not working?" and "How to write the sticker" in a single `max-w-prose` section below, as numbered steps with mono step numbers. **P3 · M**

## 6. Phone layouts

33. **Hours on phones is about 7,100px tall for one week**, because every card carries a full-width outlined Edit button plus Remove (`visual/04-hours-cards-phone.png`). The buttons are the heaviest thing on the page. Fix: make the whole card the tap target for Edit (chevron on the right), and put Remove inside the edit dialog or behind a small "⋯". This halves the height. **P1 · M**
34. **Schedule on phones: the controls take about 1.5 screens before any shift** (title, a 3-line description, Place, Person, View + arrows, Go to date, then the summary; `visual/06-schedule-controls-phone.png`). Fix: on phones, Place + Week/Month on one row, Person and Go to date behind a "Filters" disclosure, and the description hidden below `sm`. Scroll to today's section on load. **P1 · M**
35. **The phone tabs don't fill the width**: Staff ends about 50px short of the right edge, which looks unfinished (`admin_admin_phone`). Fix: `grid grid-cols-4` with centred labels, so the four tabs fill the row exactly. **P3 · S**
36. **Hours filters on phones**: Person sits alone at about 60% width, and Worked at + Period share a row with different heights (`admin_admin-hours_phone`). Fix: on phones every filter control `w-full` in one column, or 2 equal columns. **P3 · S**

## 7. Components and details

37. **Two Edit styles**: an outlined button on Staff, ghost text on Hours, a pencil icon on the Schedule status list (`visual/07-staff-laptop.png` vs `visual/03-hours-laptop.png`). Deactivate and Remove are ghost text with the same weight as Edit. Fix: one row-action pattern for all tables: ghost `Edit`, plus a quieter destructive action (`text-muted-foreground hover:text-brand`). **P2 · S**
38. **Native date inputs show US format** "11/02/2026" in Go to date, the plan dialog Day field and the Hours custom dates (`visual/02-schedule-week-laptop.png`; `app/schedule/page.tsx:437`, `components/rota/PlanDialog.tsx:422`, `ShiftDialog.tsx:280,317`, `DateRangeFilter.tsx:103,118`). This conflicts with the `dd.MM.yyyy` rule everywhere else. It follows the browser locale, so German phones will show it correctly, but English-locale laptops won't. Fix: show the chosen date as text (`dd.MM.yyyy`, mono) with a calendar button that opens the picker, or set `lang="de-DE"` on these inputs (Chrome respects it partly). **P2 · M**
39. **The `xs` button size is 36px** (`components/ui/button.tsx:25`, `icon-xs` too), below the 44px rule. It isn't used today (grep finds no `size="xs"`), but it is waiting to be picked. Fix: remove `xs` / `icon-xs`, or raise them to `h-11`. **P3 · S**
40. **Dark-mode tokens are shadcn defaults** (`app/globals.css:92-124`, including a blue `--sidebar-primary`). Nothing uses `.dark` today, but anyone who adds it gets off-brand colours. Fix: delete the `.dark` block, or define an ink/paper inverse. **P3 · S**

---

## What's already strong

- **The tap screen** (`visual/09-tap-clocked-in-phone.png`): one focal number at display size, a ruled fact strip, actions at the bottom in thumb reach, and full maroon used for exactly one meaning. It is the reference for the rest of the worker side.
- **Token discipline in `app/globals.css`**: paper/ink/maroon defined once, `--radius: 0` set at the root so every shadcn part is square, and focus rings are a solid 2px ink outline.
- **The Hours table day grouping**: the date printed once, a heavy rule at each new day, right-aligned durations. It reads like a ledger.
- **The dashboard Needs attention list**: a mono eyebrow, a bold name, a fact line, a grey reason, one primary action. The maroon vs grey left rule separates urgent items from heads-ups without extra chrome.
- **The phone Schedule list** (`admin_schedule_phone`, below the controls): a clean ruled list per day, name + job left and time right. This is the right density.
- **The worker calendar** uses place tints with a letter, so colour is never the only signal, and the legend is right under the grid.
- **Every status has a word on it**, there are no shadows anywhere, and buttons are 44px or taller throughout.

## Screenshots in `visual/`

| File | Shows findings |
|---|---|
| `01-dashboard-laptop.png` | 2, 3, 23, 27, 29, 30 |
| `02-schedule-week-laptop.png` | 1, 9, 18, 38 |
| `03-hours-laptop.png` | 6, 11, 24, 25, 28, 37 |
| `04-hours-cards-phone.png` | 33 |
| `05-my-hours-phone.png` | 10, 13, 20 |
| `06-schedule-controls-phone.png` | 7, 34 |
| `07-staff-laptop.png` | 15, 21, 31, 37 |
| `08-places-stickers-laptop.png` | 4, 25, 32 |
| `09-tap-clocked-in-phone.png` | strong reference |
| `10-add-person-dialog-laptop.png` | 12, 14, 15 |

All full screenshots (24 default + 14 states) were made with the harness, from a scratch copy, into the session scratchpad. They were not committed.

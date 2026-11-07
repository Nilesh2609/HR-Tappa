# Schedule (manager + admin), naming, shared theme — UX audit

Scope: app/schedule/*, components/rota/*, convex/rota.ts, AdminShell (manager view), naming across the app, globals.css, components/ui/*, app/layout.tsx, icons. Read-only review, 2026-11-07.

## Task walk-throughs

- **"Plan next week for the Gasthaus"**: Next → then one dialog per shift (open, pick person/preset, save, close). ~20 people × 5 days ≈ 100 dialogs, ~400 clicks. No copy, no repeat, no "save and plan next". It works, but it's slow.
- **"Leon is sick tomorrow"**: on a laptop: click Leon's name → Status = Sick (applies **now**, has no dates) → click tomorrow's shift → change "Who" to someone else (reassigning works but nothing says so) → no hint who is free. **On a phone you can't do it at all**: the name/status/note dialog only exists in the md+ table.
- **"Copy last week"**: does not exist.
- **"Who works Saturday?"**: one place at a time. On a phone, Week view answers it (Saturday list). Month view on a phone shows only counts. At 1280–1366px the week table scrolls sideways, so Sunday and "Planned" are cut off. Nothing shows both places at once.

## Schedule — Week view (app/schedule/page.tsx)

- [P1] Schedule, phone — No way to open a person's status/note on phones. The name button only exists in the `md:` table (page.tsx:540). The phone list's name opens the shift instead (page.tsx:405). A manager at home can't mark Leon sick. → In each phone day list, add a 44px "Leon · status & note" link per person, or a "People" section under the week with the same NoteDialog trigger · Nielsen 7 (flexibility), Jakob
- [P1] Schedule — Status has no dates (NoteDialog, StaffStatus). "Sick tomorrow" can only be "Sick from now until someone remembers to switch it back". It shows on today's dashboard and warns on every future plan. → Short term: copy under the Status select: "Applies from now until you change it back." Later: "Sick from … to …" · Nielsen 2 (match real world), 5 (error prevention)
- [P1] Schedule — Shifts of someone who is **on vacation or sick** show as normal black chips in every day cell (page.tsx:602–617). Only the name column has the tag, so you can't see that Saturday is uncovered. → Outline those chips in maroon with the word, e.g. "14:00–22:00 · SICK" · Nielsen 1 (visibility), Von Restorff
- [P2] Schedule — Can't copy a week (no code exists). → Header action "Copy last week" opens a confirm: "Copy 34 shifts from 02.11.–08.11. to 09.11.–15.11. at Gasthaus? Shifts that clash are skipped." Server: `rota.copyWeek` with the same clash checks · Tesler, Nielsen 7
- [P2] Schedule — Empty state is a dead end for managers: "Nobody works here yet. Set people's place under Staff." (page.tsx:496). Managers can't open Staff. → "Nobody works here yet. An admin adds people and their place under Staff." · Nielsen 9/10
- [P2] Schedule — Summary line "Gasthaus: 12 shifts planned for 8 people." (page.tsx:366) counts everyone on the list, planned or not. → "Gasthaus this week: 12 shifts · 6 of 8 people planned · 84h" · Nielsen 2
- [P2] Schedule — Footer row "People" counts **shifts** (page.tsx:656–666), so a split day counts the same person twice. Same bug in the phone "N planned" (page.tsx:399) and in Month view (MonthView.tsx:94 vs help text :127). → Count unique employeeIds per day, or rename to "Shifts" · real bug
- [P2] Schedule — On the live site (no job list), every row sits under one heading, "NO JOB YET · 12" (page.tsx:149, 506–517). It's noise and sounds like a to-do. → Hide group headings when there is only one group. Rename the fallback to "Other" · Minimalism (Nielsen 8)
- [P2] Schedule — The app **role** shows under names ("Manager", "Admin", page.tsx:562–575) inside job groups. That mixes "what they can open" with "what they do". → Drop it, or show it only in the NoteDialog. Keep the line for "usually Hotel" · Consistency (Nielsen 4)
- [P2] Schedule — Names are plain text that underline only on hover (page.tsx:557). Nothing tells you a click opens status and note. → Add a small pencil icon + visible text "Status & note" in the label-mono line under the name · Recognition over recall (Nielsen 6)
- [P2] Schedule — The empty-cell "+" is `text-muted-foreground opacity-40` (page.tsx:632), about 1.8:1 on paper, which fails the 3:1 non-text contrast rule. On a day that already has a shift there's no "+" at all. → Full-opacity muted "+" in every cell. On cells with shifts, add a small "+ another" below the chips (the 66rem table has the room vertically) · WCAG 1.4.11, Nielsen 6
- [P2] Schedule — The table's `min-w-[66rem]` (page.tsx:457) plus a 240px sidebar and 80px padding scrolls sideways below ~1376px. At 1280px Sunday and "Planned" sit off-screen, and 1366×768 laptops are common at a reception. → Drop the person column to w-36 and min-w to ~60rem, or hide the sidebar labels at lg–xl · Fitts / Nielsen 1
- [P2] Schedule header — 5 control groups (Place, Person, View, ←/This week/→, Go to date; page.tsx:221–333). On phones they all stack above the schedule, so the data starts about 1.5 screens down. → On phones keep Place + ←/→, and put Person / View / Go to date behind one "More" button · Hick, Serial position
- [P2] Schedule — Nothing shows "who works Saturday" across both places. Plans elsewhere appear only as dashed chips for people on this list. → Add "All places" to the Place choice in Month/phone view (read-only), with a place tag on each name · Nielsen 7
- [P2] Schedule, deactivated people — Future plans of a deactivated person still show (rota.ts:133–134 `plannedHere`) with no "Deactivated" tag. Their shift dialog shows an empty "Who" field, and saving fails with "Choose an active employee". → Return `active` in `week.people`, tag those rows "DEACTIVATED · remove or reassign their shifts", and preselect the name in "Who" · real bug, Nielsen 9
- [P3] Schedule — "Planned" column header (page.tsx:485) → "Hours" · Nielsen 2
- [P3] Schedule — "Go to date" shows the week's Monday as its value (page.tsx:329), and typing a date fires a jump on every keystroke. → Leave it empty, with the placeholder "Pick a date" · Nielsen 1
- [P3] Schedule (manager on phone) — The tab bar shows one tab, "Schedule" (AdminShell.tsx:28, 133–154). A one-item menu looks broken. → Hide the tab row when there's only one link · Minimalism

## Plan dialog (components/rota/PlanDialog.tsx)

- [P2] Plan dialog — "Who" lists all ~50 people A–Z (PlanDialog.tsx:241) and doesn't show who is already planned or off that day. The clash only shows after Save: "Leon is already planned then (Hotel)". → Sort people who are free that day first, and mark the others "(planned 14:00–22:00 Hotel)", "(Sick)", "(On vacation)". This is how you find a cover for a sick person · Nielsen 5 (error prevention), Hick
- [P2] Plan dialog — Changing a shift can reassign the person, but nothing says so ("Change planned shift", :216). → Edit-mode helper under Who: "Pick someone else to hand this shift over." · Nielsen 6
- [P2] Plan dialog — After "Plan shift" the dialog closes (:190). Planning a week means reopening it each time. → Add a second button "Plan & next day" that keeps person/job/times and moves to the next day · Nielsen 7, Goal-gradient
- [P2] Plan dialog, manager — A new hire can't be planned and there's no hint why. → Under Who: "Someone missing? An admin adds new people under Staff." · Nielsen 10
- [P3] Plan dialog — "Times are Berlin time." (:222) is noise for one hotel in one town → delete · Minimalism
- [P3] Plan dialog — The quick picks (Early 06:30–14:30, Lunch, Late, Evening, Night; :72–78) are made-up times, hard-coded. → Ask Nilesh for the hotel's real shift times, or show the 4 time pairs used most this month at this place · Match real world
- [P3] Plan dialog — The edit footer has 4 buttons: Plan another shift this day / Remove shift / Cancel / Save (:404–451). → Move "Plan another shift this day" below the time fields as a text link · Hick
- [P3] Plan dialog — Remove deletes for good with no undo (rota.ts:548). → The success toast gets "Undo" (re-adds the same plan) · Nielsen 3
- [P3] Plan dialog — "(Hotel)" after names uses only the first place (page.tsx:683). Someone working at Gasthaus + Hotel is shown as an outsider in the Gasthaus. → Suffix only if this place isn't one of their places. Same in NoteDialog details (page.tsx:548) · Consistency
- [P3] Plan dialog — The place can't be changed when editing (rota.ts:519 "The place stays the same"), and the dialog doesn't say so. → Description: "Gasthaus (to move it to the Hotel, remove it here and plan it there)" · Nielsen 1
- [P3] Plan dialog — Past weeks are as editable as future ones, with no warning, which rewrites "what was planned" behind the Not-clocked-in alert. → For a day before today, the note "This day is over. Changes don't affect worked hours." · Nielsen 5
- [P3] Plan dialog — The preview shows the shift length only. → If that person's planned day goes over 10h, add "· Leon's day: 11h planned (over 10h)" as information only, keeping Nilesh's "no check when planning" decision · Nielsen 1

## Month view (components/rota/MonthView.tsx)

- [P2] Month — Phones show only a number per day (:85–90, hidden names :92). "Who works Saturday?" needs another tap. → On phones, tapping a day opens a list sheet for that day (names + times), not the week · Nielsen 6
- [P3] Month — Help text "The number is how many people are planned that day" (:127) is wrong for split days (it counts shifts); see above · bug
- [P3] Month — `aria-label` ends with "Open this week" but the visible cell gives no hint. → Show "Open week →" on hover/focus · Nielsen 6

## Note / status dialog (components/rota/NoteDialog.tsx)

- [P2] NoteDialog — The title is just the name, so nothing says what this dialog is for. → Title "Leon: status and note". Under Status: "Applies from now until you change it back." · Nielsen 1, 2
- [P3] NoteDialog — Saving status and note runs two separate mutations (:665–666). If the second fails, the first has already been saved, yet the error makes it look like nothing was saved · bug, Nielsen 9

## convex/rota.ts error messages

- [P2] "Choose an active employee" (:465) → "Leon is deactivated. Choose someone else." · plain language
- [P2] "Leon is already planned then (Hotel)" (:494) → "Leon already has a shift 14:00–22:00 at the Hotel that day. Change that one or pick other times." · Nielsen 9
- [P3] "That time doesn't exist (clocks change)" (:474) → "02:30 doesn't exist on 29.03. (the clocks go forward). Pick another time."
- [P3] "This planned shift is gone" (:526) → "Someone just removed this shift. Close and look again."
- [P3] "A schedule week starts on Monday" / "Pick a valid week" / "Pick at most 6 weeks" are internal guards. Users never cause them, so fine, but "Pick at most 6 weeks" should never surface on the worker calendar

## Manager experience (AdminShell, RoleGate)

- [P2] Manager — They plan shifts but never see whether people turned up: "Not in" / "Not clocked in" is admin-only (`rota.today` = `requireAdmin`, rota.ts:272). → Show the maroon "NOT IN" tag on today's column of the Schedule for planners (read-only, no hours) · Nielsen 1
- [P3] Manager — The sidebar shows "Manager" under the name but never says what a manager can do. → The first visit to /schedule shows a one-line note: "You plan the schedule. Hours and staff are handled by an admin." · Nielsen 10

## Cross-app naming

- [P1] Naming — **Person / Employee / Staff / Who / People**: the tab says "Staff", but its button says "Add employee" (EmployeeDialog.tsx:188, employees/page.tsx:129, "No employees yet" :140). Hours uses "Employee" / "All employees" (hours/page.tsx:220, 236, 354), the Schedule uses "Person" and "Who", and errors say "employee". → Use "Staff" for the list and "person" for one: "Add person", "Edit person", "No staff yet", "Person" / "Everyone" on Hours and ShiftDialog, "Who" stays in dialogs · Nielsen 4
- [P1] Naming — **Void vs Remove**: worked shifts get "Void shift / Voiding… / Show voided / Voided" (VoidDialog.tsx:72,104, hours/page.tsx:252, HoursCards.tsx:58), planned shifts get "Remove shift". "Void" is jargon. → "Cancel shift" / "Cancelling…" / "Show cancelled (3)" / tag "CANCELLED", with the help text "Kept for the record, not counted." · Plain language, Nielsen 2
- [P2] Naming — **Shift** means two things: a planned shift (Schedule) and a worked shift (Hours, "Add shift" on the dashboard). "Add shift" next to "Plan a shift" is easy to mix up. → Hours/dashboard: "Add worked time". Schedule: "Plan a shift" (keep) · Nielsen 4
- [P2] Naming — **Place**: "Place" (Schedule, Sticker links), "Works at" (Staff), "Worked at" (Hours/ShiftDialog), "Name of the place". That's acceptable (verbs fit the context), but the sticker page title "Sticker links" hides that it is also where places are added. → Sidebar "Places & stickers"; empty Schedule copy "An admin adds them under Setup → Places & stickers" (page.tsx:105) · Recognition
- [P2] Naming — **Role vs Job**: Staff dialog "Role" (access) next to "Usual job", and the Schedule shows the role under names. → Rename the field "App access" with options "Admin – everything", "Manager – plans the schedule", "Worker – own hours only". Then "Job" is the only job-like word · Nielsen 2
- [P3] Naming — Schedule vs rota is clean in the UI (only code ids such as `rota-heading` in admin/page.tsx:359; /rota redirects). No action.

## Shared theme and components

- [P2] Inputs — The `Input` base has `md:text-sm` (ui/input.tsx:11), which overrides callers' `text-base` from 768px on (tailwind-merge keeps both). Date and time fields are 14px while Selects next to them are 16px. → Remove `md:text-sm` from the base · Consistency, readability
- [P3] Dialog — `DialogTitle` is `text-base font-medium` (ui/dialog.tsx:~86), the same size as the body text, which breaks "Geist bold for headings". → `text-xl font-bold` · Aesthetic-usability
- [P3] Motion — Buttons nudge down 1px on press (`active:translate-y-px`, `transition-all`) and dialogs zoom in (ui/button.tsx:6, ui/dialog.tsx:~58). Section 8 says the only motion is the Live square and placeholders. Reduced-motion users are covered. → Remove the zoom/translate for the print-like style · style rule
- [P3] Badges — Tags are 11.2px uppercase mono (`text-[0.7rem]`, ui/badge.tsx:7), small for older owners. The colour contrast is fine (checked "Sick" #720B03 on #F6DAD7 ≈ 9:1). → `text-xs` (12px), h-6 kept · readability
- [P3] Focus — Components use `outline-none` plus `ring-ring/50` (50% ink, ≈3.4:1 on paper), which is fainter than the global 2px ink outline in globals.css:137–140. → Use `ring-ring` (full ink) in button/input/select for one consistent, strong focus style · WCAG 2.4.7/1.4.11
- [P3] Metadata — One title, "HR-Tappa", on every page (layout.tsx:20), so open tabs can't be told apart. The description talks to workers only. → Per-route `metadata.title` ("Schedule · HR-Tappa", "Hours · HR-Tappa"…) · Nielsen 1
- [P3] Icon — The icon is green #047857, "the app's clocked-in green" (icon.svg), but "Clocked in" is maroon since the restyle. → Recolour to maroon #720B03 to match the HR block · Consistency

## Top 5 for this area

1. **Make "Leon is sick tomorrow" possible on a phone and visible in the grid**: status/note on the phone list, a date hint on Status, and maroon "SICK" chips on their planned shifts (P1 ×3).
2. **One word per thing across the app**: Staff/person (not employee), "Cancel shift" instead of "Void", "Add worked time" vs "Plan a shift", "App access" vs "Job" (P1/P2).
3. **"Copy last week" + "Plan & next day"**: cuts planning a week from about 100 dialogs to a review (P2, biggest time saver).
4. **"Who" picker shows who is free / planned / sick that day**: finding a cover becomes one look, not trial-and-error (P2).
5. **Fix the misleading counts and dead ends**: "People" and month numbers count shifts not people; "12 shifts for 8 people"; "Set people's place under Staff" (managers can't); deactivated people's leftover plans (P2 bugs).

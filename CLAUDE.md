# CLAUDE.md: Shift (clock-in / clock-out app)

This file is the source of truth for this project. Read it fully before doing anything.
When a task is done, update the **Roadmap** checkboxes at the bottom.

---
App name: HR-Tappa

## 1. What we're building

A simple web app for one local business (~50 workers) to replace paper time tracking. The hotel has **two places, Gasthaus and Hotel**, each with its own NFC sticker.

- Workers tap their phone on an **NFC sticker** at the entrance → they're clocked in or out.
- **Three roles:** **Admin** (the owner: sees and changes everything; dashboard of all shift activity), **Manager** (plans shifts on the rota; more features to come), **Worker** (own shifts and hours).
- Admins see who's in, review hours, fix mistakes, and export to Excel. Managers (and admins) plan the weekly **rota**.
- It runs **alongside the paper sheet for a 2-month pilot**. Accuracy and simplicity matter more than features.
- UI language: **English only.**
- Builder: Nilesh (product designer, intermediate coder). Explain non-obvious choices in 1–2 lines.

### In scope (MVP)
1. Tap to clock in/out (toggle) with a clear confirmation screen
2. Worker "My hours" (status, this week, this month)
3. Manager dashboard: who's in now + open shifts needing attention
4. Manager hours table: date range + employee filter, totals
5. Manager edits: edit / add manual / void entries, always with a reason (audit)
6. Manager employee management: add, edit, deactivate
7. Export to .xlsx
8. Shift planning: weekly rota per place (added 2026-11-05)

### Out of scope (do NOT build unless asked)
Pay calculation, breaks, notifications, native apps, Web NFC API. (Multiple places and shift planning were added on 2026-11-05; see the decision log.)

---

## 2. Stack

- **Next.js** (App Router, TypeScript, no `src/` dir, import alias `@/*`)
- **Tailwind CSS** + **shadcn/ui**
- **Convex** (database + server functions, realtime)
- **Clerk** (auth, email sign-in)
- **Vercel** (hosting)
- `exceljs` for export (added later, in the export task only)

Don't add other dependencies without asking first and saying why.

---

## 3. How NFC works here (important)

We do **not** use the Web NFC API. The sticker contains a plain URL:

```
https://<domain>/tap?t=<tagToken>
```

The phone's OS opens the URL on tap → the `/tap` page calls a Convex mutation that toggles the worker's shift.
`tagToken` is stored in the `locations` table so it can be rotated.

---

## 4. Core rules (never break these)

1. **Server time only.** Clock times come from `Date.now()` inside Convex mutations, never from the client.
2. **Store UTC milliseconds; display in `Europe/Berlin`.** Use `Intl.DateTimeFormat` with `timeZone: "Europe/Berlin"`. No manual offset maths. Helpers live in `lib/time.ts`.
3. **A shift belongs to the date it started** (a 22:00–06:00 shift is one row on the start date).
4. **Every Convex function that touches data checks auth** via helpers in `convex/lib/auth.ts` (`requireEmployee`, `requirePlanner` = manager or admin, `requireAdmin`). Never rely on UI-only protection.
5. **Workers can only read their own data.** Admins can read and edit everything. Managers can read and change the rota (not hours or staff, for now).
6. **Never hard-delete shifts.** Use `voided: true`.
7. **Every manager edit stores an audit trail**: on first edit copy the originals into `originalClockIn/Out`, and always set `editedBy`, `editedAt`, `editReason`.
8. **Double-tap guard:** if the worker's last clock event was < 2 minutes ago, return a `confirm` status instead of toggling.
9. **Open shift > 12h = flagged** for the manager. Never auto-close.
10. **Validation for manual edits:** reason required (≥ 3 chars), `clockOut > clockIn`, max 16h, no overlap with another non-voided shift of the same employee, max one open shift per employee.
11. **10-hour daily limit (ArbZG §3):** a person's day (all shifts that started that Berlin date, both places) over 10h is **flagged, never cut**. Live warning from 9h30 (dashboard + worker); a finished long day shows "needs check" until an admin confirms it with a reason (`dayChecks`). Breaks aren't recorded, so tapped time counts as working time.

---

## 5. Data model (Convex)

```ts
employees: {
  name: string
  email: string                // always lowercase
  clerkId?: string             // set on first sign-in via email match
  role: "admin" | "manager" | "worker"
  active: boolean
  homeLocationId?: Id<"locations">  // main place = first of locationIds (kept for older code)
  locationIds?: Id<"locations">[]   // every place they work at (tags); read via placesOf()
  status?: "working" | "vacation" | "sick" | "off" | "training"  // missing = working
  jobId?: Id<"jobs">           // usual job (Head Chef, Reception…); not the same as role
  note?: string                // private note, admins + managers only (max 500 chars)
}
// indexes: by_email [email], by_clerkId [clerkId]

jobs: {                        // what people do; each planned shift can be for any job, anywhere
  name: string
  locationId?: Id<"locations"> // where the job usually is (sorting/labels only)
  order: number
  active: boolean              // removed jobs are archived, not deleted
}

locations: {
  name: string
  tagToken: string             // random 24-char URL-safe string
  active: boolean
  hasRooms?: boolean           // hotel rooms: Schedule shows booked rooms per night (setup:enableRooms)
}
// index: by_token [tagToken]

shifts: {
  employeeId: Id<"employees">
  locationId?: Id<"locations">
  clockIn: number              // UTC ms, server time
  clockOut?: number            // undefined = open shift
  source: "nfc" | "manual"
  originalClockIn?: number
  originalClockOut?: number
  editedBy?: Id<"employees">
  editedAt?: number
  editReason?: string
  voided?: boolean
  history?: { action: "add" | "edit" | "remove"; by; at; reason; clockIn; clockOut? }[] // every admin change
  tapInId?: string             // id of the /tap request that clocked in (retry-safe)
  tapOutId?: string            // same for clocking out
}
// indexes: by_employee_clockIn [employeeId, clockIn], by_clockIn [clockIn], by_employee_open [employeeId, clockOut]

dayChecks: {                   // days over 10h that an admin checked and confirmed
  employeeId: Id<"employees">
  date: string                 // Berlin date "YYYY-MM-DD"
  reason: string
  confirmedBy: Id<"employees">
  confirmedAt: number
  confirmedTotalMs?: number    // finished day total that was confirmed; longer later = needs check again
}
// index: by_employee_date [employeeId, date]

plannedShifts: {               // the rota (planned, not worked; never changes `shifts`)
  employeeId: Id<"employees">
  locationId: Id<"locations">
  start: number                // UTC ms
  end: number                  // UTC ms
  jobId?: Id<"jobs">           // job for this shift (defaults to the person's usual job)
  openEnd?: boolean            // "End not fixed": shown as "17:00–open"; `end` = expected end (hours, checks)
  absence?: { reason: string; markedBy: Id<"employees">; markedAt: number } // "Not coming today" (admin, dashboard)
  updatedBy: Id<"employees">
  updatedAt: number
}
// indexes: by_start [start], by_employee_start [employeeId, start]

roomCounts: {                  // booked rooms per night at a place with rooms (Hotel); planning only
  locationId: Id<"locations">
  date: string                 // Berlin date "YYYY-MM-DD"
  rooms: number                // whole number 0–999; no row = not set ("–")
  updatedBy: Id<"employees">
  updatedAt: number
}
// index: by_location_date [locationId, date]
```

### Identity flow
Manager adds employee (name + email) → worker signs in with Clerk using that email → `employees.linkMe` matches by lowercase email and saves `clerkId`. Unknown email → `/not-registered`. Inactive → `/not-registered` with a "deactivated" message.

---

## 6. Routes

| Route | Who | Purpose |
|---|---|---|
| `/` | all | Calls `linkMe`, redirects by role |
| `/sign-in` | public | Clerk sign-in |
| `/not-registered` | public | "Ask your manager to add you" / deactivated |
| `/tap?t=…` | worker | Clock in/out + full-screen confirmation |
| `/me` | worker | Status, this week, this month, **calendar of planned + worked shifts**, shift list |
| `/admin` | admin | In now + needs attention + today's schedule |
| `/schedule` | manager, admin | Schedule per place: **Week** view (plan, change, remove shifts) and **Month** view (who's planned each day); "Go to date" (`/rota` redirects here) |
| `/admin/timesheet` | admin | **Timesheet** (was Hours; `/admin/hours` redirects here with its query): Week / Month / Custom period, place, person, totals, add/edit/remove, export |
| `/admin/employees` | admin | "Staff": add / edit / deactivate (Admins, Managers, Workers) |
| `/admin/sticker` | admin | "Places & stickers": sticker links, one per place: add a place, copy, make a new link (linked from the dashboard) |

Signed-out users hitting `/tap?t=…` must return to the same URL after sign-in.

---

## 7. Folder structure

```
app/
  layout.tsx
  page.tsx
  sign-in/[[...sign-in]]/page.tsx
  not-registered/page.tsx
  tap/page.tsx
  me/page.tsx
  admin/layout.tsx          # admin frame (nav in AdminShell: Dashboard, Schedule, Timesheet, Staff)
  admin/page.tsx
  admin/timesheet/page.tsx  # was admin/hours (redirect in lib/redirects.ts)
  admin/employees/page.tsx
components/
  ConvexClientProvider.tsx
  ui/                       # shadcn
  admin/                    # AdminShell (sidebar frame), PageHeader, EmployeeDialog, ShiftDialog, VoidDialog, DateRangeFilter
convex/
  schema.ts
  auth.config.ts
  lib/auth.ts
  employees.ts
  shifts.ts
  seed.ts
  health.ts
lib/
  time.ts
  export.ts
proxy.ts                    # Next 16 name for middleware.ts (Clerk route guard)
```

---

## 8. UI and code conventions

- **Mobile-first.** Worker screens are used one-handed at a door: big type, big tap targets (min 44px), high contrast.
- **Admin/manager desktop uses compact density:** 36px controls, 14px text (at ≥1024px with a mouse/trackpad; `data-density="compact"` on `AdminShell`, tokens in `app/globals.css`). Touch/phones and worker screens keep 44px and 16px.
- Use shadcn components (button, card, input, label, table, dialog, badge, select, sonner). Toasts via `sonner`.
- Plain language in UI copy ("Clocked in", "You're not registered yet. Ask your manager to add you.").
- Durations display as `8h 29m`; times as `HH:mm`; dates as `dd.MM.yyyy`.
- TypeScript strict. No `any` without a comment explaining why.
- Keep Convex functions small; use argument validators (`v.*`) on every function.
- Accessibility: labels on all inputs, visible focus states, don't rely on colour alone for status.
- **Visual style (Hotel Rennschuh):** print-like and quick to read. Ink `#141414` on paper `#F3F2EE`, panels `#FAF9F6`, thin lines. Square corners (`--radius: 0`), no shadows, no gradients, no pills; separate sections with lines, not floating cards.
- **Maroon `#720B03` (`bg-brand` / `text-brand`, `variant="brand"`) only where it means something:** the top band and "HR" block, the current menu tab, the Live light, urgent / needs-attention items, "Clocked in" (tap screen and `/me` status) and destructive actions (void). Everyday buttons are black (`primary`).
- **Fonts:** Geist (bold) for headings, names and big numbers; Geist Mono in capitals (`label-mono` utility) for labels, dates, times next to labels and table headers.
- **Shared parts:** `BrandBar` on worker and public screens; admin/manager pages use `AdminShell` (sidebar from 1024px, `BrandBar` + tabs below) with `AdminPage` + `PageHeader`, `LoadingBlocks` (grey placeholders) while data loads. Only motion: the Live square and placeholders, both off with reduced motion.
- **Layout by audience:** worker screens are **phone-first** (one column, most important first: status → totals → history; two columns from 768px). Admin/manager screens are **desktop-first** and use the full width: left sidebar menu (main pages + "Setup"), every page starts with `PageHeader` (title + one-line explanation left, main actions right), long text capped with `max-w-prose`. Summaries above or beside data (Timesheet totals: right panel only from 1536px so the table keeps its width), wide tables pin their first column when they scroll. Phone tabs stay at 4 so they fit 360px.
- Every status has a word next to it (LIVE, URGENT, STATUS: IN, NOT CLOCKED OUT), never colour alone.
- **Colour-coded tags (exception, Nilesh 2026-11-07):** place and staff-status tags use soft tints with dark text (`components/admin/StaffStatus.tsx`). Places: natural, muted earth tones: Gasthaus terracotta/clay, Hotel sage/olive, Office plum (other places get a spare tint). Status: Working quiet grey text, On vacation blue, Sick light red with maroon text, Day off grey, Training amber. Schedule shifts: planned = fresh mint-emerald, needs re-planning = bright signal orange, planned elsewhere = dashed emerald border. The word is always on the tag; places and statuses never share a colour.

---

## 9. How to work with me

- **One feature per task.** Don't start the next roadmap item unless I ask.
- Before writing code for a task: list the files you'll create or change, then do it.
- After a task: tell me exactly what to run and what to check to test it. Then update the roadmap.
- If a command needs interactive input (e.g. `npx convex dev` login, Clerk keys), **stop and tell me what to run or paste.** Don't guess keys or fake env values.
- If something conflicts with this file, ask before deviating.
- Never commit secrets. `.env.local` stays in `.gitignore`.
- **One site only: live** = https://hr-tappa.vercel.app (GitHub default branch `claude/tappa-nfc-clock-in-e8wzpn`, Convex production `savory-gull-454`). The test site was scrapped on 2026-11-07 (it caused mix-ups, e.g. a chip written with the test link). Work happens on a `claude/…` work branch (since 2026-11-07 `claude/dazzling-gauss-u3x2ta`; earlier `claude/laughing-feynman-f9aii6`), reaches live via a PR to the default branch, and that branch is fast-forwarded afterwards; Vercel doesn't build work branches (`vercel.json` → `git.deploymentEnabled`). Nilesh is a designer: Claude handles GitHub (push, PR, merge) once he says go. Try risky things locally (`npm run dev` + the dev Convex database), not on live.

---

## 10. TASK 1: Initialize the project (do this now)

**Goal:** A running Next.js + Tailwind + shadcn + Convex app that shows "Convex: ok", ready to deploy on Vercel.

**Steps**
1. Scaffold Next.js in the current folder, non-interactively:
   `npx create-next-app@latest . --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm`
   If it refuses because the folder isn't empty (this CLAUDE.md is here), scaffold into `./tmp-app`, move everything up into the root, delete `tmp-app`, and keep CLAUDE.md untouched.
2. Init shadcn with defaults: `npx shadcn@latest init -d`. Then add: `button card input label table dialog badge select sonner`.
3. Install Convex: `npm install convex`.
4. **Stop and ask me to run `npx convex dev`** in a separate terminal (it needs a browser login and creates `.env.local` + the `convex/` folder). Wait until I confirm.
5. Create `components/ConvexClientProvider.tsx` (client component using `ConvexReactClient` with `NEXT_PUBLIC_CONVEX_URL`) and wrap `app/layout.tsx` with it. Add `<Toaster />` from sonner.
6. Create `convex/health.ts` with a public query `ping` returning `"ok"`.
7. Replace `app/page.tsx` with a simple mobile-first page: heading "Shift" and the text `Convex: {ping result}` (show "loading…" while undefined).
8. Set page metadata: title "Shift", viewport for mobile.
9. Make sure `.env.local` is in `.gitignore`.
10. Write `README.md` with: what the app is (1 line), local setup (`npm install`, `npx convex dev`, `npm run dev`), and Vercel deploy steps:
    - Env vars: `CONVEX_DEPLOY_KEY` (production key from the Convex dashboard)
    - Build command: `npx convex deploy --cmd 'npm run build'`
11. Initialize git and make the first commit: `chore: initialize Next.js + Tailwind + shadcn + Convex`.

**Acceptance criteria**
- `npm run dev` runs with no errors or TypeScript errors.
- localhost:3000 shows "Shift" and "Convex: ok".
- `npm run build` succeeds.
- No secrets committed.

**Then tell me:** how to test it, and the exact steps to push to GitHub and deploy on Vercel.

---

## Roadmap

- [x] 1. Initialize project (Next.js, Tailwind, shadcn, Convex, deploy)
- [x] 2. Schema + seed (employees, locations, shifts)
- [x] 3. Auth with Clerk + role routing
- [x] 4. Manager: employee management
- [x] 5. Tap to clock in/out (`/tap`)
- [x] 6. Worker: My hours (`/me`)
- [x] 7. Manager dashboard: who's in now
- [x] 8. Manager: hours table
- [x] 9. Manager: edit / add / void entries
- [x] 10. Export to Excel
- [x] 11. NFC sticker field test (manual, no code). Done 2026-11-07: two NTAG21x chips (Gasthaus, Hotel) written with the live links; each tap clocks in/out at its own place.

### Before the field test (agreed 2026-11-05: finish the software first, then hardware)
- [x] A. Sticker link page (`/admin/sticker`): set up the location, show/copy the link, make a new link
- [x] B. Update vulnerable dependencies (Next.js patch, shadcn CLI to devDependencies, `npm audit fix`)
- [x] C. Go live on Convex **production** (free); keep Clerk development mode until funded. Done 2026-11-05: live on `savory-gull-454`, first manager Nilesh, sticker location "Gasthaus" created. **Still to do before the pilot: add all staff on the Employees page.**

## Decision log

- 2026-09-23: MVP = clock in/out via URL on NFC sticker (not Web NFC), worker self-view, manager live view, hours table, audited edits, .xlsx export. Pay and schedules parked until after the 2-month pilot.
- 2026-09-23: Building solo. Live dashboard (item 7) can slip past launch if time is short.
- 2026-10-31: `middleware.ts` → `proxy.ts` (Next 16 renamed the file convention; same job). Added small shared components `RoleGate` (client-side role redirect) and `SignOutLink`.
- 2026-11-04: Clerk = email code only (no password, phone or social). Clerk JWT template `convex` (claims: aud, name, email, email_verified) was created via the Clerk API because the Convex integration hadn't created it; `ConvexProviderWithClerk` requests it on every call.
- 2026-11-04: Vercel uses the **dev** Convex deployment + Clerk dev app for testing (plain `npm run build`, `NEXT_PUBLIC_CONVEX_URL` set in Vercel). Switch to Convex prod (`npx convex deploy --cmd 'npm run build'`) + Clerk prod before the real pilot. Work reaches the default branch via PRs that Nilesh merges.
- 2026-11-04: Live at https://hr-tappa.vercel.app (Vercel project `hr-tappa`, production branch = GitHub default branch). Env vars in Vercel: `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` (sensitive).
- 2026-11-04: Step 4 rules: emails are unique (sign-in matches by email); changing an employee's email unlinks their Clerk account so they must sign in with the new one; a manager can't deactivate themselves or remove their own manager role (prevents lock-out). `RoleGate` now calls `linkMe` itself when the user isn't linked yet, so a first sign-in that starts on a deep link (e.g. `/tap?t=…`) stays on that page. Added `lib/errors.ts` (shows ConvexError text) and `components/admin/AdminNav.tsx`.
- 2026-11-04: Step 5 (`shifts.tap`): a tap when the open shift is older than 12h (forgot to clock out) starts a **new** shift and leaves the old one open + flagged for the manager, instead of recording a fake ~24h shift. This briefly allows two open shifts for that employee until the manager fixes the old one (rule 10 still applies to manual edits). After a tap, `/tap` drops `?t=` from the address bar so a refresh can't toggle again. `RoleGate` waits for Convex auth before deciding (fixes a race that bounced deep links to `/`). Idea parked for after the pilot: location checks / auto clock-out (needs a native app; conflicts with rule 9).
- 2026-11-05: Step 6 (`/me`, `shifts.mine`): shows the last 6 weeks of the worker's own non-voided shifts. Weeks run Monday–Sunday in Berlin time; a shift counts towards the week/month of the Berlin date it started (rule 3). Totals include the current shift up to now (display-only clock in `lib/useNow.ts`, refreshed every 30 s); a forgotten open shift (>12h) counts 0h and 0 days and shows a "your manager will fix it" note. Manager changes show as "Added by manager" / "Changed by manager" with the reason; the manager's identity isn't exposed to workers.
- 2026-11-05: Step 7 (`/admin`, `shifts.openNow`): live list of all open, non-voided shifts. "Needs attention" = open > 12h, or the employee was deactivated while still clocked in; "In now" = the rest. Nothing is closed automatically; fixing comes in step 9 (Hours page). `openNow` loops over employees with the `by_employee_open` index (~50 lookups) instead of scanning all shifts.
- 2026-11-05: Step 8 (`/admin/hours`, `shifts.list`): date range = Berlin calendar dates (default this week, Mon–Sun; presets this/last week and month; max 3 months). The server loads a generous UTC window (`utcWindowForDates`) and keeps shifts whose **Berlin start date** is in range, so no offset maths (rule 3). `lib/time.ts` is shared by the app and Convex. Totals count closed, non-voided shifts only; open shifts are listed but not counted; voided ones are hidden unless "Show voided entries" is ticked. Night shifts show the end time with "+1".
- 2026-11-05: Step 9 (`shifts.edit`, `shifts.addManual`, `shifts.voidShift`; `ShiftDialog`, `VoidDialog`): managers type Berlin date + "HH:mm"; the **server** converts with `berlinToUtc` (Intl-based, no hard-coded offsets; rejects the hour skipped in March), so the browser's clock/time zone never matter. Rule 10 is checked on the server, plus: no times in the future, and a shift can only stay open if it started ≤ 12h ago (so forgotten shifts must get a clock-out). First edit copies `originalClockIn/Out` (an originally open shift keeps `originalClockOut` empty); later edits keep them. Voiding sets `voided` + audit fields; voided shifts can't be edited and no longer block overlaps. Dashboard "Needs attention" rows have a **Fix** button that opens the same dialog. Reasons have one-tap suggestions but are always required.
- 2026-11-05: Step 10 (`lib/export.ts`, `exceljs@4.4.0`): "Export to Excel" on the Hours page downloads exactly what the table shows (range, employee, voided setting). Built in the browser; exceljs is loaded only on click. Sheet "Shifts": real Excel dates (`dd.mm.yyyy`), Berlin `HH:mm`, "(+1)" for night shifts, **decimal hours stored exactly** (shown with 2 decimals, so Excel sums match the totals), duration text, Tap/Manual, notes (reason, editor, "was …"). Voided rows (only if shown) are struck through with no hours; open shifts have no hours. Sheet "Totals": per employee + Everyone. File name `hours_<from>_to_<to>[_name].xlsx` (umlauts/ß made ASCII). `npm audit` notes a moderate advisory in exceljs's `uuid` dependency (not used for export); older findings in other packages are a separate task.
- 2026-11-05: **No spending until the owner approves the prototype.** So the pilot runs on free tiers: Convex production deployment (free) for real data, and the Clerk **development** instance on `hr-tappa.vercel.app` (free; capped at 100 users, which covers ~50 workers; shows a "Development mode" label). Clerk production needs an owned domain (~€10–15/year); when funded: buy the domain, create the Clerk production instance, swap the 3 keys in Vercel + `CLERK_JWT_ISSUER_DOMAIN` in Convex. Workers then sign in once more (Clerk accounts don't move between instances; our `linkMe` re-links them by email).
- 2026-11-05: Sticker page (`convex/locations.ts`: `current`, `create`, `rotateToken`; manager-only). The token generator moved to `convex/lib/tokens.ts` (shared with the seed). The link is built from the site's own address, so it's right on any deployment. "Make a new link" asks first; the old link then shows "This sticker isn't working". Linked from a dashboard card rather than the nav, so the nav still fits a 360px phone.
- 2026-11-05: Dependencies (pre-pilot B): Next.js + eslint-config-next 16.3.6 → **16.4.5** (fixes 2 critical RCE + high advisories, all ≤ 16.4.0); `shadcn` CLI moved to devDependencies (only used to add components; `globals.css` still imports its CSS at build time); `npm audit fix` for the rest. `npm audit --omit=dev`: 20 findings (1 critical, 8 high) → 2 moderate, both `uuid` inside exceljs; exceljs only calls `uuid.v4` (the advisory is about v3/v5/v6), and the only "fix" is a major downgrade, so it stays. Re-check `npm audit --omit=dev` before the pilot starts.
- 2026-11-05: Go-live (pre-pilot C): `vercel.json` build command runs `npx convex deploy --cmd 'npm run build'` only when `VERCEL_ENV=production` (live site → Convex **production**); previews use plain `npm run build` with the dev `NEXT_PUBLIC_CONVEX_URL` (scoped to Preview/Development). `CONVEX_DEPLOY_KEY` (production key) is Production-only in Vercel. A new production database is bootstrapped with `setup:firstManager` (internal; refuses once a manager exists), then the manager creates the sticker link and adds employees in the app.
- 2026-11-05: **Visual style from the Hotel Rennschuh reception app** (same hotel), adapted for HR-Tappa; see section 8. Kept English-only (no DE | EN switch). Implemented in the theme (`app/globals.css` tokens, `--radius: 0`, `label-mono`, `live-blink`, reduced-motion rule) and shadcn parts (buttons/inputs/selects ≥ 44px, square mono badges, `brand` variants, mono table headers), plus `BrandBar`, boxed `AdminNav` tabs, the dashboard numbers strip, the maroon/black tap poster and `LoadingBlocks`. Clerk's sign-in box is themed with `appearance.variables` (square, ink primary).
- 2026-11-05: Usability pass (from a screen-by-screen review at 390px): **W1** sign-in page explains "sign in once with the email your manager added; after that a tap is enough" + loading state; Clerk form enlarged via `appearance.elements` with Tailwind `!` classes (Clerk caps field height at 36px, hence `max-h-none!`). **W2** tap results show the person's name + "Not you? Sign out" (shared/borrowed phones). **W3** own icon (`app/icon.svg`, `app/apple-icon.png`; contactless waves on #047857), default favicon removed. **M1** Hours on phones = cards grouped by day (`components/admin/HoursCards.tsx`, shares `ShiftNotes`/`OutTime` with the laptop table); table only from `sm`. **M2** From/To dates behind "Custom dates" (always shown for a non-preset range). **M3** (done): search on Employees (name or email; ignores capitals, accents and ß→ss) with an "x of y" count and "Clear search". **M4** (done): laptop Hours table prints the date once per day (screen readers still get it on every row), a firmer line where a new day starts (on the cells: borders on `<tr>` lose in collapsed tables), and quiet ghost Edit/Void (44px; Void turns maroon on hover). Phone Hours cards follow the Hotel Rennschuh ruled-list style (black rule per day, mono date).
- 2026-11-05: **Two places: Gasthaus and Hotel** (Nilesh's decision; replaces "multiple locations: out of scope"). Each place is a `locations` row with its **own sticker** (`/admin/sticker` lists every place, "Add a place", per-place "Make a new link"), so `shifts.locationId` records where each tap happened. Employees also get an optional **home place** (`homeLocationId`, "Works at"), used to group and filter staff; people can still tap in at either place (dashboard shows "Usually Hotel" when someone helps out elsewhere). Employees page is split into **Managers** and **Workers** with a "Works at" filter; dashboard "In now" is grouped by place; Hours has a "Worked at" filter, a Place column/line, and the Excel export has a Place column (file name gets the place). "Add shift" asks where they worked (defaults to the person's home place). Edits keep the place unchanged.
- 2026-11-05: **Demo data** (`convex/demo.ts`, `npx convex run demo:refresh`): 21 fake people (3 managers, 18 workers incl. 1 deactivated) at Gasthaus and Hotel, 3 weeks of shifts incl. a night shift, a forgotten clock-out, an edited, a manual and a voided shift. **Test (dev) database only**: it refuses on production (`savory-gull-454`). Re-running removes the previous fake people (emails `@example.com`) and their shifts, then recreates them, so "In now" matches the time of day; it hard-deletes only those fake rows. Vercel previews show this data.
- 2026-11-05: Place filter = just the places (**Gasthaus | Hotel**), no "All places" or "Not set" button (Nilesh's call): tap a place to filter, tap it again to show everyone (the label then says "tap again for all"). Every employee must have a place: "Works at" is required in the Add/Edit dialog (older entries show "Place not set" until edited). The server still accepts no place, so old rows stay valid.
- 2026-11-05: **Shift planning + three roles** (Nilesh: "the whole idea should be a shift management application"). Roles: `admin` (owner, everything; the old "manager" pages are now admin-only), `manager` (plans the rota; lands on `/rota`, menu = Rota only), `worker`. Auth helpers `requireAdmin` / `requirePlanner` replace `requireManager`. Existing managers are switched to admin once with `setup:makeAdmin` (refuses if an admin exists); `setup:firstManager` now creates an admin. **Rota** (`convex/rota.ts`, `/rota`, `components/rota/PlanDialog.tsx`): one week (Mon–Sun) and one place at a time; laptop = grid people × days with planned hours per person and people per day; phone = one list per day. Plan with + (or "Plan a shift"), quick picks (Early/Lunch/Late/Evening/Night) or typed times; end ≤ start = ends next day; max 16h; nobody planned twice at the same time at any place (server check). People from the other place can be planned too (their plans elsewhere show dashed). Plans are a separate table, so they never change worked hours; removing a plan really deletes it (rule 6 is about `shifts`). Admin dashboard shows **Today's rota** per place with "In now". First version only: no planned-vs-actual, no publish step, workers don't see the rota yet. Nav tab "Employees" renamed **Staff** (4 tabs must fit 360px).
- 2026-11-05: **TEMPORARY demo tabs** "Demo · view as Admin | Manager | Workers" (`components/DemoBar.tsx`, `lib/demoView.ts`, `/demo/worker`): only for admins on the **test** database (`demo.enabled` checks the deployment on the server, so the live site never shows them). Manager view = the manager's menu on `/rota`; Workers view = the real "My hours" screen (`components/MyHoursView.tsx`, shared with `/me`) for a chosen demo worker via admin-only `shifts.mineOf`. Remove before the pilot ends. Demo data now includes this and next week's rota.
- 2026-11-06: **Layout by audience** (Nilesh: workers mostly on phones, admins/managers mostly at a desk). New `components/admin/AdminShell.tsx` (replaces `AdminNav`): from 1024px a fixed left sidebar (Dashboard, Rota, Hours, Staff; "Setup → Sticker links"; name, role and Sign out at the bottom), content full width; below that the old brand bar + 4 boxed tabs. `PageHeader` on every admin page. Dashboard: 3 numbers (In now, Needs attention, Planned today) + "See hours" / "Plan the rota", work on the left, today's rota and stickers on the right (from 1280px). Hours: one filter toolbar; totals above the table in columns, as a sticky right panel only from 1536px (at 1440px it squeezed the table and cut off Edit/Void). Staff: Email gets its own column from 1024px (removed again on 2026-11-06, see below). Rota: full width, person column pinned. Sticker links: places side by side. Worker "My hours": Sign out moved into the top bar; two columns from 768px. Checked with sample data at 360/390/1024/1100/1440/1600/1920px: no sideways scrolling, tap targets ≥ 44px.
- 2026-11-06: **"Rota" renamed "Schedule"** in everything users see (Nilesh: "rota" sounds complicated): menu, page title, dashboard ("Plan the schedule", "Today's schedule", "Open schedule"), role descriptions, the week error message. Route `/rota` → `/schedule`, with a permanent redirect in `next.config.ts` so old links keep working. Code names stay (`convex/rota.ts`, `api.rota.*`, `components/rota/`, table `plannedShifts`), because renaming them only changes the API, which nobody sees.
- 2026-11-06: **Both sites stay in step** (Nilesh: "make it on both sites"): after each merge to the default branch (live), the test-site branch `claude/laughing-feynman-f9aii6` is fast-forwarded to the same commit; see section 9. First done for the layout + Schedule changes (2ee2f23 → 02a4678).
- 2026-11-06: **Jobs** (Nilesh: roles overlap, "manager can work in reception, housekeeping can work in hotel kitchen, hotel kitchen can work in Gasthaus"). A job (`jobs` table) is what someone does, separate from the app role (Admin/Manager/Worker = what they can open). Each person has a **usual job** (`employees.jobId`, "Usual job" in the Staff dialog, shown under the name); each **planned shift has its own job** (`plannedShifts.jobId`), which starts as the person's usual job and can be changed per shift ("Job for this shift"; the dialog says "Not their usual job" when different). Anyone can be planned for any job at either place. The Schedule groups people by usual job (this place's jobs first); a shift for another job shows that job on the chip (e.g. Felix "CHEF" in the Gasthaus). Setup → **Jobs** (`/admin/jobs`, admin) adds, renames and removes (archives) jobs; on an empty list one tap adds the standard list: Gasthaus = Head Chef, Chef, Support Chef, Dish Washing, Service; Hotel = Reception, Housekeeping, Hotel kitchen, Breakfast service, Office, Hausmeister. Dashboard "Today's schedule" shows each shift's job. Demo data uses Nilesh's real Gasthaus list (Oliver Head Chef; Stefan, Leon Chef; Noha Support Chef; Nilesh, Mandala, Dev Dish Washing; Martin, Quina, Renn Service) with made-up emails, plus Hotel staff and overlaps. Worked hours (`shifts`) have no job yet.
- 2026-11-06: **Staff notes** (Nilesh: "managers can make a note of things about this staff"). `employees.note` (optional, max 500 chars) for things like "No late shifts on Fridays". Admins write it in the Staff dialog ("Note (optional)"); managers, who don't see the Staff page, tap a person's name on the Schedule to read or change it (`employees.setNote`, `requirePlanner`). The note shows under the name on Staff and on the Schedule, and in the plan dialog for the chosen person. Workers never see notes (`employees.me` doesn't return them); the UI asks to keep notes to work facts. Also: the Staff tables use fixed column widths, so Admins, Managers and Workers line up.
- 2026-11-06: **Staff table without email** (Nilesh: "no need for email in table, that can be moved inside edit"). Columns: Name (+ note) | Works at | Status | actions, fixed widths so all three groups line up at every width. The email is in the Edit dialog; search still finds people by email.
- 2026-11-06: **Several places per person, staff status, Hours filters on one line** (Nilesh). (1) "Works at" is a set of places shown as tags (`employees.locationIds`; `homeLocationId` stays = the first, for older code; `convex/lib/staff.ts` `placesOf()` reads both). The Staff dialog uses tap-to-toggle place buttons; at least one place required. A person appears on the Schedule of every place they work at; the dashboard only says "Usually …" when someone taps in at a place that isn't theirs. (2) **Status** (`employees.status`): Working, On vacation, Sick, Day off, Training (missing = Working), separate from Deactivated (can't sign in). Admins set it in the Staff dialog; managers in the Schedule person dialog (tap the name; `employees.setStatus`, `requirePlanner`). Shown as a word tag on Staff and the Schedule; the plan dialog warns when the chosen person isn't Working. No dates yet (e.g. "vacation until …"). (3) Hours: the date presets are a **Period** dropdown (This week, Last week, This month, Last month, Custom dates → From/To appear next to it), and Worked at, Period, Employee and Show voided sit on one line (`DateRangeFilter` renders with `display: contents`). Demo data: Oliver is the Gasthaus manager, Sabine removed; admins Nilesh, Maya, Katharina; a third place **Office** on the test site (Nilesh = Gasthaus + Hotel + Office); examples of Sick, On vacation, Training.
- 2026-11-07: **Jobs page removed** (Nilesh: "remove the jobs tab"). No `/admin/jobs`, no Setup → Jobs link, no Jobs button on the dashboard; the public `jobs.create/update/archive/addStandard` mutations are gone. Jobs themselves stay (usual job in the Staff dialog, job per planned shift, Schedule grouped by job). The fixed list is added once per database with the internal `jobs:seedStandard` (`npx convex run jobs:seedStandard --prod`); the test site gets it from `demo:refresh`. Changing the list now means a code change.
- 2026-11-07: **Sidebar sign-out icon** (Nilesh): a 44px sign-out icon (lucide `LogOut`, labelled "Sign out") sits on the same line as the name and role at the bottom of the sidebar, replacing the text link below them. The test-site demo strip now sits above the page column instead of above the sidebar: before, the screen-tall sidebar started below the strip and its bottom (with Sign out) was cut off.
- 2026-11-07: Sidebar: **Setup (Sticker links) moved to the bottom**, just above the name/role/sign-out block (Nilesh). Demo data: Oliver is an **admin** (Gasthaus), Stefan and Martin are the Gasthaus **managers**.
- 2026-11-07: **Demo team per Nilesh's description**: admins Katharina (owner) and Maya work only in the **Office**; Nilesh (Gasthaus + Hotel) and Oliver (Gasthaus) are admins too. Gasthaus managers Stefan and Martin; Hotel managers **Sabrina and Angie** (no usual job yet). Receptionists (Marie Koch, Ivan Petrov) are **workers** with the job "Reception". Mandala and Renn work at Gasthaus + Hotel (Mandala taps in / is planned in the Hotel kitchen every 4th day). Removed: Sabine Krüger, Katrin Vogel, Felix Richter, Thomas Neumann.
- 2026-11-07: Staff list shows **no job line under names** any more (Nilesh: remove "Office", "Dish Washing", "Head Chef" under every person); the usual job is still in the Edit dialog and drives the Schedule grouping. Demo: Sabrina and Angie work at Hotel + Office.
- 2026-11-07: **Colour-coded tags** (Nilesh: "guesthouse has one color, hotel has one color"; and the status column too). See section 8. Used on Staff (Works at, Status) and the Schedule (status tag). Soft tints with dark text, square, word always shown.
- 2026-11-07: **Worker calendar** (Nilesh: workers should see future shifts; a calendar shows future and past best; what a manager schedules must show in the worker's calendar). `components/WorkerCalendar.tsx` in "My hours" (`MyHoursView`, so the demo Workers view shows it too): "Next shift" in words, a month grid (Mon–Sun, ‹ › for other months), planned shifts as tinted bars in the place's colour (start time from 768px), worked days as a black square, tap a day for details in words (Planned 16:00–23:15 · Gasthaus · Service; Worked 16:02–23:20 · 7h 18m). Data: `rota.myCalendar({from,to})` (`requireEmployee`, own data only, max 6 weeks) and admin-only `rota.calendarOf` for the demo. Convex queries are live, so a shift planned, changed or removed on the Schedule appears in the worker's calendar within a second, without reloading (tested with two tabs). Workers see their own plans' place and job, never notes.
- 2026-11-07: **Schedule: Week | Month view and jump to a date** (Nilesh: see weeks beyond the current one, "a detailed calendar view"). The header says where you are ("This week", "Next week", "In 2 weeks", "Last week", "3 weeks ago" + dates); ← / This week / Next → step by week (or by month in Month view); "Go to date" jumps to the week/month containing any date. **Month view** (`components/rota/MonthView.tsx`, `rota.month`, `requirePlanner`, max 6 weeks): a Mon–Sun grid for the chosen place, each day lists start time + name (up to 5, then "+N more") and a count; phones show only the count. Clicking a day opens its week, where shifts are planned and changed (the month is an overview, not an editor). Demo data now plans 4 weeks ahead.
- 2026-11-07: **Split days** (Nilesh: some people work in both places on one day, e.g. 08:00–13:00 Hotel and 18:00–22:00 Gasthaus). Taps, worked hours, Hours, Excel and the dashboard already handled several shifts a day. Schedule: click a planned shift → **"Plan another shift this day"** opens a new plan for the same person and day (the server only refuses overlapping times); the + stays for empty days. (An inline "+" next to each shift was tried and dropped: there's no room beside the times in narrow day columns.) The week table's minimum width went from 56rem to 66rem so times never spill out of their boxes; below that it scrolls sideways with names pinned. Worker calendar day details are now in time order (planned 08:00, worked 08:04, planned 18:00, worked 18:04). Demo: Renn works a split day every third day (Hotel Breakfast service + Gasthaus Service), planned and worked.
- 2026-11-07: **10-hour daily limit** (Nilesh: German law, end times vary with the workload; flag it, don't stop it, and someone fills it in by hand). Legal facts checked: ArbZG §3 = 8h, up to 10h a working day (12h only via collective agreement/emergencies); breaks §4; 11h rest §5 (hotels/restaurants 10h with compensation). Built (`lib/worktime.ts`, `dayChecks`, `shifts.longDays`, `shifts.confirmLongDay`, `components/admin/LongDayDialog.tsx`): day total = all non-voided shifts that started that Berlin date at any place, a running one up to now. **Never cut** (core rule 11). Dashboard "Needs attention": live "Almost 10 hours … reaches 10h at 20:05" from 9h30 and "Over 10 hours … since …", plus finished days over 10h in the last 31 days as "needs check" with **Check** → shifts + total + required reason (Busy evening / Private party / Staff shortage / Event) → Confirm (who/when/why stored; fix wrong times on Hours instead). Hours: OVER 10H tag on every shift of that day (maroon until confirmed) with "needs check" or "confirmed: reason · name"; Excel notes say the same. Worker: tap-out screen "You worked 10h 40m today, over the 10-hour limit. Your manager will check it."; tap-in on a second shift "Today so far: 7h. Max. 3h more today"; My hours note from 9h30. No check when planning (Nilesh's choice); rest-time (11h) and breaks not built yet.
- 2026-11-07: **One rule for every dialog** (Nilesh: modals must not spill out, make them wider, same rule everywhere): in `components/ui/dialog.tsx` the popup is at most the screen height minus 2rem and scrolls inside, is 576px wide from 640px (full width minus 1rem each side on phones), and the footer (Save/Cancel) is sticky at the bottom with a solid background. Per-dialog width/height overrides removed. Checked: Staff edit/add, Hours add/edit/void, Plan a shift, person status/note and the long-day check at 1366×768 and 390×700.
- 2026-11-07: Dashboard header: **"See hours" and "Plan the schedule" buttons removed** (Nilesh); the sidebar / tabs already lead to Hours and Schedule.
- 2026-11-07: **Demo data = only Nilesh's real names** (Nilesh: remove all placeholder workers). Admins Nilesh, Katharina, Maya, Oliver; managers Stefan, Martin, Sabrina, Angie; workers Leon, Noha, Mandala, Dev, Quina, Renn (made-up emails). Removed: Marie Koch, Ivan Petrov, Hannah Wolf, Lea Klein, Aylin Öztürk, Noah Schäfer, Clara Jung, Moritz Weiß, Jana Lange. The examples moved: the manual "phone battery dead" shift is now Noha's; no deactivated-person or night-shift example any more. Live site: no job list for now (Nilesh: leave it).

- 2026-11-07: **Schedule: Person picker** (Nilesh: "a dropdown to see an individual worker and schedule their shifts"). Next to Place, a **Person** dropdown: Everyone (default) or one person from this place's list (A–Z). Week view then shows only their row (laptop) or only their shifts per day (phone, incl. their shifts at other places, dashed); the line above says "Leon: 4 shifts planned at Gasthaus this week (32h)" with **Show everyone**; + and "Plan a shift" open the plan dialog with them already chosen; the People-per-day footer is hidden. Month view shows only their shifts at this place, as times + job. Someone not on the new place's list after switching place falls back to Everyone. Frontend only (`app/schedule/page.tsx`, `components/rota/MonthView.tsx`); the week query now also loads in Month view, for the picker's list.
- 2026-11-07: **First NFC chip works** (NTAG21x, written with NFC Tools: URL record, paste the link without `https://` because the app adds it; "Empty tag" on Android = nothing written yet). **Live database reset for the pilot** (Nilesh: "remove all the data", keep the test site): internal `setup:resetForPilot` (needs `keepEmail` of an active admin and a typed `confirm`) deletes every shift, planned shift, long-day check and person except that admin (first run: live only had Nilesh and no shifts; the first chip had the test-site link and was rewritten with the live one); kept for one more reset after Nilesh tests on live; places and sticker links stay, so written chips keep working. Test site untouched.
- 2026-11-07: **Admins and managers who work shifts** (Nilesh: "I have all roles including clocking in and out"). Tapping already worked for every role (`shifts.tap` = `requireEmployee`), and they show on In now, Hours and the Schedule like anyone. New: a **My hours** link (sidebar group "You"; on phones in the top bar, since 4 tabs is the 360px limit) opens `/me` with their own hours and calendar, and `/me` shows a way back (**Dashboard** for admins, **Schedule** for managers). Those top bars use the sign-out icon so everything fits one line at 360px; workers' `/me` is unchanged.
- 2026-11-07: **Test site scrapped** (Nilesh: "the demo link is causing me a lot of confusion, scrap it"; he chose the whole test site). Only the live site remains. Removed: the demo tabs (`components/DemoBar.tsx`, `lib/demoView.ts`), the demo Workers page (`/demo/worker`), the admin-only `shifts.mineOf` and `rota.calendarOf` that fed it, and the fake-data generator `convex/demo.ts` (`demo:refresh`, `demo.enabled`). `vercel.json` turns off Vercel builds for the work branch, so no new test-site deployments; the old preview link may still open its last build (behind the Vercel login) until it is deleted in Vercel. The dev Convex database still has the old fake data; it is only used for local development now.
- 2026-11-07: **NFC field test passed** (roadmap 11). Lessons for writing chips: NFC Tools keeps earlier records in its Write list, so a second chip got two URLs (a phone opens only the first); always clear the list so it holds one URL, check with Read (one record, last characters match Setup → Sticker links), and prove each chip with a real tap that names the place. Tap while clocked out to test a chip: a tap while clocked in clocks out whatever the chip.
- 2026-11-07: **"Not clocked in" alert** (Nilesh: what happens when someone doesn't clock in; "build A", under Needs attention). `rota.today` now also returns `tappedIn` (any non-voided shift starting from 2h before the planned start until its end), `active` and `status`. The dashboard lists everyone planned today whose start is more than **15 minutes** past with no tap as **NOT CLOCKED IN / place** (plus "Marked Sick" etc. if their status isn't Working; deactivated people are left out), with the planned time, job, "started 25m ago" or "no tap during the whole shift", and an **Add shift** button that opens the manual-shift dialog with the person and place filled in (`ShiftDialog` `defaultEmployee`). Today's schedule shows a maroon **Not in** tag on those rows. It counts towards the Needs attention number and clears by itself when they tap in or a shift is added. The 15-minute check runs on the page (a query doesn't re-run as time passes). **Needs attention is now always shown**, with "Nothing needs attention right now." when it's empty. Only works for people who are planned. Not built (Nilesh's choice for now): option B, a question on the tap screen when someone taps in long after their planned start.
- 2026-11-07: **Tap screen redesigned as a receipt** (Nilesh: "can we do better in terms of design"). Left-aligned, read top to bottom: square stamp (check / sign-out icon, no round badge) + CLOCKED IN; one big number = the time of the tap, or **hours worked** when clocking out (the strip then shows In · Out · Place); the person's name; a ruled strip of facts (Place · Date); notes (forgot to clock out, 10-hour limit) as ruled blocks with a mono label. Actions moved to the bottom, in thumb reach: full-width 56px **See my hours**, then a small "Not you? Sign out"; "Are you sure?" and "Try again" buttons sit there too. Only `components/TapScreen.tsx` changed. Checked every state at 360 and 390px: no scrolling, buttons ≥ 44px.
- 2026-11-07: **UX audit + fixes for non-tech owners** (Nilesh: "a 10-year-old understands it instantly"; reports in `docs/audits/2026-11-07/`, summary in `docs/wiki/ux-audit-2026-11-07.md`). Reviewed by before/after screenshots, not on live. **Tap:** a tap at another place while clocked in elsewhere no longer clocks out silently; `shifts.tap` returns `other_place` and the worker picks "Clock out of Hotel and clock in here" or "Just clock out of Hotel" (`otherPlace` arg, server time); clock-out shows the shift's own place; double-tap asks "Clock out already?" with the safe "No, stay clocked in" as the big button; taps go over a plain HTTPS request (`ConvexHttpClient`, Clerk `convex` token, 10 s cut-off) because the live client re-sends queued mutations after reconnecting (would record a late server time); offline = "Your tap was not saved". All these screens use the receipt layout above (question screens: their two choices at the bottom, no "See my hours"). Not-registered shows the signed-in email and returns to the sticker link (`?next=`). One 10-hour wording (`dailyLimitNote`). `/me`: "Next shift" under the status, picked on the page (`rota.myCalendar` returns `upcoming`), calendar legend with place letters. **Dashboard:** "Not coming today" on Not clocked in (reason required, Undo; `plannedShifts.absence`, `rota.setAbsence`, admin); "Forgot to clock out" + "Add clock-out time"; almost/over-10h-now and no-shows of people marked Sick etc. are grey heads-ups that don't count as Needs attention; finished long days have "Review day". **Hours/export:** export first lists missing clock-outs and unchecked long days ("Fix first" / "Export anyway"); Excel marks them; deep links `/admin/hours?from&to&employee`; `shifts.dayDetail`. **Sticker page:** "Sticker not working?" checklist, "Copy for NFC Tools" (no https://), "Replace link (old sticker stops working)". **Schedule:** status/note on phones, one save (`rota.setStatusAndNote`); shifts of people not Working are outlined with the word (today on, status has no dates); counts are unique people; "Save and plan another"; Who list shows FREE / PLANNED / SICK; deactivated people get a tag and "Remove their N shifts this week" (`rota.removeMany`); week table fits 1280px; per-page tab titles. **Words (one per thing):** Staff / person (never "employee"), "What they can open in the app" (Admin/Manager/Worker) vs "Usual job", Void → **Remove** ("Show removed shifts"), "Still clocked in", "Added by hand" / "Tapped", "Add worked shift", "Places & stickers". Bugs fixed: "Nobody is clocked in" with 2 places; an early tap-in showed as both In now and Not in; split days counted twice. Not built (ask first): Copy last week, status end dates, Undo remove. **To do by Nilesh (no code):** Clerk dashboard → Sessions: longest lifetime, no inactivity timeout, so "sign in once" holds.
- 2026-11-07: **Local screenshot harness** (`npm run screenshots -- <dir>`, `docs/screenshots.md`): throwaway local Convex backend + `next dev` with a Clerk stand-in (`NEXT_PUBLIC_LOCAL_AUTH=1`, a local sign-in issuer as the local backend's `CLERK_JWT_ISSUER_DOMAIN`; both unset on live) and sample data (`convex/localSeed.ts`, internal, refuses unless local). `npm run check` = typegen + tsc + eslint. Wiki for dated decisions/lessons: `docs/wiki/`.
- 2026-11-07: **resetForPilot removed (Nilesh)**: `setup:resetForPilot` is gone from `convex/setup.ts`, so no CLI command can wipe real pilot hours (rule 6). Also: an admin can't change their **own** email (it would unlink their sign-in and lock them out); another admin changes it for them.
- 2026-11-08: **Edge-case fixes** (deep review on 2026-11-07, 48 findings, 0 critical; reports `docs/audits/2026-11-07-edge/`, wiki `docs/wiki/edge-case-review-2026-11-07.md`; Nilesh: fix all High + Medium). **Tap:** an open shift 12–16h old asks "Clock out now?" ("Yes, clock out" / "I forgot to clock out – start a new shift", `long` arg); over 16h a new shift starts as before (rule 9 unchanged: >12h open is still flagged). Each tap has a `tapId` stored as `tapInId`/`tapOutId`, so a retry never records twice; stale answers return `unchanged`. `/tap` removes `?t=` before sending and never re-sends on Back/reload. Clock-out notes a planned break in the person's schedule. **Hours:** `dayChecks.confirmedTotalMs` (a confirmed day that gets longer needs checking again; old rows count as unchecked); a running day can't be confirmed; `edit` needs `seen` (refuses if the shift changed meanwhile); unchanged times keep their seconds and overlaps compare whole minutes; October repeated 02:xx asks which one (`berlinToUtc` `first`); `shifts.history` keeps every admin change ("All changes (n)", Excel); `shifts.list` returns `{tooMany, rows}` and uses no `Date.now()`. **Dashboard/Schedule:** `rota.today({date})` from the page, so it rolls over at midnight; last night's shifts stay listed ("YESTERDAY"); "Not coming" clears when a plan's person or start changes, shows on the Schedule, and "Came after all" + Clear when they tap in; tap-to-plan matching in `convex/lib/planTaps.ts` (a shift counts for a plan only if running at its start; a gap ≥ 1h breaks it). **Access:** nobody can change their own email (ask another admin); `employees.update` keeps omitted fields; Staff dialog sends only changed fields; `?next=` must be a plain same-site path; `setup:resetForPilot` removed (Nilesh). Lesson: `Date.now()` in Convex queries caused several bugs; pass time from the page. Tests: `npm test` (vitest + convex-test, dev-only; `docs/testing.md`).
- 2026-11-08: **Visual design pass** (findings from `docs/audits/2026-11-07/visual-design.md`, checked with before/after screenshots at 390 and 1440px). Make the parts match: `Label` renders mono caps everywhere (incl. dialog labels and legends) (#15); **Working** is quiet grey text, colour only for exceptions, word still shown (#21); `/me` first screen is one ruled receipt like the tap screen: maroon status band when in, ink-ruled band when out, the tap screen's square `Stamp`, Next shift as a ruled row, week/month as a 2-up ruled strip, no `Card` (#10, #13); one row-action style for tables, `components/admin/RowAction.tsx` (ghost Edit, greyer Remove/Deactivate that turns maroon on hover) on Staff and Hours (#37); `components/StateTag.tsx` with three tones, live (black: In now, Still clocked in, Clocked in), action (maroon: Forgot to clock out, Not in, Over 10h unchecked, Urgent) and info (outline: Added by hand, Edited, Removed, Not coming), used on Dashboard, Hours, the export check, Staff, Schedule and `/me` (#24). Wraps and alignment: Schedule Hours column on one line (#1); dashboard In now and Today's schedule use a shared grid so names, SINCE and the tags line up (#2, #3); Places & stickers link boxes are always two lines tall (#4); dashboard attention items keep their buttons inside the left rule on phones (#5); Hours totals "Everyone" spans the full width (#6); the Schedule phone summary's "Status and notes" link sits on its own line (#7); tap-screen big buttons and the "Not you?" footer are left-aligned, labels unchanged (#8); other-place chips in the week grid show a 1-letter place tint + time on one line (#9). Not done (separate findings): Hours phone cards, dialog backdrop, sizes, etc.
- 2026-11-15: **Test run + two fixes** (Nilesh asked Claude to run the manual test doc). 63 browser checks on a local copy (throwaway backend + sample data, as admin / manager / worker / stranger): 62 passed. Fixed: (1) the Schedule week table made the whole page 12px wider at 768-1024px (a hidden sr-only place label was not clipped; `relative` on the scroll wrapper). (2) The convex unit tests broke after 10.11.2026: they seeded the in-memory database at the real clock and then froze the clock at that date; `seededAt` in `convex/test.helpers.ts` now seeds at a fixed earlier time first (tests only). Open (not changed): in Hours "Add worked shift", a night shift typed as 22:00 to 06:00 on one date shows a hint and a red error instead of assuming the next day (the Schedule dialog assumes it); the browser's own bubble is the only message for a too-short reason.
- 2026-11-15: **Schedule: People and Rooms above the day names** (Nilesh). In the Week view the table's top rows are **PEOPLE** (unique people planned that day at this place) and, at the Hotel only, **ROOMS / BOOKED** (hotel rooms occupied that night), directly above PERSON | MON … SUN | HOURS, in the day columns, today highlighted. The old People footer is gone (same number, now on top). With one person picked the row stays and says "Everyone" (useful to see how full a day is while planning one person). Phones: each day's header line reads "MON 16.11. · 2 PEOPLE | ROOMS 23 ✎" (or "1 shift" with a person picked). Rooms are typed in by admins and managers: tap the number (or "–") → a small number field, Enter or ✓ saves, Escape cancels, empty = not set (`rota.setRooms`, `requirePlanner`, whole numbers 0–999, valid Berlin date; returned by `rota.week`, so workers never see them). Which place has rooms is a flag, `locations.hasRooms`, not the name "Hotel", so renaming a place can't switch it off; it is set once per database with the internal `npx convex run setup:enableRooms '{"name":"Hotel"}' --prod` (the local sample data sets it). Rooms aren't used anywhere else yet (no staff-per-room advice).
- 2026-11-15: **Calendar toolbar redesign** (Nilesh: smaller footprint, nothing lost). New shared `components/DateNav.tsx`: icon-only ‹ › (lucide chevrons) around the range in the app's date style (`formatDateRange` in `lib/time.ts`: "09.–15.11.2026", "30.11.–06.12.2026", "28.12.2026–03.01.2027"; month "November 2026"), a **Today** button (replaces "This week"/"This month"; greyed with `aria-disabled` when already there, so focus stays) and an optional calendar-icon **Go to date** button that opens a visually hidden native `<input type="date">` with `showPicker()` (fallback focus + click), so no new dependency. Icon buttons: `aria-label` + native `title` tooltip (no tooltip component installed). **Schedule:** header keeps the relative words quietly ("This week", "In 3 weeks", now also "Next month", "2 months ago"); below it one toolbar section like Hours: Week|Month segmented + DateNav on the left, Place + Person (labelled, as on Hours) on the right; labels VIEW and GO TO DATE removed. Phones: Week|Month on one row, ‹ range › Today 📅 on the next (at 360px a cross-month range wraps after the dash). **Worker calendar** (`/me`): same DateNav (month, + Today, no Go to date). Left alone: Month view (no own nav, uses the Schedule toolbar) and Hours Period/From–To (a range filter with visible typed dates, not step-by-step navigation). Screenshot harness: extra widths `--viewports phone360,w768,w1024,w1280`.
- 2026-11-15: **Plan a shift dialog: fields, break shift, open end** (Nilesh). Header: the place as its colour tag + the day in bold. **Who | Day** side by side from 640px (stacked on phones). New shared fields, no dependency: `components/fields/DateField.tsx` ("Mon 09.11.2026" + ‹ › a day + the browser's own calendar via a hidden date input and `showPicker()`, as in DateNav; ← → step a day) and `components/fields/TimeField.tsx` (24h text field: "17", "1730", "17:30", "5:30" become HH:mm on leaving the field, clear error otherwise; a clock button or ↓ opens a 15-minute list near the value or the start, end list with hints "5h", "8h · +1 day"; role=combobox/listbox, ↑ ↓ Enter, Escape closes only the list). Parsing in `lib/timeInput.ts`. **Quick picks per place** in `lib/quickPicks.ts` (by place name; others keep Early/Lunch/Late/Evening/Night): Gasthaus = Morning 10:00–14:00, Evening 18:00–22:00, **Break shift** 10:00–14:00 + 17:00–21:00. **Break shift**: "Add second part (after a break)" shows a second Start/End; saving sends `rota.add` with `second`, which checks both parts (each against other plans, and part 2 must start after part 1 ends) and saves both or neither, same job; server errors start with "First part:" / "Second part:" and show under that part. Changing a planned shift still changes one shift ("Plan another shift this day" stays). **Open end**: "End not fixed" next to End → `plannedShifts.openEnd` while `end` stays required as the expected end (prefilled start + 4h, label "Expected end"), so overlaps, hours, planTaps and the dashboard keep working. Shown as "17:00–open" on the week grid, phone list, Month view (also for Everyone), dashboard Today's schedule / Not clocked in and the worker calendar / Next shift (`lib/plan.ts`); planned-hour totals with one get "~". **Hours "Add/Edit worked shift"** uses the same DateField/TimeField (date over time on phones); server-side `berlinWallToUtc` and the October "which 02:xx" question unchanged. Left alone: Hours Period From/To (a range filter, typing two dates is the job) and DateNav's go-to-date (already a hidden picker). Sample data: Stefan's break shift and Leon's 18:00–open on Friday, Quina's open end today, Sabrina 17:00–open tomorrow.
- 2026-11-15: **Night shifts in Hours "Add / Edit worked shift"** (open since the test run). The dialog has one **Date** (the day the shift started, rule 3) and Clock-in | Clock-out times; a clock-out that isn't after the clock-in means the **next day**, as in the Plan dialog ("+1 day" next to Clock-out, the time list shows "8h · +1 day", the summary says "ends the next day (dd.MM.yyyy)"). The server decides the same way (`berlinEndToUtc` in `lib/time.ts`, used by `shifts.addManual` / `shifts.edit`), comparing real moments, so the October night (02:30 summer → 02:15 winter time) stays on one date; the "which 02:xx" question works for both times, max 16h, no future, overlap, reason and audit unchanged. A clock-out date sent as the next day (older pages) still works. Editing a night shift prefills the start date and both times and saves unchanged (seconds kept).
- 2026-11-15: **Deactivated people leave the Schedule** (Nilesh). Week + Month view, Person picker, the plan dialog's Who list, People counts, planned hours, dashboard Today's schedule and Not clocked in leave out deactivated people and their plans (`rota.week` / `month` / `today` filter on the server). Deactivating (`employees.setActive`) **deletes their planned shifts that start from now on** (plans aren't worked hours; rule 6 is about `shifts`, which stay); past plans stay in the database, hidden; reactivating restores nothing. The Staff deactivate dialog says "Their N planned shifts from now on will be removed from the schedule." (`employees.plannedFrom`, admin, `from` = when the dialog opened) and the toast confirms the number. Removed: the DEACTIVATED tag and chips on the Schedule, "Remove their N shifts this week" and `rota.removeMany`. Hours and the Excel export are unchanged for deactivated people.
- 2026-11-15: **Colour-coded planned shifts on the Schedule** (Nilesh; a colour exception like the tags in section 8). Planned shift boxes are soft **green** (`PLAN_OK`, dark green text) when nothing needs doing and **orange** (`PLAN_REPLAN`, saturated fill + burnt-orange border, dark text) when they need re-planning, always with the word: "SICK · REPLAN", "ON VACATION · REPLAN", "DAY OFF · REPLAN", "TRAINING · REPLAN" (status not Working, from today on, as before) or "NOT COMING · REPLAN" (+ the reason underneath). Green again once the shift is handed to someone else or the status is back to Working. Used on the week grid, the phone day list and Month view entries (left bar); a legend "■ Planned ■ Needs re-planning" sits above the table (both views). The orange is much stronger than Training's pale peach tag and Gasthaus' ochre, so places, statuses and replan never look alike (Training unchanged). Kept: other-place chips (dashed + place letter), "17:00–open", today's column. Not changed: dashboard Today's schedule (a list with its own tags) and the worker calendar (place colours).
- 2026-11-15: **Toolbar range in plain words** (Nilesh: "09.–15.11.2026" is hard to read). `formatDateRange` now gives "9 – 15 Nov 2026", "30 Nov – 6 Dec 2026", "29 Dec 2025 – 4 Jan 2026" (English short month from Intl, no leading zeros); Month stays "November 2026". DateNav shows it in the normal sans font (not mono caps) so it reads like a sentence. This is Nilesh's choice for the toolbar range only; the dd.MM.yyyy rule (section 8) stays everywhere else.
- 2026-11-15: **Schedule header without the explanation** (Nilesh). The line "Who works when, one place at a time. Click a shift…" (and its one-person and Month variants) is gone at every width; under the title there is only where you are and its dates: "THIS WEEK · 9 – 15 Nov 2026", "NEXT MONTH · December 2026" (relative words in mono caps, dates in the readable toolbar format). The browser tab title stays "Schedule".
- 2026-11-15: **Schedule: no summary sentence above the table** (Nilesh). "Gasthaus this week: 33 shifts · 7 of 7 people planned · …" is gone (laptop and phone), and so is the one-person line with "Show everyone": the Person picker's **Everyone** is the way back. The day counts (PEOPLE row) and per-person HOURS column stay. Phones keep a separate "Status and notes" link to the people list below the days.
- 2026-11-15: **Rooms above People** (Nilesh). At the Hotel the week table's top rows are now **ROOMS / BOOKED**, then **PEOPLE**, then PERSON | MON … SUN | HOURS; on phones each day header reads "ROOMS 23 ✎ | 2 PEOPLE". Still editable in place, still only where `locations.hasRooms`; labels unchanged.
- 2026-11-15: **Schedule round 3** (Nilesh). (1) Week table rows read **ROOMS BOOKED** (no subtitle) and **STAFF ON** (was People; "Everyone" under it with one person picked); phone day headers "23 ROOMS ✎ · 2 STAFF ON"; Month view says "staff on" too. (2) The "■ Planned ■ Needs re-planning" legend is gone (both views; the word is on every orange shift). (3) Plan dialog **Who list = names only**, A–Z (no FREE / PLANNED / "(Hotel)"); once a person is chosen a **Note** under the place and day says what the list used to: "Angie Braun is already planned 17:30–00:30 at Hotel that day.", "They are marked Sick right now (no end date)…", "They usually work at Hotel." (maroon rule when it's a warning). Days outside the loaded week are fetched in the dialog, so the note always knows. `rota.week` `staff` now carries `placeIds` and `note`; the staff note shows as "Their note:". (4) **Exception to section 8 (Nilesh's explicit choice):** the Plan dialog's main button ("Plan shift" / "Plan both parts" / "Save") is maroon (`variant="brand"`). Only there; the new header button stays black. (5) Other-place chips in the week grid and one person's phone list: **dashed green border** (`PLAN_ELSEWHERE`, no fill) = planned elsewhere; letter + time unchanged. (6) **"Create new schedule"** (black, right of the Schedule title; full width under it on phones; `PageHeader` actions are full width on phones): the same Plan dialog with nothing chosen and a **Place** picker (place colour tags, default = the place shown); Day = today if on screen, else the first day shown. After saving a plan that isn't on screen (other place, week/month, or another person picked) the toast says where and has **Show**, which switches the Schedule there.
- 2026-11-15: **"Create new schedule" is maroon too** (Nilesh): `variant="brand"`, same exception to section 8 as the Plan dialog's main button (supersedes "the new header button stays black").
- 2026-11-15: **"Create new schedule" renamed "Plan schedule"** (Nilesh). Same button (+ icon, maroon, right of the Schedule title), same dialog and behaviour; screenshot steps updated. Older entries above keep the old name.
- 2026-11-15: **New place colours** (Nilesh's choice). Gasthaus = terracotta/clay (`#EFD5C2` fill, `#B5693F` border, `#6B2F12` text), Hotel = sage/olive (`#E0E6D2`, `#8A9868`, `#3A4521`); Office plum unchanged; text on tint ≥ 7:1 (AA needs 4.5). Earth tones are muted and yellow-grey, so to keep places, shifts and statuses apart the Schedule shift colours moved the other way: planned `PLAN_OK` = cool mint-emerald (`#D2F1E4` / `#3FA57B` / `#0A4A35`), `PLAN_ELSEWHERE` = dashed `#2E9268`, `PLAN_REPLAN` = brighter signal orange (`#FFA552` / `#C2410C` / `#3A1204`); **Training** tag moved from peach to amber (`#F6EBB8` / `#C9A227` / `#574200`), since peach sat next to the clay. One spare place tint changed from olive to steel teal. All in `components/admin/StaffStatus.tsx` (Staff tags, Schedule chips/letters, Plan dialog place picker, worker calendar bars + legend).
- 2026-11-15: **Plan dialog Place picker = an even segmented pair** (Nilesh). Equal-width columns (gap 12px like Start | End), 44px tall, same padding and weight for both; the tick has its own fixed slot so the word never moves; selected = ink outline inside the border + tick (no size change), unselected keeps full contrast (no fading).
- 2026-11-15: **Hours renamed Timesheet, rebuilt on the Schedule pattern** (Nilesh). Everything users see says **Timesheet** (sidebar, phone tab, title, browser tab, the long-day check's "fix the times on the Timesheet" link); "hours" as a unit stays ("8h 29m", "My hours"). Route `/admin/timesheet`; `/admin/hours` redirects permanently with its query (`from`, `to`, `employee`), list in `lib/redirects.ts` (used by `next.config.ts`, with `/rota`; tested in `lib/redirects.test.ts`). Code names stay (`shifts.*`, `HoursCards`, `downloadHoursXlsx`). Excel file `timesheet_<from>_to_<to>[_place][_name].xlsx`; sheets stay **Shifts** and **Totals** (they say what's inside). **Header** like the Schedule: "THIS WEEK · 9 – 15 Nov 2026" / "LAST MONTH · October 2026" (custom: just the range), no explanation; actions **+ Add worked shift** (maroon, `variant="brand"`, same exception as "Plan schedule"; first and full width on phones) and **Export to Excel** (outline, download icon, left of it). **Toolbar** like the Schedule: Week | Month | **Custom** (shared `components/Segmented.tsx`, Schedule uses it too) + DateNav (‹ range › Today, Go to date); Custom shows From / To `DateField`s instead (max 3 months unchanged; switching back opens the week/month of From). Right side: **Place** as colour tags with an ink outline + tick (`PlaceFilter look="tags"`; tap again for all), **Person**, and a quiet "Show removed shifts". A link's range opens as Week or Month when it is exactly one, else Custom. Relative words shared in `lib/time.ts` (`relativeWeekLabel`, `relativeMonthLabel`). **Totals** = a ruled strip (no card), "N WITHOUT CLOCK-OUT · NOT COUNTED" on its heading line. **Table**: place as its colour tag, "· Today" on today's date. **Phones**: one list per day like the Schedule (day header with the day's counted hours on the right), place tag, `RowAction` Edit/Remove. `DateRangeFilter` (Period dropdown) removed. Phone tabs: padding 6px below 400px so Dashboard/Schedule/Timesheet/Staff fit 360px. Edit/add/remove, long-day checks, export check, history, night shifts and the October question are unchanged (same dialogs and functions).
- 2026-11-15: **Compact calendar toolbars** (Nilesh: "these filters are taking too much space"). Timesheet and Schedule toolbars are **one row from 1280px** (period/view + DateNav left; place, person and, on the Timesheet, "Removed" pushed right), up to two rows below that, stacked on phones (no sideways scroll at 360/390). The visible PLACE / PERSON labels are gone (screen-reader labels stay; the place hint "tap again for all" is the chosen tag's tooltip). `PlaceFilter hideLabel`: tighter tags (14px text, 44px tall), the tick shows only on the chosen place (no empty slot). Person select 144px, 14px text. DateNav's range box fits its text (min width 9.5rem so "9 – 15 Nov" ↔ "30 Nov – 6 Dec" doesn't jump); Today and the Segmented choices use 14px text. "Show removed shifts" is a checkbox labelled **Removed** (accessible name and tooltip "Show removed shifts", count kept). Nothing functional changed.
- 2026-11-15: **Compact density on admin/manager desktop** (Nilesh: "everything seems big, reduce the size of everything"). Done in the theme, not per page: `AdminShell` carries `data-density="compact"`, and in `app/globals.css` `@media (min-width:1024px) and (pointer:fine)` + `html:has([data-density="compact"])` sets the root font to 14px and `--spacing` to 36px/11, so every `h-11` control is **36px**, `text-base` is 14px, headings, sidebar (≈196px wide, 36px rows), table rows, dashboard numbers and gaps all shrink in step; `--text-sm` 13px and `--text-xs` 12px keep small and mono labels readable. `:has` on `html` also reaches dialogs (rendered outside the shell). Phones, touch screens (also big tablets) and worker pages (/tap, /me, sign-in) have no marker and are unchanged (44px, 16px; phone screenshots identical). Fix for the smaller rem: the Schedule week table's Person and Hours columns are in px (144 / 84) so "Status & note" and "~37h 30m" don't wrap or clip.
- 2026-11-15: **Totals strip hidden on the Timesheet** (Nilesh: hide for now), at every width incl. the 1536px side panel; Excel **Totals** sheet unchanged. The sums are still worked out (`SHOW_TOTALS = false` in `app/admin/timesheet/page.tsx` brings the strip back). "N without clock-out · not counted in the hours" is now a quiet mono line above the table, only when N > 0. Phone day headers keep their day hours; the table's one-person "Total" row (Person picked) stays.
- 2026-11-15: **Timesheet Place filter looks like the Schedule's** (Nilesh): the boxed black/white segmented pair (`PlaceFilter` default look) instead of colour tags; still "tap again for all" (Timesheet allows all, Schedule doesn't). `look="tags"` stays available in `PlaceFilter` but is unused.
- 2026-11-15: **Timesheet table cleaned up** (Nilesh: "looks messy"). Laptop table is `table-fixed` with fixed widths (Date, Person, Place, In, Out, Duration, Actions; Notes takes the rest, min 60rem then scrolls), every cell top-aligned with a one-control-tall first line, so rows are even. **Notes = one line of `StateTag`s only** (Removed, Over 10h maroon / "10h checked" info once confirmed, Still clocked in, Forgot to clock out, Added by hand / Edited) plus a **Details ▾** toggle (`aria-expanded`/`aria-controls`) when there is more: it opens a ruled sub-row (`ShiftDetails`: Day total with "needs check" + Review day, Reason/Added/Removed + who, Was hh:mm–hh:mm, All changes (n) list). Actions column: **Review** (maroon `RowAction`, only when that day needs a check) · Edit · Remove. Phone list uses the same tags, toggle and details; Review joins Edit/Remove. `ShiftNotes` replaced by `shiftFacts` / `ShiftTags` / `DetailsToggle` / `ShiftDetails` in `components/admin/HoursCards.tsx`. Audit trail, review flow, history and export unchanged. Screenshot state `timesheet-details-open`.

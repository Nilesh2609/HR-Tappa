# Screenshots with sample data

One command takes screenshots of every screen, signed in as an admin, a manager and a worker,
with realistic sample data. Used to review UX changes before they go live.

```bash
npm run screenshots -- /path/to/out-folder
```

PNG files land in the folder as `<role>_<page>_<phone|laptop>.png` (phone 390×844, laptop
1440×900, both at 2× pixel density, full page). The first run downloads the Convex local
backend (~65 MB, cached in `~/.cache/convex/binaries`) and compiles the pages, so it takes a
few minutes; later runs are faster.

## Options

| Option | Example | What it does |
|---|---|---|
| `--roles` | `--roles admin,worker` | Only these roles (`admin`, `manager`, `worker`, `public`) |
| `--routes` | `--routes /admin,/schedule` | Only these pages (path without `?…`) |
| `--viewports` | `--viewports phone` | `phone`, `laptop` or both (default); extra widths for layout checks: `phone360`, `w768`, `w1024`, `w1280` |
| `--config` | `--config shots.json` | Your own list: `[{"role":"admin","path":"/admin/timesheet","name":"timesheet"}]`. `{token:Hotel}` in a path becomes that sticker's token; `"reseed": true` resets the data first (for pages that change data, like `/tap`) |
| Config: `seed` | `"seed": {"workerOpenAt": {"place": "Hotel", "minutesAgo": 95}}` | Resets the data with extra state first (here: Sabrina already clocked in at the Hotel) |
| Config: `steps` | `[{"click": "button:has-text('Add person')"}, {"waitFor": "role=dialog"}]` | Small Playwright steps before the shot: `click`, `fill` + `value`, `check`, `waitFor`, `scrollTo`, `press`, `wait` (ms) |
| Config: `fullPage`, `viewports`, `email` | `"fullPage": false` | Only the visible window (for dialogs); only some viewports; sign in with another email. Role `stranger` = signed in with an email that isn't on the staff list |
| `--lang` | `--lang en` | App language for every shot (a saved-language cookie; per shot: `"lang": "en"`). Default: the app's default (German) |
| `--keep-running` | | Leave the app running afterwards (http://localhost:3123) to click around; Ctrl+C stops it |
| `--port`, `--backend-port`, `--issuer-port` | | Change ports (defaults 3123, 3218/3219 and 3220) |

The default list: `/admin`, `/admin/timesheet`, `/admin/employees`, `/admin/sticker`, `/schedule`,
`/me` (admin); `/schedule`, `/me` (manager); `/me`, `/tap?t=…` (worker; the tap clocks Sabrina
in at the Hotel); `/sign-in`, `/not-registered` (signed out).

## Dialogs and special states

`scripts/screenshot-states.json` captures the dialogs and states a page visit alone doesn't show
(Not coming today, export check, Hotel rooms being typed in on the Schedule, Remove, Add person, plan dialog and Who list, the chosen-person note, Plan schedule, status list, Add a place,
plan dialog states (Gasthaus quick picks, break shift, open end, time list, typed times), Add worked shift with the new fields and a 22:00–06:00 night shift, the Staff deactivate dialog with planned shifts to remove, Timesheet rows with Details opened, the worker's open-end day, replace sticker link, tap at the other place, double tap, not registered with an email; breaks: tap choice, on break, break over, "Break taken?" before and after answering, /me on break, dashboard In now, Timesheet break details, Edit with breaks, Plan dialog planned break):

```bash
npm run screenshots -- /path/to/out-folder --config scripts/screenshot-states.json
```

## What it does (all on this machine)

1. Starts a **fresh, throwaway Convex backend** on `127.0.0.1:3218` (data in
   `~/.cache/hr-tappa-screenshots`, wiped every run). It never talks to the live or dev cloud
   databases: the Convex CLI is called with `--env-file` pointing only at this local backend.
2. Starts a tiny **local sign-in issuer** on `127.0.0.1:3220` (stands in for Clerk: it serves
   `/.well-known/openid-configuration` and `/jwks` with a one-off RSA key made for this run)
   and sets the local backend's `CLERK_JWT_ISSUER_DOMAIN` to it. The unchanged
   `convex/auth.config.ts` then trusts test tokens signed with that key (`aud: "convex"`).
   Then it pushes the functions and runs `localSeed:seed`.
3. Starts `next dev` with `NEXT_PUBLIC_LOCAL_AUTH=1`: `next.config.ts` then swaps Clerk for
   `scripts/local/clerk-shim.tsx` (signed in = a test token in the browser), builds into
   `.next-local/` and hides the dev badge. No Clerk keys are needed.
4. Opens Chromium (Playwright) per role and page, waits until the loading placeholders are
   gone, and saves the screenshot. Logs: `~/.cache/hr-tappa-screenshots/*.log`.

## Sample data (`convex/localSeed.ts`)

Times are relative to the moment you run it, so the dashboard always shows the same situations:

- Places **Gasthaus** and **Hotel** (fixed local sticker tokens; the Hotel has rooms, with booked rooms typed in for every night except the last few of next week), the usual jobs.
- **Admin** Katharina Berg, **manager** Stefan Maier, **workers** Leon, Noha, Mandala, Dev,
  Quina, Renn, Sabrina (the worker you're signed in as) and Angie (all `@example.com`).
- Breaks (2026-11-15): Leon taps a 7-min smoke break + 30-min meal break each day, Renn a 15-min break, Quina declared 30 min at clock-out, everyone else gets the legal minimum; Leon's and Renn's long plans have a 30-min planned break. Seed option `workerBreakMinutesAgo` (with `workerOpenAt`) puts Sabrina on a break, so `/tap` shows "Break over".
- Planned shifts from last Monday to the end of next week; worked shifts on every planned day
  before today, one edited ("Forgot to clock out") and one manual ("Phone battery dead").
- Today: Leon, Quina (Gasthaus) and Renn (Hotel) **in now**; Stefan in for 10h 20m without a break (9h 35m of work after the legal 45 minutes: **heads-up**, almost 10 hours); Renn **on break** (started 12 min ago); Dev's **forgotten clock-out**
  (open ~20h); Noha **over 10 hours** yesterday (needs check); Mandala **planned but not
  clocked in**; Angie **Sick** and planned; Sabrina planned later today.

The seed refuses to run unless the backend is on localhost/127.0.0.1 **and** its
`CLERK_JWT_ISSUER_DOMAIN` is a localhost/127.0.0.1 address (the script's issuer), so it can't
touch real data.

## Why the live site is unaffected

- `NEXT_PUBLIC_LOCAL_AUTH` is never set on Vercel, so `next.config.ts` is unchanged there.
- `convex/auth.config.ts` is not touched by the harness: it only reads `CLERK_JWT_ISSUER_DOMAIN`,
  which the cloud deployments set to Clerk and only the throwaway local backend sets to the
  script's issuer. Never put local-only env vars in that file: `convex deploy` refuses an auth
  config that reads an unset variable (see `docs/wiki/agent-workflow.md`, Live build failure).
- `localSeed:seed` is internal (browsers can't call it) and refuses outside a local backend.

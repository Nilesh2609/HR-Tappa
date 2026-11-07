# Edge cases: ACCESS, STAFF, SETUP, SECURITY (HR-Tappa, live code @ 87424cc)

## Inventory: every exported Convex function and its guard

| Function | Kind | Guard | Returns / who | Verdict |
|---|---|---|---|---|
| health.ping | query | none | "ok" only, no data | OK (reads nothing) |
| employees.linkMe | mutation | Clerk identity, verified email | own status + role | OK |
| employees.me | query | getCurrentEmployee (own row; also if inactive) | own name/email/role/active/place, no note | OK |
| employees.list | query | requireAdmin | everyone incl. email + note | OK |
| employees.create / update / setActive | mutation | requireAdmin | — | OK (see findings 1, 3, 5) |
| employees.setNote / setStatus | mutation | requirePlanner | — | OK (managers allowed by decision log 2026-11-06) |
| jobs.list | query | requirePlanner | job names + place | OK |
| jobs.seedStandard | internal | none (CLI only) | count | OK, idempotent by name |
| locations.list | query | requireAdmin | names + **tagToken** | OK (token admin-only) |
| locations.names | query | requirePlanner | names only | OK |
| locations.create / rotateToken | mutation | requireAdmin | id / new token | OK |
| rota.week / month | query | requirePlanner | plans, staff, notes, status | OK (no `shifts` data) |
| rota.today / setAbsence | query / mutation | requireAdmin | reads `shifts` | OK |
| rota.myCalendar | query | requireEmployee, `me._id` only | own plans + worked, no notes | OK |
| rota.add / update / remove / removeMany / setStatusAndNote | mutation | requirePlanner | — | OK (finding 7) |
| shifts.tap | mutation | requireEmployee (before token lookup) | own result | OK |
| shifts.mine | query | requireEmployee, own | own shifts | OK |
| shifts.openNow / list / longDays / dayDetail | query | requireAdmin | all staff hours | OK |
| shifts.confirmLongDay / edit / addManual / voidShift | mutation | requireAdmin | — | OK |
| seed.run | internal | refuses if any employee exists | — | OK |
| setup.firstManager / makeAdmin | internal | refuse once an admin exists | — | OK |
| setup.resetForPilot | internal | typed confirm + active admin keepEmail | — | finding 2 |
| localSeed.seed | internal | CONVEX_CLOUD_URL must be localhost AND LOCAL_AUTH_JWKS set | — | OK (cannot run on savory-gull-454: built-in URL is https://savory-gull-454.convex.cloud, and the var is unset there) |

Rule 4 holds for all 37 public functions; rule 5 holds (no worker-callable function takes an employeeId; managers never reach `shifts`, `employees.list`, `locations.list`).

## Findings

[BUG] [Medium] Staff — an admin can change **their own** email, which unlinks their own Clerk account on the spot and locks them out; with a typo and only one admin there is no in-app way back (convex/employees.ts:313-323, `emailChanged → clerkId: undefined`, no `isMe` check; components/admin/EmployeeDialog.tsx:219 only says "They'll need to sign in again") · Repro: sole admin opens Staff → edits self → email `nilesh@gmial.com` → Save. `me` turns null, RoleGate calls linkMe with the old Clerk email → "You're not on the staff list". `setup:makeAdmin` / `firstManager` refuse because an admin exists; recovery = editing the row in the Convex dashboard. · Fix: in `update`, refuse an email change when `employee._id === me._id` ("Ask another admin to change your email"), or disable the email field for `isMe` like the role picker.

[RISK] [Medium] Setup — `setup:resetForPilot` stays deployed on production and hard-deletes every shift, plan, long-day check and person (convex/setup.ts:68-107). Once the pilot has real hours, one CLI line (copied from the doc comment, which already includes `--prod` and the confirm text) wipes them; breaks rule 6 and the 2-month parallel paper comparison. · Repro: `npx convex run setup:resetForPilot '{"keepEmail":"…","confirm":"delete all staff and hours"}' --prod` after day 1 of the pilot. · Fix: delete the function right after the last planned reset (decision log says "kept for one more reset"), or add a guard that refuses when any shift is older than N days / when more than ~20 shifts exist.

[RISK] [Low] Staff — stale Staff dialog overwrites a manager's status/note change. `EmployeeDialog` copies status and note into state when opened and `update` writes them back unconditionally (EmployeeDialog.tsx:123-129, employees.ts:319-321). · Repro: admin opens Leon's Edit dialog; meanwhile manager marks Leon "Sick" with note "Back Monday" on the Schedule; admin fixes a typo in Leon's name → Save → Leon is "Working" again with no note; the owner then plans him. · Fix: send status/note only when changed in the dialog (`update` already skips `status` when undefined; do the same for `note`), or compare with the live row.

[RISK] [Low] Security — `/not-registered?next=` check accepts `/\evil.example` (app/not-registered/page.tsx:22-25: only rejects `//`). Browsers treat `/\` like `//`, and it is passed on as Clerk `redirect_url`; the live site uses a Clerk **development** instance, which (as far as I know) doesn't restrict redirect origins by default, so after "Sign in with a different email" the user may land on another site. Needs a run to confirm Clerk's behaviour. (Clerk's own `/sign-in?redirect_url=https://…` is the same surface and outside our code.) · Fix: also reject `\` (e.g. `/^\/(?![\/\\])/` and no `\` anywhere), or only allow `next` starting with `/tap?`, `/me`, `/admin`, `/schedule`; set `allowedRedirectOrigins` on ClerkProvider.

[BUG] [Low] Staff — `employees.update` treats omitted optional args inconsistently: omitted `status` keeps the old value, but omitted `locationIds` → places wiped to `[]`, omitted `jobId` → job cleared, omitted `note` → note deleted (employees.ts:307-323, `checkPlaces(undefined)` returns `locationIds: []`). The UI always sends all fields, so latent only; any future caller (or a quick dashboard call) silently erases data. · Fix: only patch fields that are `!== undefined`, or make them required args.

[BUG] [Low] Tooling — screenshot harness is broken since 7ae7086: convex/auth.config.ts no longer has the LOCAL_AUTH_JWKS `customJwt` provider, but scripts/screenshots.mjs:425 still sets it "before the push: auth.config reads it", so the local backend rejects every test token (all signed-in screenshots show "Something went wrong"), and the deploy may also fail without CLERK_JWT_ISSUER_DOMAIN. docs/screenshots.md / CLAUDE.md still describe it as working. · Fix: give the local backend its own auth config at push time (e.g. the script writes a temporary auth.config into a copy of convex/), keeping the committed file Clerk-only.

[BUG] [Low] Schedule — `rota.checkJob` accepts archived jobs (convex/rota.ts:479-484; employees.checkJob requires `active`). No UI can archive jobs now (Jobs page removed), so harmless today; inconsistent if a job is ever archived via dashboard. · Fix: add `|| !job.active` (but keep accepting the plan's current job on update).

## Checked and OK
- linkMe: lowercases Clerk email; refuses unverified (`emailVerified === false`; the `convex` JWT template sends email_verified); links only when no row has this clerkId, so `.unique()` on by_clerkId can't hit duplicates; concurrent linkMe (home + RoleGate) serialised by Convex OCC.
- Email uniqueness: cleanEmail lowercases/trims; assertEmailFree on create/update; concurrent creates conflict on the by_email read (OCC); setup.firstManager reuses a same-email row.
- Email change of someone else unlinks clerkId; their open session gets `me=null` → linkMe with old email → not_registered. Re-using the old address for a new person links whoever owns that verified address (intended: email = identity).
- Role change / deactivation while signed in: every call re-reads the row (requireEmployee checks `active`); RoleGate reacts live (`me` is a live query) and sends manager → /schedule, worker → /me, inactive → /not-registered?reason=deactivated.
- Lock-out: can't remove own admin role (server + disabled picker) or deactivate self; last admin can't be removed except via finding 1.
- Names/notes: trimmed, whitespace collapsed, max 80 / 500; umlauts, ß, emoji fine; empty note → undefined. setNote and setStatusAndNote apply the same rules.
- Places: duplicates dropped, inactive/missing ids rejected; `list` filters removed places so the dialog never resends them; status validated by `staffStatus` union.
- Notes never reach workers (`me`, `myCalendar`, `mine` omit them); tagToken only in admin-only `locations.list`; `tap` checks requireEmployee before the token lookup (no token probing by strangers).
- Token: 24 chars from 64-symbol alphabet via crypto.getRandomValues (144 bits, unbiased). Known limit: the link is a bearer URL, so a registered worker with a photo of it could tap from home; rotateToken is the remedy.
- proxy.ts: everything except `/sign-in(.*)` and `/not-registered` requires a Clerk session; `auth.protect()` adds redirect_url = full `/tap?t=…` URL; static icons excluded by the matcher. Convex calls don't go through proxy and are guarded server-side.
- app/page.tsx: role redirect after linkMe; error screen when Convex rejects the token. RoleGate per route: /admin* admin, /schedule planner, /me and /tap employee. AdminShell: managers see only Schedule (+ My hours).
- NEXT_PUBLIC_LOCAL_AUTH: aliases apply only when it is "1"; not set in Vercel; scripts/local/* is imported nowhere else, so not in the live bundle. Even if it were set on Vercel, Convex still accepts only Clerk tokens (auth.config is Clerk-only), so no data exposure, just a broken site.
- setup.firstManager / makeAdmin refuse once any admin exists; seed.run refuses on a non-empty employees table; all setup/seed/localSeed/jobs.seedStandard are internal (deploy key or dashboard only).
- Secrets: `.env*` git-ignored; no keys in tracked files or git history (searched sk_/pk_ keys, deploy keys, private keys); README only shows `pk_test_...` placeholders.
- `npm audit --omit=dev`: 2 moderate (uuid inside exceljs, v3/v5/v6 buffer bug; exceljs uses v4 only). Same as the accepted 2026-11-05 finding; nothing new.

## Top 5
1. [Medium] Admin can change own email and lock themselves (possibly the only admin) out — block self email change.
2. [Medium] `setup:resetForPilot` still on production; one copy-pasted command wipes real pilot hours — remove it after the last reset.
3. [Low] Stale Staff dialog silently undoes a manager's Sick/vacation status and note.
4. [Low] `/not-registered?next=/\evil…` passes the same-site check; tighten it and set Clerk allowedRedirectOrigins.
5. [Low] `employees.update` wipes places/job/note when those optional args are omitted (latent API trap); screenshot harness broken since the auth.config revert.

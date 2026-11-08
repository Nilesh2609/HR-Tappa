# Edge-case review, 2026-11-07

- 2026-11-07: Code-reading review of live code (`Nilesh2609/HR-Tappa@87424cc` + harness rework), 4 areas.
  Sources: `docs/audits/2026-11-07-edge/{tap,hours,schedule,access}.md`. 48 findings: 0 Critical, 7 High, ~13 Medium, rest Low.
- High (2026-11-07):
  1. Tap: tapping out after a shift > 12h records a clock-IN and later a phantom shift (12h rule too blunt; > 16h only should auto-start).
  2. Tap (risk): TapScreen re-sends the tap when it remounts (Back from My hours, auth reload) → silent toggle after 2 min.
  3. Tap (risk): `?t=` stays in the URL after offline/error → a later tab restore taps from home.
  4. Hours: a long-day confirmation never lapses when the day's hours change.
  5. Hours: "Review day" can confirm a day that's still running.
  6. Dashboard: `rota.today` uses `Date.now()` in a query → shows yesterday after midnight on an open dashboard.
  7. Schedule: "Not coming" stays on a planned shift after it's handed over.
- Checked OK: all 37 public functions guarded (rules 4/5), localSeed can't run on production, no secrets, Excel stores
  formula-like text as text, rules 1/2/3/6/9/10 hold.
- Pattern worth remembering: `Date.now()` inside Convex queries is a recurring bug source (queries don't re-run as time passes);
  prefer passing the day/time window from the page.

Related: [ux-audit-2026-11-07](ux-audit-2026-11-07.md), [agent-workflow](agent-workflow.md)

## Decisions (2026-11-07, Nilesh)
- Fix all High + Medium findings now; Lows later (except trivial ones in the same lines).
- Open shift 12–16h old + tap → ask the worker ("Clock out now?" / "I forgot – start a new shift"); over 16h → new shift as before.
- Remove `setup:resetForPilot` now.
- Add dev-only test tools `vitest` + `convex-test` for regression tests of the core rules (first new dependencies since exceljs).

## Outcome (2026-11-08)
- 2026-11-08: All High + Medium fixes, two display fixes and 159 tests went live via `Nilesh2609/HR-Tappa#45`
  (merge `8638bed`); Vercel production deploy READY. Before merging, the Convex push was verified on a local backend
  (test files with two dots in the name aren't bundled), per the 2026-11-07 build-failure lesson.
- Skipped Lows (later): `rota.checkJob` accepts archived jobs; `myCalendar` "Next shift" staleness; dayCheck history;
  stale check on Remove; deactivated person's plans in later weeks.

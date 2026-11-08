# Visual design audit, 2026-11-08

- 2026-11-08: Visual (not usability) review of every screen at `Nilesh2609/HR-Tappa@87424cc`, from 38 screenshots
  (24 default + 14 dialog/state) taken with the local harness. Source report (not edited here):
  `docs/audits/2026-11-07/visual-design.md`, key shots in `docs/audits/2026-11-07/visual/`. 40 findings.
- Verdict (2026-11-08): the print-like Rennschuh style is in place and the tap screen is the strongest screen. The admin
  side's weakness is inconsistency: 3 container styles, 2 label styles, 2 Edit styles, status words styled 3 ways.
  Plus a few wraps and misalignments, phone pages that are far too long, and soft "app" details (blurred backdrop,
  round icons, floating cards).
- Status (2026-11-08): reported to Nilesh; first fixes built the same day (see "What was built").

## Harness broke (2026-11-08)
- As of `87424cc`, `npm run screenshots` fails: `7ae7086` removed the `LOCAL_AUTH_JWKS` provider from
  `convex/auth.config.ts`, so the local push is rejected. The reviewer worked around it in a scratch copy of the repo with the
  old file. Needs a proper fix that keeps the live config Clerk-only.

## Harness fixed (2026-11-08)
- Supersedes "Harness broke" above (that note stays as the record): since `Nilesh2609/HR-Tappa@96b8f2c` the harness pushes
  a throwaway copy of `convex/` + `lib/` with its own local `auth.config.ts`; the repo's `convex/auth.config.ts` stays
  Clerk-only, so the production deploy can't be affected. Verified end to end (24 default + 14 state shots).

## What was built (2026-11-08)
- Design pass at `Nilesh2609/HR-Tappa@dd51905` (+ `843daae` sticker alignment, `96b8f2c` labels). Done: #1, #2, #3,
  #4, #5, #6, #7, #8 (labels kept, wrap and footer left-aligned on purpose), #9, #10, #13, #15, #21, #24, #37.
  New shared parts: `components/StateTag.tsx` (live / action / info), `components/admin/RowAction.tsx`,
  `components/Stamp.tsx`. Not touched: the other findings (e.g. #33 Hours phone cards, #12 dialog blur, #17 sizes).
- Review method (2026-11-08): before/after screenshots at 390 and 1440px, compared pair by pair; not checked on live.

Related: [ux-audit-2026-11-07](ux-audit-2026-11-07.md), [agent-workflow](agent-workflow.md)

## Harness: superseded on merge (2026-11-08)
- 2026-11-08: When merging the design pass into live, the live branch already had its own harness fix (PR 45: a local
  sign-in issuer that sets `CLERK_JWT_ISSUER_DOMAIN` on the throwaway backend). Kept that one; the staged-copy approach from
  `96b8f2c` was dropped in the merge. `docs/screenshots.md` describes the kept approach.

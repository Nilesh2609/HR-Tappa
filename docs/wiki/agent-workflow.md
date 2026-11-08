# Agent workflow lessons

- 2026-11-07: A container restart killed three fix agents mid-task; two had nothing committed and their work was lost.
  Rule since then: agents make a WIP commit after each finished item (never push), so a restart loses minutes, not hours.
- 2026-11-07: `npm run check` (typegen + tsc + eslint) added at `Nilesh2609/HR-Tappa@ab9be2a` as the one gate every agent runs.
- 2026-11-07: Parallel fix agents work in separate git worktrees; a wide copy pass (renaming words app-wide) runs
  after they are merged, to avoid conflicts.

Related: [working-with-nilesh](working-with-nilesh.md), [ux-audit-2026-11-07](ux-audit-2026-11-07.md)

## Screenshots (2026-11-07)
- 2026-11-07: Local screenshot harness added (`Nilesh2609/HR-Tappa@a46eb36`): `npm run screenshots -- <outDir>` runs a
  throwaway local Convex backend + `next dev` with a Clerk stand-in (`NEXT_PUBLIC_LOCAL_AUTH=1`, a local sign-in issuer as the local backend's `CLERK_JWT_ISSUER_DOMAIN`) and seeds
  sample data (`convex/localSeed.ts`, refuses unless local). How-to: `docs/screenshots.md`. Use it to show Nilesh
  before/after pictures instead of a preview site (the test site was scrapped on 2026-11-07 for causing mix-ups).
- 2026-11-07: eslint ignores `.claude/**` (agent worktrees) since `4dd2c49`, so `npm run check` in the main checkout
  isn't broken by other agents' half-done work.

## Live build failure (2026-11-07)
- 2026-11-07: Merge of `Nilesh2609/HR-Tappa#43` failed the Vercel production build at `npx convex deploy`: the screenshot
  harness had made `convex/auth.config.ts` read `LOCAL_AUTH_JWKS`, which isn't set on production, and Convex refuses an auth
  config that uses an unset env var. Live kept serving the previous build (no outage). Fixed by restoring the original file
  (`Nilesh2609/HR-Tappa#44`, deploy READY).
- Lesson: `npm run check` and `next build` don't exercise `convex deploy`. Anything in `convex/auth.config.ts` (or other
  deploy-time config) must work with only the production env vars. Local-only behaviour belongs in the harness, not in
  files Convex evaluates at deploy time.
- 2026-11-07: Harness sign-in reworked that way: the script serves a tiny OIDC issuer on `http://127.0.0.1:3220` and sets
  only the throwaway local backend's `CLERK_JWT_ISSUER_DOMAIN` to it (the local backend accepts an http issuer).
  `convex/auth.config.ts` is identical to the live one.
- 2026-11-07: Nilesh (a designer) asked Claude to handle all GitHub steps (push, PR, merge) once he says go.

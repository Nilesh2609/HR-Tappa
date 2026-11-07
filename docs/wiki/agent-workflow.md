# Agent workflow lessons

- 2026-11-07: A container restart killed three fix agents mid-task; two had nothing committed and their work was lost.
  Rule since then: agents make a WIP commit after each finished item (never push), so a restart loses minutes, not hours.
- 2026-11-07: `npm run check` (typegen + tsc + eslint) added at `Nilesh2609/HR-Tappa@ab9be2a` as the one gate every agent runs.
- 2026-11-07: Parallel fix agents work in separate git worktrees; a wide copy pass (renaming words app-wide) runs
  after they are merged, to avoid conflicts.

Related: [working-with-nilesh](working-with-nilesh.md), [ux-audit-2026-11-07](ux-audit-2026-11-07.md)

# German language and Settings

- 2026-11-16: Nilesh asked for the whole app in German with an option for German users and a Settings page.
  Phase 1 built on branch `claude/exciting-gauss-b7v7ho` (see the decision log in `CLAUDE.md`).
- 2026-11-16: Why "English text = key": screens stay readable in code, a missing German line shows English
  instead of breaking, and `lib/i18n/index.test.ts` finds missing or stale lines. Server errors stay English
  in Convex and are translated in the browser by matching `{placeholder}` entries (`translateMessage`), so no
  server function had to change.
- 2026-11-16: Lessons. (1) Sentences built from fragments ("You've been clocked in" + " at the Hotel" + " since …")
  can't be translated; write one whole sentence per case. (2) `innerText` returns CSS-uppercased labels, so
  browser checks must compare case-insensitively. (3) A manager's typed reason is data and stays in its own
  language. (4) Reading cookies in the root layout makes every page dynamic; that is fine here (all pages are
  signed-in screens).
- 2026-11-16: Open: Clerk's sign-in form stays English until `@clerk/localizations` is approved; phases 2 and 3
  (Schedule, then Dashboard, Timesheet, Staff, Places & stickers, Excel, admin error messages).


## Phase 2 (2026-11-16): the Schedule

Done: Schedule week + month, plan dialog, status/note dialog, rooms, date/time fields, shared helpers (they take an optional translator `t`, default English). Server messages from `convex/rota.ts` are listed in `lib/i18n/de.ts` and shown with `t.message(...)`. The dictionary test now covers these files and also accepts server templates like `${employee.name} is deactivated…` as the entry `{name} is deactivated…`.

Still to do (phase 3): Dashboard, Timesheet, Staff, Places & stickers, Excel export, admin server errors; Clerk's form needs `@clerk/localizations` (a dependency to approve). Have a German speaker read the wording.


## Phase 3 (2026-11-16) and the German default

All admin pages, dialogs, the Excel export and admin server messages are German. German is now the default for everyone (`DEFAULT_LOCALE`); a person's choice of English (Settings or the sign-in switch) is saved on their profile and cookie and stays. Remaining English: Clerk's sign-in form, and the `{label}` part of a few break/time server errors.

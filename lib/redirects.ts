// Permanent redirects for renamed pages, so old bookmarks and links keep working. Used by
// next.config.ts. Next passes the query string through (e.g. /admin/hours?from=…&to=…&employee=…
// opens /timesheet with the same filters).
export const REDIRECTS = [
  // "Rota" was renamed "Schedule" (2026-11-06).
  { source: "/rota", destination: "/schedule", permanent: true },
  // "Hours" was renamed "Timesheet" (2026-11-15).
  { source: "/admin/hours", destination: "/timesheet", permanent: true },
  // One Timesheet for everyone (2026-11-17): admins see all, everyone else their own.
  { source: "/admin/timesheet", destination: "/timesheet", permanent: true },
];

// Permanent redirects for renamed pages, so old bookmarks and links keep working. Used by
// next.config.ts. Next passes the query string through (e.g. /admin/hours?from=…&to=…&employee=…
// opens /admin/timesheet with the same filters).
export const REDIRECTS = [
  // "Rota" was renamed "Schedule" (2026-11-06).
  { source: "/rota", destination: "/schedule", permanent: true },
  // "Hours" was renamed "Timesheet" (2026-11-15).
  { source: "/admin/hours", destination: "/admin/timesheet", permanent: true },
];

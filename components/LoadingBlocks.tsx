// Grey placeholder boxes while data loads. Screen readers hear "Loading…";
// the pulse stops when the device asks for reduced motion (globals.css).
export function LoadingBlocks({ rows = 3 }: { rows?: number }) {
  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-6"
    >
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="h-9 w-48 animate-pulse bg-muted" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="h-16 animate-pulse bg-muted" />
      ))}
    </div>
  );
}

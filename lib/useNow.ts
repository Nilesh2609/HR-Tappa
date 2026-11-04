import { useSyncExternalStore } from "react";

// The current time for display only (e.g. "clocked in for 2h 14m"), refreshed every 30 s.
// Never sent to the server: clock times always come from the server (rule 1).

const TICK_MS = 30_000;

function subscribe(onChange: () => void) {
  const id = setInterval(onChange, TICK_MS);
  return () => clearInterval(id);
}

// Rounded to the tick, so React sees the same value until the next tick.
function getSnapshot() {
  return Math.floor(Date.now() / TICK_MS) * TICK_MS;
}

// During server rendering there's no "now" to show yet.
function getServerSnapshot() {
  return null;
}

export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

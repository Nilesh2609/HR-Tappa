import type { ReactNode } from "react";

/**
 * Square stamp around an icon, matching the print style (no round badges). Shared by the tap
 * screen and the "My hours" status, so both status moments look the same (audit #13).
 * Takes the text colour of its parent (border-current).
 */
export function Stamp({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="flex size-12 shrink-0 items-center justify-center border-2 border-current"
    >
      {children}
    </span>
  );
}

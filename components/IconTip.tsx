"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import { useEffect, useRef, useState, type ReactElement } from "react";

/** How long a finger has to stay on an icon before its tip shows (phones). */
const LONG_PRESS_MS = 500;
/** How long a tip stays after a long press. */
const TOUCH_SHOW_MS = 1800;

/**
 * A short tip for an icon-only button (Nilesh 2026-11-21): on a laptop it shows on hover (and
 * on keyboard focus); on a phone it shows after a long press, and that press doesn't also
 * trigger the button. Built on Base UI's Tooltip (already a dependency, used by Select), so it
 * renders in a portal and isn't cut off by scrolling tables. Ink box, paper text, square.
 */
export function IconTip({ tip, children }: { tip: string; children: ReactElement }) {
  const [open, setOpen] = useState(false);
  const press = useRef<number | null>(null);
  const hide = useRef<number | null>(null);
  const longPressed = useRef(false);

  const clear = () => {
    if (press.current !== null) window.clearTimeout(press.current);
    press.current = null;
  };
  useEffect(
    () => () => {
      clear();
      if (hide.current !== null) window.clearTimeout(hide.current);
    },
    [],
  );

  return (
    <Tooltip.Root open={open} onOpenChange={setOpen}>
      <Tooltip.Trigger
        delay={300}
        render={children}
        onPointerDown={(e) => {
          if (e.pointerType !== "touch") return;
          longPressed.current = false;
          clear();
          press.current = window.setTimeout(() => {
            longPressed.current = true;
            setOpen(true);
            if (hide.current !== null) window.clearTimeout(hide.current);
            hide.current = window.setTimeout(() => setOpen(false), TOUCH_SHOW_MS);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={clear}
        onPointerCancel={clear}
        onPointerLeave={(e) => {
          if (e.pointerType === "touch") clear();
        }}
        // A long press shows the tip only; it must not also edit / remove / open.
        onClickCapture={(e) => {
          if (longPressed.current) {
            longPressed.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        // No phone "copy / share" menu on a long press.
        onContextMenu={(e) => e.preventDefault()}
        style={{ WebkitTouchCallout: "none" }}
      />
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={6} className="z-50">
          <Tooltip.Popup className="max-w-56 bg-foreground px-2 py-1 text-xs leading-snug text-background">
            {tip}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

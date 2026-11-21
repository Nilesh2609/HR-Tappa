import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The one action style for table rows (visual audit #37, 2026-11-08): quiet ghost text
 * buttons, 44px tall. "danger" (Remove, Deactivate) is greyer and only turns maroon on hover,
 * so a long table isn't a wall of buttons and Edit stays the obvious one.
 */
export function RowAction({
  tone = "default",
  icon,
  label,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant"> & {
  tone?: "default" | "danger";
  // Icon-only (Nilesh 2026-11-21: the words overlapped in narrow columns): a 44px square
  // with the icon; `label` is the tooltip, the word for screen readers comes from aria-label.
  icon?: ReactNode;
  label?: string;
}) {
  return (
    <Button
      variant="ghost"
      title={icon ? label : undefined}
      className={cn(
        icon ? "size-11 p-0" : "h-11 px-3 text-base",
        tone === "danger"
          ? "text-muted-foreground hover:text-brand"
          : "font-medium text-foreground",
        className,
      )}
      {...props}
    >
      {icon ?? children}
    </Button>
  );
}

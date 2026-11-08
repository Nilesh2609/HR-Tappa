import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The one action style for table rows (visual audit #37, 2026-11-08): quiet ghost text
 * buttons, 44px tall. "danger" (Remove, Deactivate) is greyer and only turns maroon on hover,
 * so a long table isn't a wall of buttons and Edit stays the obvious one.
 */
export function RowAction({
  tone = "default",
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant"> & {
  tone?: "default" | "danger";
}) {
  return (
    <Button
      variant="ghost"
      className={cn(
        "h-11 px-3 text-base",
        tone === "danger"
          ? "text-muted-foreground hover:text-brand"
          : "font-medium text-foreground",
        className,
      )}
      {...props}
    />
  );
}

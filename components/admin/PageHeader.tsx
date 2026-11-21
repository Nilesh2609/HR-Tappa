import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

// The same top on every admin page: title (+ optional status next to it) and a one-line
// explanation on the left, the page's main actions on the right. On phones the actions wrap below.
// Sits on a solid header band (`page-head`, 2026-11-15) that bleeds to the edges of
// AdminPage (negative margins = AdminPage's padding), with the firm ink rule under it.
// Must stay the first child of AdminPage, so the band starts flush at the top.
export function PageHeader({
  title,
  status,
  description,
  actions,
  phoneActions,
}: {
  title: string;
  status?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  // Phones (below 640px, Nilesh 2026-11-21): small icon buttons on the title line itself
  // (e.g. "+" and the filter icon), right-aligned; `actions` then shows from 640px only.
  phoneActions?: ReactNode;
}) {
  return (
    <div className="-mx-4 -mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-foreground bg-page-head px-4 pt-6 pb-5 sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-8">
      <div className={`flex min-w-0 flex-col gap-1 ${phoneActions ? "max-sm:w-full" : ""}`}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {/* With icons on the title line, phones get a step smaller title so a long German
              word ("Stundenzettel") and three icons still fit 360px. */}
          <h1
            className={`text-3xl font-bold tracking-tight ${phoneActions ? "max-sm:text-2xl" : ""}`}
          >
            {title}
          </h1>
          {status}
          {phoneActions && (
            <div className="ml-auto flex shrink-0 gap-2 sm:hidden">{phoneActions}</div>
          )}
        </div>
        {description && (
          <p className="max-w-prose text-base text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {/* Full width on phones, so a main action can span it (e.g. Schedule's "Plan schedule"). */}
      {actions && (
        <div
          className={`w-full flex-wrap gap-2 sm:flex sm:w-auto ${phoneActions ? "hidden" : "flex"}`}
        >
          {actions}
        </div>
      )}
    </div>
  );
}

/**
 * A square icon button for `phoneActions` (44px on phones): the main action as a maroon "+"
 * or download icon, labelled for screen readers and with a tooltip.
 */
export function HeaderIconButton({
  label,
  onClick,
  disabled,
  variant = "brand",
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  variant?: "brand" | "outline";
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant={variant}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="size-11 shrink-0 p-0"
    >
      {children}
    </Button>
  );
}

import type { ReactNode } from "react";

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
}: {
  title: string;
  status?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="-mx-4 -mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-foreground bg-page-head px-4 pt-6 pb-5 sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-8">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {status}
        </div>
        {description && (
          <p className="max-w-prose text-base text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {/* Full width on phones, so a main action can span it (e.g. Schedule's "Plan schedule"). */}
      {actions && (
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div>
      )}
    </div>
  );
}

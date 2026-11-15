import type { ReactNode } from "react";

// The same top on every admin page: title (+ optional status next to it) and a one-line
// explanation on the left, the page's main actions on the right. On phones the actions wrap below.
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
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-foreground pb-4">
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
      {/* Full width on phones, so a main action can span it (e.g. Schedule's "Create new schedule"). */}
      {actions && (
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div>
      )}
    </div>
  );
}

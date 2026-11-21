"use client";

import type { ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useT } from "@/components/LanguageProvider";
import { StateTag } from "@/components/StateTag";
import { PlaceTags, statusLabel } from "@/components/admin/StaffStatus";
import { planRange } from "@/lib/plan";
import { berlinDateKey, formatDuration } from "@/lib/time";

/** Same rule as the admin Dashboard: start more than 15 minutes ago and no tap for that plan. */
const LATE_MS = 15 * 60 * 1000;

const BOLD = {
  b: (c: ReactNode) => (
    <span className="font-bold whitespace-nowrap tabular-nums">{c}</span>
  ),
};

/** "51m" under an hour, else "1h 05m" (as on the Dashboard). */
function sinceText(ms: number): string {
  return ms < 60 * 60 * 1000
    ? `${Math.max(0, Math.floor(ms / 60000))}m`
    : formatDuration(ms);
}

/**
 * "Not clocked in" for managers, at the top of their Schedule (Nilesh 2026-11-21: managers have
 * no Dashboard, so they never saw these). Read-only, at every place: managers can't add worked
 * hours or mark "Not coming" (admin jobs, rule 5); they can re-plan the shift or tell an admin.
 * Hidden when nobody is late. `now` comes from the page (a query doesn't re-run as time passes).
 */
export function NotClockedInStrip({ now }: { now: number | null }) {
  const t = useT();
  const today = now === null ? null : berlinDateKey(now);
  const planned = useQuery(api.rota.today, today === null ? "skip" : { date: today });
  if (now === null || today === null || planned === undefined) return null;
  // "Not coming" plans are already handled; deactivated people never come back from the server.
  const late = planned
    .filter((r) => !r.tappedIn && !r.absence && now - r.start > LATE_MS)
    .sort((a, b) => a.start - b.start);
  if (late.length === 0) return null;
  // Working first (urgent); people marked Sick etc. are a heads-up after them.
  const ordered = [
    ...late.filter((r) => r.status === "working"),
    ...late.filter((r) => r.status !== "working"),
  ];
  return (
    <section aria-labelledby="not-in-heading" className="flex flex-col gap-1">
      <h2
        id="not-in-heading"
        className="border-b border-foreground pb-1 sm:px-2"
      >
        <span className="label-mono text-sm font-bold text-brand">
          {t("Not clocked in")}
        </span>{" "}
        <span className="label-mono text-xs text-muted-foreground">· {late.length}</span>
      </h2>
      <ul>
        {ordered.map((r) => {
          const urgent = r.status === "working";
          return (
            <li
              key={r._id}
              className="flex flex-col gap-1 border-b border-border py-2 sm:px-2"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {!urgent && (
                  <span className="label-mono text-xs text-muted-foreground">
                    {t("Heads-up")}
                  </span>
                )}
                <StateTag tone={urgent ? "action" : "info"}>{t("Not clocked in")}</StateTag>
                <span className="text-base font-bold">{r.name}</span>
                <PlaceTags names={[r.locationName]} />
                {!urgent && (
                  <span className="label-mono text-xs text-muted-foreground">
                    {t("Marked {status}", { status: statusLabel(r.status, t) })}
                  </span>
                )}
              </div>
              <p className="text-sm">
                {r.date !== today
                  ? t.rich("Planned yesterday <b>{range}</b>", BOLD, { range: planRange(r, t) })
                  : t.rich("Planned <b>{range}</b>", BOLD, { range: planRange(r, t) })}
                {r.jobName && ` · ${r.jobName}`} ·{" "}
                {now > r.end
                  ? t("no tap during the whole shift")
                  : t("started {since} ago", { since: sinceText(now - r.start) })}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground sm:px-2">
        {t("Call them, plan someone else for the shift, or tell an admin if they're not coming.")}
      </p>
    </section>
  );
}

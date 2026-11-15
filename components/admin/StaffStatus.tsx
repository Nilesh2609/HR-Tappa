"use client";

import { Badge } from "@/components/ui/badge";

// Availability of a person (Nilesh, 2026-11-06). Always shown as a word, never colour only.
export type StaffStatus = "working" | "vacation" | "sick" | "off" | "training";

export const STATUS_LABELS: Record<StaffStatus, string> = {
  working: "Working",
  vacation: "On vacation",
  sick: "Sick",
  off: "Day off",
  training: "Training",
};
export const STATUS_ORDER: StaffStatus[] = [
  "working",
  "vacation",
  "sick",
  "off",
  "training",
];

// Colour coding (Nilesh, 2026-11-07): soft tints with dark text (readable, AA contrast), and
// the word is always written on the tag, so colour is never the only signal. Places and
// statuses use different colours, so a place tag can't be mistaken for a status.
const STATUS_COLORS: Record<StaffStatus, string> = {
  working: "", // quiet text, see StatusTag
  vacation: "border-[#8FA6CF] bg-[#DAE3F3] text-[#1F3B66]",
  sick: "border-[#D9A09A] bg-[#F6DAD7] text-[#720B03]",
  off: "border-[#B9B5AC] bg-[#E7E5E0] text-[#3A3A3A]",
  training: "border-[#DDA47A] bg-[#F8DFCC] text-[#7A3A0B]",
};

/**
 * Small square status tag, colour-coded. Working is the normal case, so it is quiet text
 * (still the word, same height as a tag); colour is kept for the exceptions (audit #21).
 */
export function StatusTag({ status }: { status: StaffStatus }) {
  if (status === "working")
    return (
      <span className="label-mono inline-flex h-6 items-center text-[0.7rem] text-muted-foreground">
        {STATUS_LABELS.working}
      </span>
    );
  return (
    <Badge variant="outline" className={STATUS_COLORS[status]}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

/**
 * The word to show on a planned shift when its person can't simply work it: a status other
 * than Working (sick, on vacation…). null = nothing to flag.
 * Status has no dates yet, so callers only flag shifts from today on.
 */
export function shiftFlag(status: StaffStatus): string | null {
  return status === "working" ? null : STATUS_LABELS[status];
}

/**
 * What a planned-shift chip says on the Schedule. "Not coming" (marked on the dashboard) and a
 * status (Sick…) are different things, so the label always comes first and on its own line;
 * the reason goes underneath (or after it where there's room). Kept apart so a narrow chip
 * can cut the reason but never the label ("NOT COMING" vs "SICK" stay distinguishable).
 */
export type PlanFlag = { label: string; reason?: string };

/** "Sick · Replan": the word on an orange planned-shift box (label first, never cut). */
export function replanLabel(flag: PlanFlag): string {
  return `${flag.label} · Replan`;
}

/** "Not coming · Replan · Sick", for titles and screen readers. */
export function planFlagText(flag: PlanFlag): string {
  return flag.reason
    ? `${replanLabel(flag)} · ${flag.reason}`
    : replanLabel(flag);
}

// Planned-shift boxes on the Schedule (Nilesh, 2026-11-15; a colour exception like the tags):
// green = planned, nothing to do; orange = needs re-planning (status not Working, or marked
// "Not coming"), always with the word. The orange is a saturated fill with a burnt-orange
// border, so it can't be mistaken for Training's pale peach tag or Gasthaus' ochre.
export const PLAN_OK = "border-[#7FB08A] bg-[#DCEFDF] text-[#1E4D2B]";
export const PLAN_REPLAN = "border-[#C2410C] bg-[#FDBA74] text-[#431407]";

/** "■ Planned  ■ Needs re-planning": explains the two box colours next to the schedule. */
export function PlanLegend({ className }: { className?: string }) {
  return (
    <p className={`label-mono flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground ${className ?? ""}`}>
      <span className="inline-flex items-center gap-1">
        <span aria-hidden className={`inline-block size-3 border ${PLAN_OK}`} />
        Planned
      </span>
      <span className="inline-flex items-center gap-1">
        <span aria-hidden className={`inline-block size-3 border-2 ${PLAN_REPLAN}`} />
        Needs re-planning
      </span>
    </p>
  );
}

// Places by name; any other place gets the next colour from the spare list.
const PLACE_COLORS: Record<string, string> = {
  gasthaus: "border-[#C9A35A] bg-[#F3E4C8] text-[#6B4A0F]",
  hotel: "border-[#6FAFA8] bg-[#D6ECEA] text-[#0F4F4A]",
  office: "border-[#B58AB1] bg-[#ECDDEB] text-[#5A2A57]",
};
const SPARE_PLACE_COLORS = [
  "border-[#A7A37A] bg-[#ECEBD9] text-[#45431F]",
  "border-[#8E9BB0] bg-[#E2E6EE] text-[#2D3A4F]",
];

export function placeColor(name: string): string {
  const known = PLACE_COLORS[name.trim().toLowerCase()];
  if (known) return known;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SPARE_PLACE_COLORS[h % SPARE_PLACE_COLORS.length];
}

/** Place names as colour-coded square tags (someone can work at several places). */
export function PlaceTags({ names }: { names: string[] }) {
  if (names.length === 0)
    return (
      <span className="label-mono text-xs text-muted-foreground">
        Place not set
      </span>
    );
  return (
    <span className="flex flex-wrap gap-1">
      {names.map((n) => (
        <Badge key={n} variant="outline" className={placeColor(n)}>
          {n}
        </Badge>
      ))}
    </span>
  );
}

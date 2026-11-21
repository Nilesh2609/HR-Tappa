"use client";

import { Badge } from "@/components/ui/badge";
import { useT } from "@/components/LanguageProvider";
import type { Translate } from "@/lib/i18n";

// Availability of a person (Nilesh, 2026-11-06). Always shown as a word, never colour only.
export type StaffStatus = "working" | "vacation" | "sick" | "off" | "training";

export const STATUS_LABELS: Record<StaffStatus, string> = {
  working: "Working",
  vacation: "On vacation",
  sick: "Sick",
  off: "Day off",
  training: "Training",
};
/** The status word in the reader's language (STATUS_LABELS above are the English keys). */
export function statusLabel(status: StaffStatus, t: Translate): string {
  switch (status) {
    case "working":
      return t("Working");
    case "vacation":
      return t("On vacation");
    case "sick":
      return t("Sick");
    case "off":
      return t("Day off");
    case "training":
      return t("Training");
  }
}
export const STATUS_ORDER: StaffStatus[] = [
  "working",
  "vacation",
  "sick",
  "off",
  "training",
];

// Colour coding (Nilesh, 2026-11-07; Training amber since 2026-11-15; On vacation rose since
// 2026-11-17, because Hotel is blue now): soft tints with dark text (readable, AA contrast), and
// the word is always written on the tag, so colour is never the only signal. Places and
// statuses use different colours, so a place tag can't be mistaken for a status.
const STATUS_COLORS: Record<StaffStatus, string> = {
  working: "", // quiet text, see StatusTag
  vacation: "border-(--vacation-line) bg-(--vacation-tint) text-(--vacation-ink)",
  sick: "border-(--sick-line) bg-(--sick-tint) text-brand",
  off: "border-(--off-line) bg-(--off-tint) text-(--off-ink)",
  training: "border-(--training-line) bg-(--training-tint) text-(--training-ink)",
};

/**
 * Small square status tag, colour-coded. Working is the normal case, so it is quiet text
 * (still the word, same height as a tag); colour is kept for the exceptions (audit #21).
 */
export function StatusTag({
  status,
  colourWorking = false,
}: {
  status: StaffStatus;
  // Staff page (Nilesh 2026-11-21: "colour coding for the status column"): Working gets a
  // soft green tag too, so every status in the column has its own colour.
  colourWorking?: boolean;
}) {
  const t = useT();
  if (status === "working" && colourWorking)
    return (
      <Badge
        variant="outline"
        className="border-(--plan-line) bg-(--plan-tint) text-(--plan-ink)"
      >
        {statusLabel("working", t)}
      </Badge>
    );
  if (status === "working")
    return (
      <span className="label-mono inline-flex h-6 items-center text-[0.7rem] text-muted-foreground">
        {statusLabel("working", t)}
      </span>
    );
  return (
    <Badge variant="outline" className={STATUS_COLORS[status]}>
      {statusLabel(status, t)}
    </Badge>
  );
}

/**
 * The word to show on a planned shift when its person can't simply work it: a status other
 * than Working (sick, on vacation…). null = nothing to flag.
 * Status has no dates yet, so callers only flag shifts from today on.
 */
export function shiftFlag(status: StaffStatus, t: Translate): string | null {
  return status === "working" ? null : statusLabel(status, t);
}

/**
 * What a planned-shift chip says on the Schedule. "Not coming" (marked on the dashboard) and a
 * status (Sick…) are different things, so the label always comes first and on its own line;
 * the reason goes underneath (or after it where there's room). Kept apart so a narrow chip
 * can cut the reason but never the label ("NOT COMING" vs "SICK" stay distinguishable).
 */
export type PlanFlag = { label: string; reason?: string };

/** "Sick · Replan": the word on an orange planned-shift box (label first, never cut). */
export function replanLabel(flag: PlanFlag, t: Translate): string {
  return t("{label} · Replan", { label: flag.label });
}

/** "Not coming · Replan · Sick", for titles and screen readers. */
export function planFlagText(flag: PlanFlag, t: Translate): string {
  return flag.reason
    ? `${replanLabel(flag, t)} · ${flag.reason}`
    : replanLabel(flag, t);
}

// Planned-shift boxes on the Schedule (Nilesh, 2026-11-15; a colour exception like the tags):
// green = planned, nothing to do; orange = needs re-planning (status not Working, or marked
// "Not coming"), always with the word. Shift colours are clear and saturated (cool mint-emerald,
// bright signal orange), places are muted earth tones (clay, sage), so the two never look alike.
export const PLAN_OK = "border-(--plan-line) bg-(--plan-tint) text-(--plan-ink)";
export const PLAN_REPLAN = "border-(--replan-line) bg-(--replan-tint) text-(--replan-ink)";
// Planned at another place (week grid, one person's day list): the same green family, but
// dashed and without the fill, so it reads "planned elsewhere" and stays lighter than a box here.
// Worked as planned: the same shift in a solid, deeper green with white text (colour only;
// Nilesh 2026-11-17: "as simple as colour coding the scheduled shift"). Legend says "Worked".
export const PLAN_DONE = "border-(--done-line) bg-(--done-tint) text-white";
// A planned shift in the past that nobody clocked in for: dashed maroon edge on a faint red
// tint, always with the word MISSED (Nilesh, 2026-11-16). Maroon = needs attention.
export const PLAN_MISSED = "border-dashed border-brand bg-(--missed-tint) text-(--missed-ink)";
// Someone worked without being planned: a plain ink box (no tint), always with the words.
export const WORKED_UNPLANNED = "border-2 border-foreground bg-background text-foreground";
export const PLAN_ELSEWHERE = "border-dashed border-(--elsewhere-line) text-(--plan-ink)";

// Places by name (Nilesh, 2026-11-17): Hotel = blue, Gasthaus = purple, Office = steel teal.
// Soft tint, darker border, dark text (text on tint ≥ 7:1). Hues kept clear of the statuses
// (vacation rose, sick red, training amber, day off grey) and the Schedule shift states (mint,
// deep green, orange, maroon). Any other place gets the next colour from the spare list.
const PLACE_COLORS: Record<string, string> = {
  hotel: "border-(--hotel-line) bg-(--hotel-tint) text-(--hotel-ink)",
  gasthaus: "border-(--gasthaus-line) bg-(--gasthaus-tint) text-(--gasthaus-ink)",
  office: "border-(--office-line) bg-(--office-tint) text-(--office-ink)",
};
const SPARE_PLACE_COLORS = [
  "border-(--sage-line) bg-(--sage-tint) text-(--sage-ink)", // sage
  "border-(--clay-line) bg-(--clay-tint) text-(--clay-ink)", // clay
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
  const t = useT();
  if (names.length === 0)
    return (
      <span className="label-mono text-xs text-muted-foreground">
        {t("Place not set")}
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

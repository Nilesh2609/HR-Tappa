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
  vacation: "border-[#C2649A] bg-[#F7DAEA] text-[#6A1747]",
  sick: "border-[#D9A09A] bg-[#F6DAD7] text-[#720B03]",
  off: "border-[#B9B5AC] bg-[#E7E5E0] text-[#3A3A3A]",
  training: "border-[#C9A227] bg-[#F6EBB8] text-[#574200]",
};

/**
 * Small square status tag, colour-coded. Working is the normal case, so it is quiet text
 * (still the word, same height as a tag); colour is kept for the exceptions (audit #21).
 */
export function StatusTag({ status }: { status: StaffStatus }) {
  const t = useT();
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
export const PLAN_OK = "border-[#3FA57B] bg-[#D2F1E4] text-[#0A4A35]";
export const PLAN_REPLAN = "border-[#C2410C] bg-[#FFA552] text-[#3A1204]";
// Planned at another place (week grid, one person's day list): the same green family, but
// dashed and without the fill, so it reads "planned elsewhere" and stays lighter than a box here.
// Worked as planned: the same shift in a solid, deeper green with white text (colour only;
// Nilesh 2026-11-17: "as simple as colour coding the scheduled shift"). Legend says "Worked".
export const PLAN_DONE = "border-[#14664A] bg-[#1B7F5A] text-white";
// A planned shift in the past that nobody clocked in for: dashed maroon edge on a faint red
// tint, always with the word MISSED (Nilesh, 2026-11-16). Maroon = needs attention.
export const PLAN_MISSED = "border-dashed border-[#720B03] bg-[#F7E3E0] text-[#4A0802]";
// Someone worked without being planned: a plain ink box (no tint), always with the words.
export const WORKED_UNPLANNED = "border-2 border-foreground bg-background text-foreground";
export const PLAN_ELSEWHERE = "border-dashed border-[#2E9268] text-[#0A4A35]";

// Places by name (Nilesh, 2026-11-17): Hotel = blue, Gasthaus = purple, Office = steel teal.
// Soft tint, darker border, dark text (text on tint ≥ 7:1). Hues kept clear of the statuses
// (vacation rose, sick red, training amber, day off grey) and the Schedule shift states (mint,
// deep green, orange, maroon). Any other place gets the next colour from the spare list.
const PLACE_COLORS: Record<string, string> = {
  hotel: "border-[#5B82C0] bg-[#DCE6F6] text-[#173A6B]",
  gasthaus: "border-[#8E6BC2] bg-[#E6DCF2] text-[#3F2366]",
  office: "border-[#6E98A3] bg-[#D6E6EA] text-[#1E4650]",
};
const SPARE_PLACE_COLORS = [
  "border-[#8A9868] bg-[#E0E6D2] text-[#3A4521]", // sage
  "border-[#B5693F] bg-[#EFD5C2] text-[#6B2F12]", // clay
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

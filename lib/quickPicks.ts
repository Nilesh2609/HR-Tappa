// One-tap shifts in the "Plan a shift" dialog (Nilesh, 2026-11-15; one set for all places
// since 2026-11-17).
// A pick with two parts is a break shift (e.g. a chef 10–14, then 17–21): it plans two shifts.

import type { Translate } from "./i18n";

export type QuickPickPart = { start: string; end: string };
export type QuickPick = { label: string; parts: QuickPickPart[] };

// One set for every place (Nilesh 2026-11-17: "stick to the 3 options"): Morning, Evening and
// the Break shift. The older 5-pick list (Early, Lunch, Late, Evening, Night) for places other
// than the Gasthaus is gone, so the Hotel plans with the same three.
const PICKS: QuickPick[] = [
  { label: "Morning", parts: [{ start: "10:00", end: "14:00" }] },
  { label: "Evening", parts: [{ start: "18:00", end: "22:00" }] },
  {
    label: "Break shift",
    parts: [
      { start: "10:00", end: "14:00" },
      { start: "17:00", end: "21:00" },
    ],
  },
];

// The place is still passed in, so a place can get its own list again later.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept for a per-place list later
export function quickPicksFor(_placeName: string): QuickPick[] {
  return PICKS;
}

/** The pick's name in the reader's language (the labels above are the English keys). */
export function quickPickLabel(label: string, t: Translate): string {
  switch (label) {
    case "Early":
      return t("Early");
    case "Lunch":
      return t("Lunch");
    case "Late":
      return t("Late");
    case "Evening":
      return t("Evening");
    case "Night":
      return t("Night");
    case "Morning":
      return t("Morning");
    case "Break shift":
      return t("Break shift");
    default:
      return label;
  }
}

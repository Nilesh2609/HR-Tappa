// One-tap shifts in the "Plan a shift" dialog, per place (Nilesh, 2026-11-15). Keyed by the
// place's name in lower case, like the place colours; any place not listed gets DEFAULT.
// A pick with two parts is a break shift (e.g. a chef 10–14, then 17–21): it plans two shifts.

import type { Translate } from "./i18n";

export type QuickPickPart = { start: string; end: string };
export type QuickPick = { label: string; parts: QuickPickPart[] };

const DEFAULT: QuickPick[] = [
  { label: "Early", parts: [{ start: "06:30", end: "14:30" }] },
  { label: "Lunch", parts: [{ start: "10:00", end: "15:30" }] },
  { label: "Late", parts: [{ start: "14:00", end: "22:00" }] },
  { label: "Evening", parts: [{ start: "16:00", end: "23:00" }] },
  { label: "Night", parts: [{ start: "22:00", end: "06:30" }] },
];

const BY_PLACE: Record<string, QuickPick[]> = {
  gasthaus: [
    { label: "Morning", parts: [{ start: "10:00", end: "14:00" }] },
    { label: "Evening", parts: [{ start: "18:00", end: "22:00" }] },
    {
      label: "Break shift",
      parts: [
        { start: "10:00", end: "14:00" },
        { start: "17:00", end: "21:00" },
      ],
    },
  ],
};

export function quickPicksFor(placeName: string): QuickPick[] {
  return BY_PLACE[placeName.trim().toLowerCase()] ?? DEFAULT;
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

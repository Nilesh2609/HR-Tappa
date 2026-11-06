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

/** Small square tag. "Working" is quiet; anything else stands out, because it matters for planning. */
export function StatusTag({ status }: { status: StaffStatus }) {
  return (
    <Badge variant={status === "working" ? "secondary" : "default"}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

/** Place names as square outline tags (someone can work at several places). */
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
        <Badge key={n} variant="outline">
          {n}
        </Badge>
      ))}
    </span>
  );
}

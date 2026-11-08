import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";

/**
 * One look for state words on every screen (visual audit #24, 2026-11-08):
 * - "live": something happening right now (In now, Still clocked in, Clocked in) = black
 * - "action": someone has to do something (Forgot to clock out, Not in, Over 10h unchecked) = maroon
 * - "info": a fact, nothing to do (Added by hand, Edited, Removed, Not coming) = outline
 * The word is always written on it, so colour is never the only signal.
 */
export type StateTone = "live" | "action" | "info";

const VARIANT = { live: "default", action: "brand", info: "outline" } as const;

export function StateTag({
  tone,
  children,
}: {
  tone: StateTone;
  children: ReactNode;
}) {
  return <Badge variant={VARIANT[tone]}>{children}</Badge>;
}

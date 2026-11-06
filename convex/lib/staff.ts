import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";

// Shared bits about employees used by several Convex files.

/** Every place someone works at. Older rows only have the single home place. */
export function placesOf(e: Doc<"employees">): Id<"locations">[] {
  return e.locationIds ?? (e.homeLocationId ? [e.homeLocationId] : []);
}

/**
 * Availability (Nilesh, 2026-11-06): what the person is doing these days. Separate from
 * `active` (can they sign in at all). Missing = "working".
 */
export const staffStatus = v.union(
  v.literal("working"),
  v.literal("vacation"),
  v.literal("sick"),
  v.literal("off"),
  v.literal("training"),
);
export type StaffStatus = Infer<typeof staffStatus>;

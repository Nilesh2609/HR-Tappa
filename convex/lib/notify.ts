import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** What a notification remembers about the shift (a snapshot; the plan may change again). */
export type PlanSnapshot = {
  employeeId: Id<"employees">;
  locationId: Id<"locations">;
  start: number;
  end: number;
  openEnd?: boolean;
};

/**
 * Tell someone their planned shift was added, changed or removed (the bell, 2026-11-23).
 * Quiet when they changed it themselves, or when the shift is already over: fixing an old plan
 * is bookkeeping, not news.
 */
export async function notifyPlan(
  ctx: MutationCtx,
  kind: "planned" | "changed" | "removed",
  plan: PlanSnapshot,
  by: Doc<"employees">,
) {
  if (plan.employeeId === by._id) return;
  const now = Date.now();
  if (plan.end <= now) return;
  const place = await ctx.db.get(plan.locationId);
  await ctx.db.insert("notifications", {
    employeeId: plan.employeeId,
    kind,
    start: plan.start,
    end: plan.end,
    ...(plan.openEnd ? { openEnd: true } : {}),
    placeName: place?.name ?? "",
    by: by._id,
    at: now,
  });
}

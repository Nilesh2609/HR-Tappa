import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

// Auth helpers. Every Convex function that touches data uses one of these (CLAUDE.md rule 4).
// QueryCtx also covers mutations, because a mutation's ctx has everything a query's has.

/** The signed-in employee, or null if signed out or not linked yet. Does not check `active`. */
export async function getCurrentEmployee(
  ctx: QueryCtx,
): Promise<Doc<"employees"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) return null;
  return await ctx.db
    .query("employees")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();
}

/** The signed-in, active employee. Throws if signed out, not registered, or deactivated. */
export async function requireEmployee(
  ctx: QueryCtx,
): Promise<Doc<"employees">> {
  const employee = await getCurrentEmployee(ctx);
  // ConvexError messages reach the browser as-is; plain Error messages are hidden in production.
  if (employee === null) throw new ConvexError("You're not registered yet. Ask your manager to add you.");
  if (!employee.active) throw new ConvexError("Your account was deactivated. Ask the owner.");
  return employee;
}

/** Like requireEmployee, but only for admins (the owner): staff, hours, stickers, dashboard. */
export async function requireAdmin(ctx: QueryCtx): Promise<Doc<"employees">> {
  const employee = await requireEmployee(ctx);
  if (employee.role !== "admin") throw new ConvexError("Only admins can do this. Ask the owner.");
  return employee;
}

/** Like requireEmployee, but for people who plan the rota: managers and admins. */
export async function requirePlanner(ctx: QueryCtx): Promise<Doc<"employees">> {
  const employee = await requireEmployee(ctx);
  if (employee.role !== "admin" && employee.role !== "manager")
    throw new ConvexError("Only managers and admins can do this.");
  return employee;
}

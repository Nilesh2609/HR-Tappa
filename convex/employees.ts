import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getCurrentEmployee } from "./lib/auth";

const role = v.union(v.literal("manager"), v.literal("worker"));

/**
 * Called by the home page after sign-in. Links the Clerk account to the employee row
 * with the same email (first sign-in), then says where to send the user.
 */
export const linkMe = mutation({
  args: {},
  returns: v.union(
    v.object({ status: v.literal("ok"), role }),
    v.object({ status: v.literal("not_registered") }),
    v.object({ status: v.literal("deactivated") }),
  ),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) throw new ConvexError("Not signed in");

    // Already linked: the normal case after the first sign-in.
    const linked = await getCurrentEmployee(ctx);
    if (linked !== null) {
      return linked.active
        ? { status: "ok" as const, role: linked.role }
        : { status: "deactivated" as const };
    }

    // First sign-in: match by email. Clerk only issues a token after the email is verified
    // with a code, so whoever signs in really owns this address.
    if (!identity.email || identity.emailVerified === false) {
      return { status: "not_registered" as const };
    }
    const employee = await ctx.db
      .query("employees")
      .withIndex("by_email", (q) => q.eq("email", identity.email!.toLowerCase()))
      .unique();
    if (employee === null) return { status: "not_registered" as const };
    if (!employee.active) return { status: "deactivated" as const };

    // If the worker deleted their Clerk account and signed up again, this re-links the row
    // to the new account. The verified email is what proves who they are.
    await ctx.db.patch(employee._id, { clerkId: identity.subject });
    return { status: "ok" as const, role: employee.role };
  },
});

/** The signed-in employee's own profile, or null if not linked yet. Workers only ever see themselves. */
export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      name: v.string(),
      email: v.string(),
      role,
      active: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const employee = await getCurrentEmployee(ctx);
    if (employee === null) return null;
    const { name, email, role, active } = employee;
    return { name, email, role, active };
  },
});

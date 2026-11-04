import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { getCurrentEmployee, requireManager } from "./lib/auth";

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

// ---------- Manager: employee management (roadmap step 4) ----------

/** Trimmed name; throws a readable error if empty or too long. */
function cleanName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (trimmed.length < 1) throw new ConvexError("Name is required");
  if (trimmed.length > 80) throw new ConvexError("Name is too long (max 80 characters)");
  return trimmed;
}

/** Trimmed, lowercase email (CLAUDE.md §5); throws if it doesn't look like an email. */
function cleanEmail(email: string): string {
  const lower = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
    throw new ConvexError("Enter a valid email address");
  }
  return lower;
}

/** Emails must be unique, because sign-in links a Clerk account to the employee by email. */
async function assertEmailFree(
  ctx: QueryCtx,
  email: string,
  exceptId?: Id<"employees">,
) {
  const existing = await ctx.db
    .query("employees")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  if (existing !== null && existing._id !== exceptId) {
    throw new ConvexError(`${existing.name} already uses this email`);
  }
}

/** Everyone, for the manager's Employees page. Active first, then by name. */
export const list = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("employees"),
      name: v.string(),
      email: v.string(),
      role,
      active: v.boolean(),
      signedIn: v.boolean(), // has this person signed in at least once (Clerk account linked)?
      isMe: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const me = await requireManager(ctx);
    const all = await ctx.db.query("employees").collect(); // ~50 rows, so no paging needed
    return all
      .map((e) => ({
        _id: e._id,
        name: e.name,
        email: e.email,
        role: e.role,
        active: e.active,
        signedIn: e.clerkId !== undefined,
        isMe: e._id === me._id,
      }))
      .sort(
        (a, b) =>
          Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
      );
  },
});

/** Add a new employee. They can sign in once they use this email in Clerk. */
export const create = mutation({
  args: { name: v.string(), email: v.string(), role },
  returns: v.id("employees"),
  handler: async (ctx, args) => {
    await requireManager(ctx);
    const name = cleanName(args.name);
    const email = cleanEmail(args.email);
    await assertEmailFree(ctx, email);
    return await ctx.db.insert("employees", {
      name,
      email,
      role: args.role,
      active: true,
    });
  },
});

/** Edit name, email or role. */
export const update = mutation({
  args: { id: v.id("employees"), name: v.string(), email: v.string(), role },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireManager(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null) throw new ConvexError("Employee not found");
    // Stops a manager from locking themselves out of the manager pages.
    if (employee._id === me._id && args.role !== "manager") {
      throw new ConvexError("You can't remove your own manager role");
    }
    const name = cleanName(args.name);
    const email = cleanEmail(args.email);
    await assertEmailFree(ctx, email, employee._id);

    // New email = new identity: unlink the old Clerk account, so the next sign-in
    // must use the new address. Patching a field to undefined removes it.
    const emailChanged = email !== employee.email;
    await ctx.db.patch(employee._id, {
      name,
      email,
      role: args.role,
      ...(emailChanged ? { clerkId: undefined } : {}),
    });
    return null;
  },
});

/** Deactivate (they can't sign in or clock in; their hours stay) or reactivate. */
export const setActive = mutation({
  args: { id: v.id("employees"), active: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireManager(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null) throw new ConvexError("Employee not found");
    if (employee._id === me._id && !args.active) {
      throw new ConvexError("You can't deactivate yourself");
    }
    await ctx.db.patch(employee._id, { active: args.active });
    return null;
  },
});

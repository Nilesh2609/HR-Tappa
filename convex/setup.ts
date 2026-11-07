import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";

// One-time setup for a brand-new (e.g. production) database, which starts with no employees,
// so nobody could sign in as an admin. Internal: only runnable from the Convex dashboard
// (Functions → setup:firstManager → Run) or the CLI, never from the app, so no auth check.
// Both refuse once an admin exists. Everyone else is then added on the Employees page.

/** Create the first admin (the owner). Kept under its old name so existing notes still work. */
export const firstManager = internalMutation({
  args: { name: v.string(), email: v.string() },
  returns: v.id("employees"),
  handler: async (ctx, args) => {
    const name = args.name.trim();
    const email = args.email.trim().toLowerCase();
    if (name.length < 1) throw new ConvexError("Name is required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new ConvexError("Enter a valid email");

    const employees = await ctx.db.query("employees").collect();
    if (employees.some((e) => e.role === "admin")) {
      throw new ConvexError(
        "An admin already exists. Add more people on the Employees page.",
      );
    }
    const sameEmail = employees.find((e) => e.email === email);
    if (sameEmail) {
      await ctx.db.patch(sameEmail._id, { name, role: "admin", active: true });
      return sameEmail._id;
    }
    return await ctx.db.insert("employees", {
      name,
      email,
      role: "admin",
      active: true,
    });
  },
});

/**
 * One-time switch when the Admin role was added (2026-11-05): makes an existing person the
 * admin. Refuses once any admin exists, so it can't be used to take over later.
 *   npx convex run setup:makeAdmin '{"email":"you@example.com"}' --prod
 */
export const makeAdmin = internalMutation({
  args: { email: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const employees = await ctx.db.query("employees").collect();
    if (employees.some((e) => e.role === "admin"))
      throw new ConvexError("An admin already exists");
    const email = args.email.trim().toLowerCase();
    const person = employees.find((e) => e.email === email);
    if (!person) throw new ConvexError("No employee with that email");
    await ctx.db.patch(person._id, { role: "admin", active: true });
    return `${person.name} is now admin`;
  },
});

/**
 * Start the pilot with a clean database (Nilesh, 2026-11-07: "remove all the data", after the
 * NFC chip test). Deletes every shift, planned shift and long-day check, and every person except
 * the admin with `keepEmail`, so that admin can still sign in. Places and their sticker links stay,
 * so chips already written keep working. Hard-deletes on purpose (rule 6 is about real hours;
 * these were test rows). `confirm` must be typed out so it can't run by accident.
 *   npx convex run setup:resetForPilot '{"keepEmail":"you@example.com","confirm":"delete all staff and hours"}' --prod
 */
export const resetForPilot = internalMutation({
  args: {
    keepEmail: v.string(),
    confirm: v.literal("delete all staff and hours"),
  },
  returns: v.object({
    shifts: v.number(),
    plannedShifts: v.number(),
    dayChecks: v.number(),
    employees: v.number(),
    kept: v.string(),
  }),
  handler: async (ctx, args) => {
    const email = args.keepEmail.trim().toLowerCase();
    const employees = await ctx.db.query("employees").collect();
    const keep = employees.find((e) => e.email === email);
    if (!keep || keep.role !== "admin" || !keep.active)
      throw new ConvexError("keepEmail must be an active admin");

    const shifts = await ctx.db.query("shifts").collect();
    for (const s of shifts) await ctx.db.delete(s._id);
    const plans = await ctx.db.query("plannedShifts").collect();
    for (const p of plans) await ctx.db.delete(p._id);
    const checks = await ctx.db.query("dayChecks").collect();
    for (const c of checks) await ctx.db.delete(c._id);
    let removed = 0;
    for (const e of employees) {
      if (e._id === keep._id) continue;
      await ctx.db.delete(e._id);
      removed++;
    }
    return {
      shifts: shifts.length,
      plannedShifts: plans.length,
      dayChecks: checks.length,
      employees: removed,
      kept: keep.name,
    };
  },
});

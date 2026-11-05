import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";

// One-time setup for a brand-new (e.g. production) database, which starts with no employees,
// so nobody could sign in as a manager. Internal: only runnable from the Convex dashboard
// (Functions → setup:firstManager → Run) or the CLI, never from the app, so no auth check.
// It refuses once any manager exists. Everyone else is then added on the Employees page.
export const firstManager = internalMutation({
  args: { name: v.string(), email: v.string() },
  returns: v.id("employees"),
  handler: async (ctx, args) => {
    const name = args.name.trim();
    const email = args.email.trim().toLowerCase();
    if (name.length < 1) throw new ConvexError("Name is required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ConvexError("Enter a valid email");

    const employees = await ctx.db.query("employees").collect();
    if (employees.some((e) => e.role === "manager")) {
      throw new ConvexError("A manager already exists. Add more people on the Employees page.");
    }
    const sameEmail = employees.find((e) => e.email === email);
    if (sameEmail) {
      await ctx.db.patch(sameEmail._id, { name, role: "manager", active: true });
      return sameEmail._id;
    }
    return await ctx.db.insert("employees", { name, email, role: "manager", active: true });
  },
});

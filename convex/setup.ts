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
        "An admin already exists. Add more people on the Staff page.",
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
    if (!person) throw new ConvexError("No person with that email");
    await ctx.db.patch(person._id, { role: "admin", active: true });
    return `${person.name} is now admin`;
  },
});

/**
 * Turn on the "Rooms" line on the Schedule for one place (2026-11-15: the Hotel), or off
 * again with `on: false`. Run once per database:
 *   npx convex run setup:enableRooms '{"name":"Hotel"}' --prod
 */
export const enableRooms = internalMutation({
  args: { name: v.string(), on: v.optional(v.boolean()) },
  returns: v.string(),
  handler: async (ctx, args) => {
    const name = args.name.trim().toLowerCase();
    const place = (await ctx.db.query("locations").collect()).find(
      (l) => l.active && l.name.toLowerCase() === name,
    );
    if (!place) throw new ConvexError(`No active place called ${args.name}`);
    const on = args.on ?? true;
    await ctx.db.patch(place._id, { hasRooms: on ? true : undefined });
    return `${place.name}: rooms ${on ? "on" : "off"}`;
  },
});

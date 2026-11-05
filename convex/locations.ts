import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireManager } from "./lib/auth";
import { randomTagToken } from "./lib/tokens";

// The NFC sticker's link is https://<domain>/tap?t=<tagToken> (CLAUDE.md §3).
// One location for now (multiple locations are out of scope).

/** The active sticker location, or null if none is set up yet (e.g. a fresh database). */
export const current = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("locations"),
      name: v.string(),
      tagToken: v.string(),
    }),
  ),
  handler: async (ctx) => {
    await requireManager(ctx); // the token is effectively the sticker's key: managers only
    const location = await ctx.db
      .query("locations")
      .filter((q) => q.eq(q.field("active"), true))
      .first();
    if (location === null) return null;
    return {
      _id: location._id,
      name: location.name,
      tagToken: location.tagToken,
    };
  },
});

/** First-time setup: create the location and its sticker link. */
export const create = mutation({
  args: { name: v.string() },
  returns: v.id("locations"),
  handler: async (ctx, args) => {
    await requireManager(ctx);
    const name = args.name.trim();
    if (name.length < 2)
      throw new ConvexError("Give the location a name, e.g. Main entrance");
    const existing = await ctx.db
      .query("locations")
      .filter((q) => q.eq(q.field("active"), true))
      .first();
    if (existing !== null)
      throw new ConvexError("A sticker location already exists");
    return await ctx.db.insert("locations", {
      name,
      tagToken: randomTagToken(),
      active: true,
    });
  },
});

/**
 * New sticker link. The old link stops working immediately, so every sticker must be
 * rewritten. Use it if a link was shared or copied (e.g. photographed and used from home).
 */
export const rotateToken = mutation({
  args: { id: v.id("locations") },
  returns: v.string(),
  handler: async (ctx, args) => {
    await requireManager(ctx);
    const location = await ctx.db.get(args.id);
    if (location === null || !location.active)
      throw new ConvexError("Location not found");
    const tagToken = randomTagToken();
    await ctx.db.patch(location._id, { tagToken });
    return tagToken;
  },
});

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requirePlanner } from "./lib/auth";
import { randomTagToken } from "./lib/tokens";

// Places where people work (e.g. Gasthaus and Hotel). Each place has its own NFC sticker,
// whose link is https://<domain>/tap?t=<tagToken> (CLAUDE.md §3), so a tap records where it was.

const MAX_PLACES = 10;

/** Every active place with its sticker token, sorted by name. Managers only. */
export const list = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("locations"),
      name: v.string(),
      tagToken: v.string(),
      hasRooms: v.boolean(), // shown read-only on Places & stickers
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx); // the token is effectively the sticker's key: admins only
    const all = await ctx.db.query("locations").collect(); // a handful of rows
    return all
      .filter((l) => l.active)
      .map((l) => ({
        _id: l._id,
        name: l.name,
        tagToken: l.tagToken,
        hasRooms: l.hasRooms === true,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Place names only (no sticker tokens), for managers planning the rota. */
export const names = query({
  args: {},
  returns: v.array(v.object({ _id: v.id("locations"), name: v.string() })),
  handler: async (ctx) => {
    await requirePlanner(ctx);
    const all = await ctx.db.query("locations").collect();
    return all
      .filter((l) => l.active)
      .map((l) => ({ _id: l._id, name: l.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Add a place and its sticker link. */
export const create = mutation({
  args: { name: v.string() },
  returns: v.id("locations"),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const name = args.name.trim().replace(/\s+/g, " ");
    if (name.length < 2)
      throw new ConvexError("Give the place a name, e.g. Hotel");
    if (name.length > 40)
      throw new ConvexError("Keep the name under 40 characters");
    const active = (await ctx.db.query("locations").collect()).filter(
      (l) => l.active,
    );
    if (active.some((l) => l.name.toLowerCase() === name.toLowerCase()))
      throw new ConvexError(`There is already a place called ${name}`);
    if (active.length >= MAX_PLACES)
      throw new ConvexError(`At most ${MAX_PLACES} places`);
    return await ctx.db.insert("locations", {
      name,
      tagToken: randomTagToken(),
      active: true,
    });
  },
});

/**
 * New sticker link for one place. Its old link stops working immediately, so that place's
 * sticker must be rewritten. Use it if a link was shared or copied (e.g. photographed).
 */
/**
 * Guardrail on "Replace link" (Nilesh 2026-11-20): a replaced link breaks that place's sticker at
 * once, so an admin must also type this password. Checked here on the server, never shipped to
 * the browser; it slows down a mis-click, it isn't a secret login. Change it here if it leaks.
 */
const REPLACE_LINK_PASSWORD = "HRSM2026";

export const rotateToken = mutation({
  args: { id: v.id("locations"), password: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    if (args.password.trim() !== REPLACE_LINK_PASSWORD)
      throw new ConvexError("Wrong password. The link was not replaced.");
    const location = await ctx.db.get(args.id);
    if (location === null || !location.active)
      throw new ConvexError("Place not found");
    const tagToken = randomTagToken();
    await ctx.db.patch(location._id, { tagToken });
    return tagToken;
  },
});

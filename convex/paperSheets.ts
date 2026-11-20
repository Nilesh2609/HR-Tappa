import { ConvexError, v } from "convex/values";
import { daysBetween, isDateKey } from "../lib/time";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";

/**
 * Photos of the paper timesheet, kept next to the hours they cover (Nilesh 2026-11-20). The
 * app never reads them; an admin compares them by eye during the paper + app pilot. Admins only.
 */

/** A one-time address the browser uploads the (already shrunk) photo to. */
export const uploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

function checkRange(from: string, to: string) {
  if (!isDateKey(from) || !isDateKey(to) || daysBetween(from, to) < 0 || daysBetween(from, to) > 93)
    throw new ConvexError("Pick a period of up to 3 months first.");
}

/** Files an uploaded photo under the period (and place) shown on the Timesheet. */
export const add = mutation({
  args: {
    storageId: v.id("_storage"),
    from: v.string(),
    to: v.string(),
    locationId: v.optional(v.id("locations")),
  },
  returns: v.id("paperSheets"),
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    checkRange(args.from, args.to);
    const meta = await ctx.db.system.get(args.storageId);
    if (meta === null) throw new ConvexError("The photo didn't arrive. Try again.");
    if (!(meta.contentType ?? "").startsWith("image/")) {
      await ctx.storage.delete(args.storageId);
      throw new ConvexError("That file isn't a photo.");
    }
    if (meta.size > 15 * 1024 * 1024) {
      await ctx.storage.delete(args.storageId);
      throw new ConvexError("That photo is too big (over 15 MB).");
    }
    return await ctx.db.insert("paperSheets", {
      storageId: args.storageId,
      from: args.from,
      to: args.to,
      ...(args.locationId !== undefined ? { locationId: args.locationId } : {}),
      uploadedBy: me._id,
      uploadedAt: Date.now(),
    });
  },
});

/** Photos whose period overlaps the one shown, newest first, with an address to show them. */
export const list = query({
  args: { from: v.string(), to: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("paperSheets"),
      url: v.union(v.string(), v.null()),
      from: v.string(),
      to: v.string(),
      locationId: v.optional(v.id("locations")),
      uploadedByName: v.optional(v.string()),
      uploadedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    checkRange(args.from, args.to);
    const rows = await ctx.db
      .query("paperSheets")
      .withIndex("by_from", (q) => q.lte("from", args.to))
      .collect();
    const out = [];
    for (const r of rows) {
      if (r.to < args.from) continue;
      const by = await ctx.db.get(r.uploadedBy);
      out.push({
        _id: r._id,
        url: await ctx.storage.getUrl(r.storageId),
        from: r.from,
        to: r.to,
        locationId: r.locationId,
        uploadedByName: by?.name,
        uploadedAt: r.uploadedAt,
      });
    }
    return out.sort((a, b) => b.uploadedAt - a.uploadedAt);
  },
});

/** Removes a photo (a wrong or blurry one). Photos aren't hours, so it is really deleted. */
export const remove = mutation({
  args: { id: v.id("paperSheets") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(args.id);
    if (row === null) return null;
    await ctx.storage.delete(row.storageId);
    await ctx.db.delete(row._id);
    return null;
  },
});

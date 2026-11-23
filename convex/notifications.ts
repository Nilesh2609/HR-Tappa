import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireEmployee } from "./lib/auth";

// The bell (2026-11-23): a person's own notifications only (rule 5). Rows are written by
// `notifyPlan` (convex/lib/notify.ts) when someone else plans, changes or removes their shift.

const SHOWN = 20; // newest first in the bell's list
const COUNTED = 50; // the badge counts unread among these ("9+" past nine anyway)

/** My newest notifications and how many I haven't seen. */
export const mine = query({
  args: {},
  returns: v.object({
    unread: v.number(),
    items: v.array(
      v.object({
        _id: v.id("notifications"),
        kind: v.union(v.literal("planned"), v.literal("changed"), v.literal("removed")),
        start: v.number(),
        end: v.number(),
        openEnd: v.optional(v.boolean()),
        placeName: v.string(),
        byName: v.string(),
        at: v.number(),
        read: v.boolean(),
      }),
    ),
  }),
  handler: async (ctx) => {
    const me = await requireEmployee(ctx);
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_employee_at", (q) => q.eq("employeeId", me._id))
      .order("desc")
      .take(COUNTED);
    const names = new Map<string, string>();
    const items = [];
    for (const n of rows.slice(0, SHOWN)) {
      if (!names.has(n.by)) names.set(n.by, (await ctx.db.get(n.by))?.name ?? "");
      items.push({
        _id: n._id,
        kind: n.kind,
        start: n.start,
        end: n.end,
        ...(n.openEnd ? { openEnd: true } : {}),
        placeName: n.placeName,
        byName: names.get(n.by) ?? "",
        at: n.at,
        read: n.read === true,
      });
    }
    return { unread: rows.filter((n) => n.read !== true).length, items };
  },
});

/** Opening the bell marks everything in it as seen. */
export const markAllRead = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const me = await requireEmployee(ctx);
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_employee_at", (q) => q.eq("employeeId", me._id))
      .order("desc")
      .take(COUNTED);
    for (const n of rows) if (n.read !== true) await ctx.db.patch(n._id, { read: true });
    return null;
  },
});

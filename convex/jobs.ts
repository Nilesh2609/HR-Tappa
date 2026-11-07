import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { requirePlanner } from "./lib/auth";

// Jobs (Head Chef, Service, Reception…): what someone does, separate from their app role.
// The list is set up once (seedStandard); admins and managers read it.

const jobRow = v.object({
  _id: v.id("jobs"),
  name: v.string(),
  locationId: v.optional(v.id("locations")),
  locationName: v.optional(v.string()),
});

/** Active jobs, grouped by place (in place order), then in their own order. */
export const list = query({
  args: {},
  returns: v.array(jobRow),
  handler: async (ctx) => {
    await requirePlanner(ctx);
    const places = new Map(
      (await ctx.db.query("locations").collect()).map((l) => [l._id, l.name]),
    );
    const jobs = (await ctx.db.query("jobs").collect()).filter((j) => j.active);
    return jobs
      .map((j) => ({
        _id: j._id,
        name: j.name,
        locationId: j.locationId,
        locationName: j.locationId ? places.get(j.locationId) : undefined,
        order: j.order,
      }))
      .sort(
        (a, b) =>
          (a.locationName ?? "~").localeCompare(b.locationName ?? "~") ||
          a.order - b.order,
      )
      .map((j) => ({
        _id: j._id,
        name: j.name,
        locationId: j.locationId,
        locationName: j.locationName,
      }));
  },
});

/** The jobs Nilesh listed for Hotel Rennschuh (2026-11-06). */
const HOTEL_RENNSCHUH_JOBS: { place: string; jobs: string[] }[] = [
  {
    place: "Gasthaus",
    jobs: ["Head Chef", "Chef", "Support Chef", "Dish Washing", "Service"],
  },
  {
    place: "Hotel",
    jobs: [
      "Reception",
      "Housekeeping",
      "Hotel kitchen",
      "Breakfast service",
      "Office",
      "Hausmeister",
    ],
  },
];

/**
 * Adds the standard Hotel Rennschuh jobs (skips names that already exist). There is no Jobs
 * page (removed 2026-11-07 at Nilesh's request), so a new database gets its list once with:
 *   npx convex run jobs:seedStandard --prod
 * Internal: only runnable from the CLI or the Convex dashboard, so no auth check.
 */
export const seedStandard = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const places = (await ctx.db.query("locations").collect()).filter(
      (l) => l.active,
    );
    const existing = (await ctx.db.query("jobs").collect()).filter(
      (j) => j.active,
    );
    let order = existing.length;
    let added = 0;
    for (const group of HOTEL_RENNSCHUH_JOBS) {
      const place = places.find(
        (p) => p.name.toLowerCase() === group.place.toLowerCase(),
      );
      for (const name of group.jobs) {
        if (existing.some((j) => j.name.toLowerCase() === name.toLowerCase()))
          continue;
        await ctx.db.insert("jobs", {
          name,
          locationId: place?._id,
          order: order++,
          active: true,
        });
        added++;
      }
    }
    return added;
  },
});

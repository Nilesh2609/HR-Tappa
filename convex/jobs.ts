import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { requireAdmin, requirePlanner } from "./lib/auth";

// Jobs (Head Chef, Service, Reception…): what someone does, separate from their app role.
// Admins manage the list; managers read it to plan the schedule.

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

function cleanJobName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2)
    throw new ConvexError("Give the job a name, e.g. Chef");
  if (trimmed.length > 40)
    throw new ConvexError("Keep the name under 40 characters");
  return trimmed;
}

async function assertNameFree(
  ctx: MutationCtx,
  name: string,
  exceptId?: Id<"jobs">,
) {
  const all = (await ctx.db.query("jobs").collect()).filter((j) => j.active);
  if (
    all.some(
      (j) => j._id !== exceptId && j.name.toLowerCase() === name.toLowerCase(),
    )
  )
    throw new ConvexError(`There is already a job called ${name}`);
}

async function checkPlace(ctx: MutationCtx, id: Id<"locations"> | undefined) {
  if (id === undefined) return undefined;
  const place = await ctx.db.get(id);
  if (place === null || !place.active)
    throw new ConvexError("That place doesn't exist any more");
  return place._id;
}

/** Add a job. */
export const create = mutation({
  args: { name: v.string(), locationId: v.optional(v.id("locations")) },
  returns: v.id("jobs"),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const name = cleanJobName(args.name);
    await assertNameFree(ctx, name);
    const all = await ctx.db.query("jobs").collect();
    return await ctx.db.insert("jobs", {
      name,
      locationId: await checkPlace(ctx, args.locationId),
      order: all.length,
      active: true,
    });
  },
});

/** Rename a job or change its usual place. People and planned shifts keep it. */
export const update = mutation({
  args: {
    id: v.id("jobs"),
    name: v.string(),
    locationId: v.optional(v.id("locations")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const job = await ctx.db.get(args.id);
    if (job === null || !job.active) throw new ConvexError("Job not found");
    const name = cleanJobName(args.name);
    await assertNameFree(ctx, name, job._id);
    await ctx.db.patch(job._id, {
      name,
      locationId: await checkPlace(ctx, args.locationId),
    });
    return null;
  },
});

/** Hide a job from the lists. Past planned shifts still show its name. */
export const archive = mutation({
  args: { id: v.id("jobs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const job = await ctx.db.get(args.id);
    if (job !== null) await ctx.db.patch(job._id, { active: false });
    return null;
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

/** One tap on an empty Jobs page: adds the standard Hotel Rennschuh jobs (skips existing names). */
export const addStandard = mutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    await requireAdmin(ctx);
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

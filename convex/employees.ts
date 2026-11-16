import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import {
  getCurrentEmployee,
  requireAdmin,
  requireEmployee,
  requirePlanner,
} from "./lib/auth";
import { placesOf, staffStatus } from "./lib/staff";

const role = v.union(
  v.literal("admin"),
  v.literal("manager"),
  v.literal("worker"),
);

/** Languages the app is available in (Settings). */
const language = v.union(v.literal("en"), v.literal("de"));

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
      .withIndex("by_email", (q) =>
        q.eq("email", identity.email!.toLowerCase()),
      )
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
      homeLocationId: v.optional(v.id("locations")),
      language: v.optional(language),
      places: v.array(v.string()), // names of the places they work at (Settings)
    }),
  ),
  handler: async (ctx) => {
    const employee = await getCurrentEmployee(ctx);
    if (employee === null) return null;
    const { name, email, role, active, language } = employee;
    const places: string[] = [];
    for (const id of placesOf(employee)) {
      const place = await ctx.db.get(id);
      if (place !== null && place.active) places.push(place.name);
    }
    return {
      name,
      email,
      role,
      active,
      homeLocationId: placesOf(employee)[0],
      language,
      places,
    };
  },
});

/** Settings: the signed-in person's own language. Only changes their own row. */
export const setMyLanguage = mutation({
  args: { language },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireEmployee(ctx);
    await ctx.db.patch(me._id, { language: args.language });
    return null;
  },
});

// ---------- Manager: employee management (roadmap step 4) ----------

/** Trimmed name; throws a readable error if empty or too long. */
function cleanName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (trimmed.length < 1) throw new ConvexError("Name is required");
  if (trimmed.length > 80)
    throw new ConvexError("Name is too long (max 80 characters)");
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

/** Every place must be an active place; duplicates are dropped. The first is the main one. */
async function checkPlaces(
  ctx: MutationCtx,
  ids: Id<"locations">[] | undefined,
): Promise<{
  locationIds: Id<"locations">[];
  homeLocationId?: Id<"locations">;
}> {
  const unique = [...new Set(ids ?? [])];
  for (const id of unique) {
    const place = await ctx.db.get(id);
    if (place === null || !place.active)
      throw new ConvexError("That place doesn't exist any more");
  }
  return { locationIds: unique, homeLocationId: unique[0] };
}

/** Trimmed note, or undefined when empty. */
function cleanNote(note: string | undefined): string | undefined {
  const trimmed = note?.trim() ?? "";
  if (trimmed.length > 500)
    throw new ConvexError("Keep the note under 500 characters");
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Change only the private note. Managers can do this from the Schedule (they don't see the
 * Staff page); admins also edit it in the Staff dialog.
 */
export const setNote = mutation({
  args: { id: v.id("employees"), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requirePlanner(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null) throw new ConvexError("This person isn't in the staff list any more");
    await ctx.db.patch(employee._id, { note: cleanNote(args.note) });
    return null;
  },
});

/** Change only the status (working, on vacation, sick…). Managers can do this from the Schedule. */
export const setStatus = mutation({
  args: { id: v.id("employees"), status: staffStatus },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requirePlanner(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null) throw new ConvexError("This person isn't in the staff list any more");
    await ctx.db.patch(employee._id, { status: args.status });
    return null;
  },
});

/** The usual job must be an active job (or left empty). */
async function checkJob(
  ctx: MutationCtx,
  id: Id<"jobs"> | undefined,
): Promise<Id<"jobs"> | undefined> {
  if (id === undefined) return undefined;
  const job = await ctx.db.get(id);
  if (job === null || !job.active)
    throw new ConvexError("That job doesn't exist any more");
  return job._id;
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
      homeLocationId: v.optional(v.id("locations")), // main place
      homeLocationName: v.optional(v.string()),
      locationIds: v.array(v.id("locations")), // every place they work at
      locationNames: v.array(v.string()),
      status: staffStatus,
      jobId: v.optional(v.id("jobs")),
      jobName: v.optional(v.string()),
      note: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const me = await requireAdmin(ctx);
    const all = await ctx.db.query("employees").collect(); // ~50 rows, so no paging needed
    const places = new Map(
      (await ctx.db.query("locations").collect())
        .filter((l) => l.active)
        .map((l) => [l._id, l.name]),
    );
    const jobs = new Map(
      (await ctx.db.query("jobs").collect())
        .filter((j) => j.active)
        .map((j) => [j._id, j.name]),
    );
    return all
      .map((e) => {
        // A removed place counts as "not set".
        const ids = placesOf(e).filter((id) => places.has(id));
        return {
          _id: e._id,
          name: e.name,
          email: e.email,
          role: e.role,
          active: e.active,
          signedIn: e.clerkId !== undefined,
          homeLocationId: ids[0],
          homeLocationName: ids[0] ? places.get(ids[0]) : undefined,
          locationIds: ids,
          locationNames: ids.map((id) => places.get(id)!),
          status: e.status ?? ("working" as const),
          // An archived job counts as "no job".
          jobId:
            e.jobId !== undefined && jobs.has(e.jobId) ? e.jobId : undefined,
          jobName: e.jobId !== undefined ? jobs.get(e.jobId) : undefined,
          note: e.note,
          isMe: e._id === me._id,
        };
      })
      .sort(
        (a, b) =>
          Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
      );
  },
});

/** Add a new employee. They can sign in once they use this email in Clerk. */
export const create = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    role,
    locationIds: v.optional(v.array(v.id("locations"))),
    status: v.optional(staffStatus),
    jobId: v.optional(v.id("jobs")),
    note: v.optional(v.string()),
  },
  returns: v.id("employees"),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const name = cleanName(args.name);
    const email = cleanEmail(args.email);
    await assertEmailFree(ctx, email);
    const places = await checkPlaces(ctx, args.locationIds);
    const jobId = await checkJob(ctx, args.jobId);
    const note = cleanNote(args.note);
    return await ctx.db.insert("employees", {
      name,
      email,
      role: args.role,
      active: true,
      ...places,
      status: args.status,
      jobId,
      note,
    });
  },
});

/**
 * Edit name, email, role, places, status, job or note. Places, status, job and note change only
 * when sent (omitted = keep). The Staff dialog sends only what was changed in it, so a dialog
 * left open while a manager set "Sick" or a note on the Schedule doesn't undo that.
 * `jobId: null` clears the usual job; `note: ""` clears the note.
 */
export const update = mutation({
  args: {
    id: v.id("employees"),
    name: v.string(),
    email: v.string(),
    role,
    locationIds: v.optional(v.array(v.id("locations"))),
    status: v.optional(staffStatus),
    jobId: v.optional(v.union(v.id("jobs"), v.null())),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null) throw new ConvexError("This person isn't in the staff list any more");
    const isMe = employee._id === me._id;
    // Stops a manager from locking themselves out of the manager pages.
    if (isMe && args.role !== "admin") {
      throw new ConvexError("You can't take away your own admin access");
    }
    const name = cleanName(args.name);
    const email = cleanEmail(args.email);
    const emailChanged = email !== employee.email;
    // A new email unlinks your own sign-in on the spot (lock-out; with a typo and no other
    // admin, nobody could fix it in the app). Refused for yourself even when other admins
    // exist: one of them makes the change while staying signed in, so a typo can be fixed.
    if (isMe && emailChanged) {
      const otherAdmin = (await ctx.db.query("employees").collect()).some(
        (e) => e._id !== me._id && e.role === "admin" && e.active,
      );
      throw new ConvexError(
        otherAdmin
          ? "To change your own email, ask another admin"
          : "To change your own email, ask another admin. Make someone else an admin first.",
      );
    }
    await assertEmailFree(ctx, email, employee._id);

    // New email = new identity: unlink the old Clerk account, so the next sign-in
    // must use the new address. Patching a field to undefined removes it.
    await ctx.db.patch(employee._id, {
      name,
      email,
      role: args.role,
      ...(args.locationIds !== undefined
        ? await checkPlaces(ctx, args.locationIds)
        : {}),
      ...(args.status !== undefined ? { status: args.status } : {}),
      ...(args.jobId !== undefined
        ? { jobId: await checkJob(ctx, args.jobId ?? undefined) }
        : {}),
      ...(args.note !== undefined ? { note: cleanNote(args.note) } : {}),
      ...(emailChanged ? { clerkId: undefined } : {}),
    });
    return null;
  },
});

/**
 * Planned shifts of one person that start at or after `from` (the page's clock; a query
 * doesn't re-run as time passes). The Staff page shows this before deactivating someone.
 */
export const plannedFrom = query({
  args: { id: v.id("employees"), from: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const plans = await ctx.db
      .query("plannedShifts")
      .withIndex("by_employee_start", (q) =>
        q.eq("employeeId", args.id).gte("start", args.from),
      )
      .collect();
    return plans.length;
  },
});

/**
 * Deactivate (they can't sign in or clock in; their hours stay) or reactivate.
 * Deactivating also deletes their planned shifts that start from now on, so no plans of
 * someone who can't come stay on the Schedule. Plans aren't worked hours: rule 6 is about
 * `shifts`, which this never touches. Past plans stay (hidden); reactivating restores none.
 * Returns how many planned shifts were removed.
 */
export const setActive = mutation({
  args: { id: v.id("employees"), active: v.boolean() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const me = await requireAdmin(ctx);
    const employee = await ctx.db.get(args.id);
    if (employee === null) throw new ConvexError("This person isn't in the staff list any more");
    if (employee._id === me._id && !args.active) {
      throw new ConvexError("You can't deactivate yourself");
    }
    await ctx.db.patch(employee._id, { active: args.active });
    if (args.active) return 0;
    const future = await ctx.db
      .query("plannedShifts")
      .withIndex("by_employee_start", (q) =>
        q.eq("employeeId", employee._id).gte("start", Date.now()),
      )
      .collect();
    for (const plan of future) await ctx.db.delete(plan._id);
    return future.length;
  },
});

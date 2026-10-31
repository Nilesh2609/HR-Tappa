import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

// Test data for development. This is an internalMutation, so browsers can't call it.
// Only you can run it, from the Convex dashboard or the CLI, so it needs no auth check (CLAUDE.md rule 4).
//
// Run it with:  npx convex run seed:run '{"managerEmail":"you@example.com"}'
// Use the email you'll sign in with in step 3, so you become the manager.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const URL_SAFE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// 24 random URL-safe characters. The alphabet has exactly 64 characters, so `byte % 64` is unbiased.
function randomTagToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => URL_SAFE[b % 64]).join("");
}

export const run = internalMutation({
  args: {
    managerEmail: v.optional(v.string()),
    managerName: v.optional(v.string()),
  },
  returns: v.object({
    employees: v.number(),
    shifts: v.number(),
    tapPath: v.string(),
  }),
  handler: async (ctx, args) => {
    // Refuse to run twice, so real data is never mixed with fake data.
    const existing = await ctx.db.query("employees").first();
    if (existing !== null) {
      throw new Error(
        "Seed skipped: the employees table already has data. Clear the tables in the Convex dashboard first.",
      );
    }

    const now = Date.now(); // server time (rule 1)

    // --- Location + NFC tag ---
    const tagToken = randomTagToken();
    const locationId = await ctx.db.insert("locations", {
      name: "Main entrance",
      tagToken,
      active: true,
    });

    // --- Employees ---
    const managerId = await ctx.db.insert("employees", {
      name: args.managerName?.trim() || "Test Manager",
      email: (args.managerEmail ?? "manager@example.com").trim().toLowerCase(),
      role: "manager",
      active: true,
    });

    const workers = [
      { name: "Anna Becker", email: "anna@example.com", active: true },
      { name: "Ben Schulz", email: "ben@example.com", active: true },
      { name: "Carla Weber", email: "carla@example.com", active: true },
      { name: "Deniz Yilmaz", email: "deniz@example.com", active: true },
      { name: "Emil Hoffmann", email: "emil@example.com", active: false }, // deactivated
    ];
    const [anna, ben, carla, deniz, emil] = await Promise.all(
      workers.map((w) => ctx.db.insert("employees", { ...w, role: "worker" })),
    );

    // --- Shifts ---
    // Times are relative to now, so the data always looks recent.
    // Shifts on different days start 24h apart and last at most ~9h, so they never overlap.
    let shiftCount = 0;
    const nfcShift = async (
      employeeId: Id<"employees">,
      clockIn: number,
      clockOut?: number,
    ) => {
      shiftCount++;
      return await ctx.db.insert("shifts", {
        employeeId,
        locationId,
        clockIn,
        clockOut,
        source: "nfc",
      });
    };

    // Normal closed shifts over the last 5 days for the four active workers.
    const active = [anna, ben, carla, deniz];
    for (let day = 1; day <= 5; day++) {
      for (const [i, employeeId] of active.entries()) {
        const start = now - day * DAY - i * 15 * MINUTE;
        const length = 8 * HOUR + ((day * 7 + i * 11) % 45) * MINUTE; // 8h00m to 8h44m
        await nfcShift(employeeId, start, start + length);
      }
    }

    // Anna is clocked in right now (started 2h ago).
    await nfcShift(anna, now - 2 * HOUR);

    // Ben forgot to clock out: open for 14h, so the dashboard should flag it (rule 9).
    await nfcShift(ben, now - 14 * HOUR);

    // Carla's shift 2 days ago was corrected by the manager (audit trail, rule 7).
    const carlaShift = await ctx.db
      .query("shifts")
      .withIndex("by_employee_clockIn", (q) =>
        q.eq("employeeId", carla).gte("clockIn", now - 2 * DAY - HOUR),
      )
      .first();
    if (carlaShift !== null && carlaShift.clockOut !== undefined) {
      await ctx.db.patch(carlaShift._id, {
        originalClockIn: carlaShift.clockIn,
        originalClockOut: carlaShift.clockOut,
        clockOut: carlaShift.clockOut + 30 * MINUTE,
        editedBy: managerId,
        editedAt: now - DAY,
        editReason: "Stayed late for inventory, forgot to tap out",
      });
    }

    // Deniz double-tapped 3 days ago: a voided duplicate (rule 6: void, never delete).
    shiftCount++;
    await ctx.db.insert("shifts", {
      employeeId: deniz,
      locationId,
      clockIn: now - 3 * DAY - 45 * MINUTE + 3 * MINUTE,
      clockOut: now - 3 * DAY - 45 * MINUTE + 4 * MINUTE,
      source: "nfc",
      voided: true,
      editedBy: managerId,
      editedAt: now - 2 * DAY,
      editReason: "Duplicate tap",
    });

    // Deniz's phone was dead 6 days ago: the manager added the shift by hand.
    shiftCount++;
    await ctx.db.insert("shifts", {
      employeeId: deniz,
      clockIn: now - 6 * DAY,
      clockOut: now - 6 * DAY + 7 * HOUR + 30 * MINUTE,
      source: "manual",
      editedBy: managerId,
      editedAt: now - 5 * DAY,
      editReason: "Phone battery dead, added from paper sheet",
    });

    // Emil (deactivated) still has old shifts. History stays when someone leaves.
    for (let day = 8; day <= 10; day++) {
      const start = now - day * DAY;
      await nfcShift(emil, start, start + 6 * HOUR);
    }

    return {
      employees: 1 + workers.length,
      shifts: shiftCount,
      tapPath: `/tap?t=${tagToken}`,
    };
  },
});

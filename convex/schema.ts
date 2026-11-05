import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Data model: see CLAUDE.md §5. All times are UTC milliseconds from the server.
export default defineSchema({
  employees: defineTable({
    name: v.string(),
    email: v.string(), // always lowercase
    clerkId: v.optional(v.string()), // set on first sign-in via email match
    // admin = owner (everything); manager = plans shifts (rota); worker = own shifts only.
    role: v.union(
      v.literal("admin"),
      v.literal("manager"),
      v.literal("worker"),
    ),
    active: v.boolean(),
    // Where they usually work (Gasthaus or Hotel). Used to group and filter staff; the place
    // of each shift comes from the sticker they tapped (shifts.locationId).
    homeLocationId: v.optional(v.id("locations")),
  })
    .index("by_email", ["email"])
    .index("by_clerkId", ["clerkId"]),

  locations: defineTable({
    name: v.string(),
    tagToken: v.string(), // random 24-char URL-safe string, printed on the NFC sticker URL
    active: v.boolean(),
  }).index("by_token", ["tagToken"]),

  shifts: defineTable({
    employeeId: v.id("employees"),
    locationId: v.optional(v.id("locations")),
    clockIn: v.number(),
    clockOut: v.optional(v.number()), // undefined = open shift
    source: v.union(v.literal("nfc"), v.literal("manual")),
    // Audit trail: originals are copied here on the first manager edit.
    originalClockIn: v.optional(v.number()),
    originalClockOut: v.optional(v.number()),
    editedBy: v.optional(v.id("employees")),
    editedAt: v.optional(v.number()),
    editReason: v.optional(v.string()),
    voided: v.optional(v.boolean()), // never hard-delete shifts
  })
    .index("by_employee_clockIn", ["employeeId", "clockIn"])
    .index("by_clockIn", ["clockIn"])
    // Convex indexes missing fields as undefined, so clockOut === undefined finds open shifts fast.
    .index("by_employee_open", ["employeeId", "clockOut"]),

  // The rota: shifts a manager plans ahead. Separate from `shifts` (what was actually worked),
  // so a plan can never change recorded hours. Times are UTC ms (rule 2); a planned shift
  // belongs to the Berlin date it starts (rule 3).
  plannedShifts: defineTable({
    employeeId: v.id("employees"),
    locationId: v.id("locations"),
    start: v.number(),
    end: v.number(),
    updatedBy: v.id("employees"),
    updatedAt: v.number(),
  })
    .index("by_start", ["start"])
    .index("by_employee_start", ["employeeId", "start"]),
});

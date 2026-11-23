import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { staffStatus } from "./lib/staff";

/**
 * A break inside a worked shift (unpaid, ArbZG §4), from the worker's taps: "Start break" and
 * the next tap ends it. Server time only (rule 1). `end` missing = on a break right now. The tap
 * ids make a retried request a no-op, as for clock-in/out.
 */
export const breakSpan = v.object({
  start: v.number(),
  end: v.optional(v.number()),
  startTapId: v.optional(v.string()),
  endTapId: v.optional(v.string()),
});
/** A break in a history snapshot (times only). */
const breakTimes = v.object({ start: v.number(), end: v.optional(v.number()) });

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
    homeLocationId: v.optional(v.id("locations")), // main place = first of locationIds
    // Every place they work at (e.g. Gasthaus, Hotel, Office). Shown as tags.
    locationIds: v.optional(v.array(v.id("locations"))),
    // Working / on vacation / sick / day off / training. Missing = working.
    status: v.optional(staffStatus),
    // Their usual job (Chef, Service, Reception…). Each planned shift can use another job.
    // Separate from `role`, which only decides what they can open in the app.
    jobId: v.optional(v.id("jobs")),
    // Private note for admins and managers (e.g. "No late shifts on Fridays"). Workers never
    // see it: `employees.me` doesn't return it.
    note: v.optional(v.string()),
    // The language they chose in Settings. Missing = follow the phone's language.
    language: v.optional(v.union(v.literal("en"), v.literal("de"))),
  })
    .index("by_email", ["email"])
    .index("by_clerkId", ["clerkId"]),

  // Jobs people do (Head Chef, Dish Washing, Reception, Hausmeister…). `locationId` is where
  // the job usually is, only for sorting and labels: anyone can be planned for any job anywhere.
  jobs: defineTable({
    name: v.string(),
    locationId: v.optional(v.id("locations")),
    order: v.number(), // display order
    active: v.boolean(),
  }),

  locations: defineTable({
    name: v.string(),
    tagToken: v.string(), // random 24-char URL-safe string, printed on the NFC sticker URL
    active: v.boolean(),
    // Has hotel rooms: the Schedule shows a "Rooms" line per day (booked rooms that night),
    // to plan housekeeping and breakfast against. Missing = no rooms (Gasthaus, Office).
    // Switched on once with `setup:enableRooms`.
    hasRooms: v.optional(v.boolean()),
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
    // Every admin change, oldest first (added by hand / edited / removed), so earlier
    // reasons and times aren't lost when editedBy/At/Reason show only the latest one.
    // Times are the shift's times right after that change. Missing on older rows.
    history: v.optional(
      v.array(
        v.object({
          action: v.union(
            v.literal("add"),
            v.literal("edit"),
            v.literal("remove"),
          ),
          by: v.id("employees"),
          at: v.number(),
          reason: v.string(),
          clockIn: v.number(),
          clockOut: v.optional(v.number()),
          // Breaks right after that change (missing on entries from before breaks existed).
          breaks: v.optional(v.array(breakTimes)),
          declaredBreakMin: v.optional(v.number()),
        }),
      ),
    ),
    // Breaks the worker tapped (Start break → next tap ends it). Missing = none.
    breaks: v.optional(v.array(breakSpan)),
    // "Break taken? 30 min", answered on the clock-out receipt (or typed by an admin) when no
    // break was tapped. 0 = "None". The legal minimum still applies on top (lib/breaks.ts).
    declaredBreakMin: v.optional(v.number()),
    // Audit (rule 7): the breaks as they were before the first admin change after breaks
    // existed. Copied once, like originalClockIn/Out.
    originalBreaks: v.optional(
      v.object({
        breaks: v.array(breakTimes),
        declaredBreakMin: v.optional(v.number()),
      }),
    ),
    // "Did you start earlier?" (Nilesh 2026-11-20): the worker tapped in late for a planned
    // shift and says when they really started. Nothing changes until an admin decides: approve
    // = clockIn becomes `at` (an audited admin edit, rule 7); decline = clockIn stays. Missing =
    // never asked.
    startClaim: v.optional(
      v.object({
        at: v.number(), // the start they asked for (UTC ms, before clockIn)
        askedAt: v.number(), // server time of the request
        planStart: v.optional(v.number()), // the planned start they were late for
        decided: v.optional(
          v.object({ approved: v.boolean(), by: v.id("employees"), at: v.number() }),
        ),
      }),
    ),
    // Id the /tap page made for the tap that clocked this shift in / out. A "Try again" after
    // an answer got lost sends the same id, so the tap is never recorded twice.
    tapInId: v.optional(v.string()),
    tapOutId: v.optional(v.string()),
  })
    .index("by_employee_clockIn", ["employeeId", "clockIn"])
    .index("by_clockIn", ["clockIn"])
    // Convex indexes missing fields as undefined, so clockOut === undefined finds open shifts fast.
    .index("by_employee_open", ["employeeId", "clockOut"]),

  // Days over the 10-hour limit that an admin has checked and confirmed, with the reason
  // (e.g. "Private party"). The shifts themselves are never cut or changed by this.
  dayChecks: defineTable({
    employeeId: v.id("employees"),
    date: v.string(), // Berlin date "YYYY-MM-DD" (the day the shifts started, rule 3)
    reason: v.string(),
    confirmedBy: v.id("employees"),
    confirmedAt: v.number(),
    // The day's finished total when it was confirmed. The check only counts while the day
    // is still at most this long; if a later edit or shift makes it longer, it needs
    // checking again. Missing on rows from before 2026-11-08 = needs checking again.
    confirmedTotalMs: v.optional(v.number()),
  }).index("by_employee_date", ["employeeId", "date"]),

  // Booked rooms per night at a place with rooms (the Hotel), typed in on the Schedule by an
  // admin or manager. One row per place and Berlin date; no row = not set yet.
  roomCounts: defineTable({
    locationId: v.id("locations"),
    date: v.string(), // Berlin date "YYYY-MM-DD" (the night that starts that day)
    rooms: v.number(), // whole number 0–999
    updatedBy: v.id("employees"),
    updatedAt: v.number(),
  }).index("by_location_date", ["locationId", "date"]),

  // Photos of the paper timesheet (Nilesh 2026-11-20; the pilot runs alongside paper). Only
  // stored and shown next to the hours of the same period, never read automatically (that would
  // need a paid service). Filed under the date range on screen when it was taken. Admins only.
  paperSheets: defineTable({
    storageId: v.id("_storage"),
    from: v.string(), // Berlin date "YYYY-MM-DD" (start of the period shown)
    to: v.string(), // Berlin date "YYYY-MM-DD"
    locationId: v.optional(v.id("locations")), // the place picked on the Timesheet, if one was
    uploadedBy: v.id("employees"),
    uploadedAt: v.number(),
  }).index("by_from", ["from"]),

  // The rota: shifts a manager plans ahead. Separate from `shifts` (what was actually worked),
  // so a plan can never change recorded hours. Times are UTC ms (rule 2); a planned shift
  // belongs to the Berlin date it starts (rule 3).
  plannedShifts: defineTable({
    employeeId: v.id("employees"),
    locationId: v.id("locations"),
    start: v.number(),
    end: v.number(),
    jobId: v.optional(v.id("jobs")), // the job for this shift (set from their usual job)
    // "End not fixed" (e.g. a Gasthaus evening that ends when the last guest leaves). `end` is
    // then the expected end, used for planned hours and checks; shown as "17:00–open".
    openEnd: v.optional(v.boolean()),
    // Planned unpaid break in minutes (0/15/30/45/60). Planned hours subtract it. Missing = none.
    breakMin: v.optional(v.number()),
    updatedBy: v.id("employees"),
    updatedAt: v.number(),
    // "Not coming today" (sick, no-show…), marked by an admin on the dashboard. The plan
    // stays; it just stops counting as "Not clocked in". Missing = expected to come.
    absence: v.optional(
      v.object({
        reason: v.string(),
        markedBy: v.id("employees"),
        markedAt: v.number(),
      }),
    ),
  })
    .index("by_start", ["start"])
    .index("by_employee_start", ["employeeId", "start"]),

  // The bell (2026-11-23): one row per change to someone's upcoming planned shift, made by
  // someone else. A snapshot of the shift, so it still reads right after the plan changes again
  // or is removed. In the app only (no email, no push).
  notifications: defineTable({
    employeeId: v.id("employees"), // whose shift it is (who sees it)
    kind: v.union(
      v.literal("planned"), // a new shift for them
      v.literal("changed"), // day, times or place changed
      v.literal("removed"), // taken off the schedule (or handed to someone else)
    ),
    start: v.number(),
    end: v.number(),
    openEnd: v.optional(v.boolean()),
    placeName: v.string(),
    by: v.id("employees"),
    at: v.number(),
    read: v.optional(v.boolean()), // missing = not seen yet
  }).index("by_employee_at", ["employeeId", "at"]),
});

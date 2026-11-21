import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalQuery } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { isDateKey } from "../lib/time";

/**
 * Reading a photo of the paper timesheet (Nilesh 2026-11-21: camera → the system reads it → the
 * admin checks and edits every row → the rows are added as worked shifts). Claude reads the
 * photo (Messages API, vision + structured outputs, plain fetch: no SDK dependency). Nothing is
 * saved here: the rows go back to the page for the check step, and only what the admin
 * confirms is added (`shifts.addManual`, with the reason "Added from paper timesheet").
 *
 * Needs the Convex environment variable ANTHROPIC_API_KEY (set once in the Convex dashboard;
 * each read costs about 1–3 cents). Admins only.
 */

const MODEL = "claude-opus-5-5";

/** Who and where, for matching the handwriting to real names and places (admin check). */
export const context = internalQuery({
  args: {},
  returns: v.object({
    staff: v.array(v.object({ id: v.id("employees"), name: v.string() })),
    places: v.array(v.object({ id: v.id("locations"), name: v.string() })),
  }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const staff = (await ctx.db.query("employees").collect()).map((e) => ({
      id: e._id,
      name: e.name,
    }));
    const places = (await ctx.db.query("locations").collect())
      .filter((l) => l.active)
      .map((l) => ({ id: l._id, name: l.name }));
    return { staff, places };
  },
});

const row = v.object({
  employeeId: v.union(v.id("employees"), v.null()),
  writtenName: v.string(),
  date: v.string(), // "YYYY-MM-DD" or "" when unreadable
  clockIn: v.string(), // "HH:mm" or ""
  clockOut: v.string(), // "HH:mm" or ""
  breakMin: v.union(v.number(), v.null()),
  locationId: v.union(v.id("locations"), v.null()),
  unsure: v.boolean(),
  note: v.string(),
});

// The shape Claude must answer in (structured outputs: guaranteed valid JSON).
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rows", "readable"],
  properties: {
    readable: {
      type: "boolean",
      description: "false if the photo is not a timesheet or is too blurry to read",
    },
    rows: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "name",
          "matchedName",
          "date",
          "clockIn",
          "clockOut",
          "breakMinutes",
          "place",
          "unsure",
          "note",
        ],
        properties: {
          name: { type: "string", description: "the name exactly as written" },
          matchedName: {
            type: "string",
            description: "the matching name from the staff list, or \"\" if not sure",
          },
          date: { type: "string", description: "YYYY-MM-DD, or \"\" if unreadable" },
          clockIn: { type: "string", description: "24h HH:mm, or \"\"" },
          clockOut: { type: "string", description: "24h HH:mm, or \"\"" },
          breakMinutes: {
            anyOf: [{ type: "integer" }, { type: "null" }],
            description: "break in minutes, null if none written",
          },
          place: { type: "string", description: "one of the place names, or \"\"" },
          unsure: {
            type: "boolean",
            description: "true if any value in this row was hard to read or guessed",
          },
          note: { type: "string", description: "short reason when unsure, else \"\"" },
        },
      },
    },
  },
} as const;

type Answer = {
  readable: boolean;
  rows: {
    name: string;
    matchedName: string;
    date: string;
    clockIn: string;
    clockOut: string;
    breakMinutes: number | null;
    place: string;
    unsure: boolean;
    note: string;
  }[];
};

/** Bytes → base64 in the Convex runtime (no Buffer), in chunks so big photos don't overflow. */
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

type ReadResult = {
  readable: boolean;
  rows: {
    employeeId: Id<"employees"> | null;
    writtenName: string;
    date: string;
    clockIn: string;
    clockOut: string;
    breakMin: number | null;
    locationId: Id<"locations"> | null;
    unsure: boolean;
    note: string;
  }[];
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const read = action({
  args: {
    storageId: v.id("_storage"),
    from: v.string(), // the period shown, so dates without a year can be placed
    to: v.string(),
    placeId: v.optional(v.id("locations")), // the place picked on the Timesheet, if any
  },
  returns: v.object({ readable: v.boolean(), rows: v.array(row) }),
  handler: async (ctx, args): Promise<ReadResult> => {
    // Typed by hand: the query lives in this file, so inferring it would be circular.
    const { staff, places }: {
      staff: { id: Id<"employees">; name: string }[];
      places: { id: Id<"locations">; name: string }[];
    } = await ctx.runQuery(internal.paperRead.context, {});
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key)
      throw new ConvexError(
        "Reading paper sheets isn't set up yet. An admin needs to add the reading key in Convex.",
      );
    const blob = await ctx.storage.get(args.storageId);
    if (blob === null) throw new ConvexError("The photo didn't arrive. Try again.");
    const media = blob.type === "image/png" ? "image/png" : "image/jpeg";
    const data = toBase64(new Uint8Array(await blob.arrayBuffer()));

    const prompt = [
      "This is a photo of a handwritten paper timesheet from a hotel and restaurant in Germany.",
      "Read every line that records someone's work: the person, the day, the time they started,",
      "the time they finished, any break, and where they worked.",
      `The sheet covers ${args.from} to ${args.to}; use that to fill in a missing year or month.`,
      "Write dates as YYYY-MM-DD and times as 24-hour HH:mm (\"8.30\" is 08:30, \"17\" is 17:00).",
      "A finish time earlier than the start time means the shift ended after midnight; keep the",
      "times as written.",
      `Staff list (match handwriting to one of these when you are confident): ${staff
        .map((s) => s.name)
        .join("; ")}.`,
      `Places: ${places.map((p) => p.name).join("; ")}.`,
      "Leave a field empty rather than invent it, and mark the row unsure with a short note when",
      "anything was hard to read. Skip lines that are crossed out or are only headings or totals.",
    ].join(" ");

    let res: Response;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2026-10-21",
          // If the model declines for safety reasons, the API retries on a fallback model.
          "anthropic-beta": "server-side-fallback-2026-07-01",
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 16000,
          fallbacks: "default",
          output_config: {
            effort: "medium",
            format: { type: "json_schema", schema: SCHEMA },
          },
          messages: [
            {
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: media, data } },
                { type: "text", text: prompt },
              ],
            },
          ],
        }),
      });
    } catch {
      throw new ConvexError("Couldn't reach the reading service. Try again.");
    }
    if (!res.ok) {
      console.error("paperRead", res.status, await res.text());
      throw new ConvexError(
        res.status === 401
          ? "The reading key isn't valid. An admin needs to check it in Convex."
          : "The sheet couldn't be read right now. Try again.",
      );
    }
    const body = (await res.json()) as {
      stop_reason?: string;
      content?: { type: string; text?: string }[];
    };
    if (body.stop_reason === "refusal" || body.stop_reason === "max_tokens")
      throw new ConvexError("The sheet couldn't be read. Try a clearer photo.");
    const text = (body.content ?? []).find((b) => b.type === "text")?.text ?? "";
    let answer: Answer;
    try {
      answer = JSON.parse(text) as Answer;
    } catch {
      throw new ConvexError("The sheet couldn't be read. Try a clearer photo.");
    }

    const byName = (name: string) => {
      const n = name.trim().toLowerCase();
      if (!n) return null;
      return staff.find((s) => s.name.trim().toLowerCase() === n)?.id ?? null;
    };
    const placeOf = (name: string) => {
      const n = name.trim().toLowerCase();
      return places.find((p) => p.name.trim().toLowerCase() === n)?.id ?? null;
    };
    return {
      readable: answer.readable,
      rows: (answer.rows ?? []).map((r) => {
        const employeeId = byName(r.matchedName) ?? byName(r.name);
        const date = isDateKey(r.date) ? r.date : "";
        const clockIn = HHMM.test(r.clockIn) ? r.clockIn : "";
        const clockOut = HHMM.test(r.clockOut) ? r.clockOut : "";
        const breakMin =
          typeof r.breakMinutes === "number" && r.breakMinutes >= 0 && r.breakMinutes <= 240
            ? Math.round(r.breakMinutes)
            : null;
        return {
          employeeId,
          writtenName: r.name,
          date,
          clockIn,
          clockOut,
          breakMin,
          locationId: placeOf(r.place) ?? args.placeId ?? null,
          // Anything we couldn't fill in or match is a row to look at twice.
          unsure: r.unsure || !employeeId || !date || !clockIn || !clockOut,
          note: r.note,
        };
      }),
    };
  },
});

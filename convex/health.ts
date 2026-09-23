import { v } from "convex/values";
import { query } from "./_generated/server";

// Public health check for the home page. It reads no data, so it needs no auth check.
export const ping = query({
  args: {},
  returns: v.string(),
  handler: async () => {
    return "ok";
  },
});

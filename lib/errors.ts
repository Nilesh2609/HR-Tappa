import { ConvexError } from "convex/values";

// Turns an error from a Convex call into text we can show the user.
// Our functions throw ConvexError("plain message"); anything else is unexpected.
export function errorMessage(err: unknown): string {
  if (err instanceof ConvexError && typeof err.data === "string") return err.data;
  return "Something went wrong. Please try again.";
}

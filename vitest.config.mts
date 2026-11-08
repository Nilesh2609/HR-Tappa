import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Regression tests (docs/testing.md). No network, Clerk or Convex deployment needed:
// - convex/**/*.test.ts run the real Convex functions on convex-test's in-memory backend,
//   in the edge-runtime environment (close to Convex's own runtime).
// - lib/**/*.test.ts are plain helpers (time zones, 10-hour limit) in Node.
export default defineConfig({
  // Same "@/…" import alias as the app (tsconfig paths).
  resolve: {
    alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) }],
  },
  test: {
    // Same time zone on every machine, so a test can't pass only because the laptop is in
    // Berlin: the app must get Berlin times from Intl, never from the machine's zone.
    env: { TZ: "UTC" },
    projects: [
      {
        extends: true,
        test: {
          name: "convex",
          include: ["convex/**/*.test.ts"],
          environment: "edge-runtime",
          server: { deps: { inline: ["convex-test"] } },
        },
      },
      {
        extends: true,
        test: {
          name: "lib",
          include: ["lib/**/*.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});

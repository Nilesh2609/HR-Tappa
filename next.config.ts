import type { NextConfig } from "next";
import { REDIRECTS } from "./lib/redirects";

// NEXT_PUBLIC_LOCAL_AUTH=1 is set only by `scripts/screenshots.mjs` (local screenshots, no
// Clerk keys): Clerk is swapped for a tiny stand-in that signs in with a local test token, and
// the build goes to its own folder. Vercel never sets it, so the live build is unchanged.
const localAuth = process.env.NEXT_PUBLIC_LOCAL_AUTH === "1";

const nextConfig: NextConfig = {
  // Renamed pages ("Rota" → Schedule, "Hours" → Timesheet); old links keep working.
  async redirects() {
    return REDIRECTS;
  },
  ...(localAuth && {
    distDir: ".next-local",
    devIndicators: false, // keep the Next "N" badge out of screenshots
    turbopack: {
      resolveAlias: {
        "@clerk/nextjs/server": "./scripts/local/clerk-server-shim.ts",
        "@clerk/nextjs": "./scripts/local/clerk-shim.tsx",
      },
    },
  }),
};

export default nextConfig;

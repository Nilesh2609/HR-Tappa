import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // "Rota" was renamed "Schedule" (2026-11-06); old bookmarks and links keep working.
  async redirects() {
    return [{ source: "/rota", destination: "/schedule", permanent: true }];
  },
};

export default nextConfig;

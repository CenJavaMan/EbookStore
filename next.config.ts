import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

const nextConfig: NextConfig = {
  // The test runner builds into its own folder so its data cache and lock never mix with `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    // Covers are served by Payload from private storage and optimized here.
    // Only that exact path (no query strings) may be optimized.
    localPatterns: [{ pathname: '/api/covers/file/**', search: '' }],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withPayload(nextConfig);

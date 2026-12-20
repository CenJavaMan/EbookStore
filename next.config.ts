import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The test runner builds into its own folder so its data cache and lock never mix with `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    // Covers are served by Payload from private storage and optimized here.
    // Only that exact path (no query strings) may be optimized.
    localPatterns: [{ pathname: '/api/covers/file/**', search: '' }],
  },
  async headers() {
    const demo = process.env.DEMO_MODE === 'true'
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          // Demo sites must never be indexed, including the API and admin.
          ...(demo ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
        ],
      },
    ]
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

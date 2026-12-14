import type { NextConfig } from "next";

// ponytail: cacheComponents off — every page is per-user (Access identity), so there is nothing to prerender.
const nextConfig: NextConfig = {
  // SOW uploads go through a server action; allow up to 10 MB files.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev());

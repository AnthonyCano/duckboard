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

// Local bindings only: Workers AI always runs on Cloudflare, so it needs `wrangler login`. Start with
// CF_REMOTE=1 npm run dev to call the real models; otherwise set AI_MOCK=1 in .dev.vars.
import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev({ remoteBindings: !!process.env.CF_REMOTE }));

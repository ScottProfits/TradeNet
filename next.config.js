/** @type {import('next').NextConfig} */
// build-cache-bust: 2026-08-29a — force a clean route build (rooms sub-routes)
const nextConfig = {
  serverExternalPackages: ["protobufjs", "ws", "yahoo-finance2"],
  images: {
    // Without this, Next.js refuses to optimize Supabase-hosted images
    // ("hostname not configured"), which is why `unoptimized` was used
    // everywhere — that serves full-resolution originals (often multi-MB
    // screen captures) for what should be small thumbnails, which is the
    // real cause of the slow/blank feed loading.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "nxcjjpfiubjrnlribnma.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      // Profile photos that came from sign-up (Clerk) — resized for avatars.
      { protocol: "https", hostname: "img.clerk.com" },
      { protocol: "https", hostname: "images.clerk.dev" },
    ],
    // Cache resized images for a week (avatar URLs change when replaced).
    minimumCacheTTL: 604800,
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [
        ...(Array.isArray(config.externals) ? config.externals : []),
        "protobufjs",
        "ws",
        "yahoo-finance2",
      ];
    }
    return config;
  },
};
module.exports = nextConfig;

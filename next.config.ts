import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Mode standalone diaktifkan saat build Docker Linux (Windows non-admin tidak mengizinkan symlink standalone pnpm).
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
  images: {
    unoptimized: true,
  },
  logging: {
    serverFunctions: false,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "25mb",
    },
  },
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Images are resized in the browser before upload; no server-side optimization.
  images: { unoptimized: true },
  // Stops `next dev` from rewriting AGENTS.md.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;

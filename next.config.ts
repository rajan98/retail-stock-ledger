import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stops `next dev` from rewriting AGENTS.md.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;

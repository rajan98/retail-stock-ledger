import type { NextConfig } from "next";

// `initOpenNextCloudflareForDev()` is deliberately not called: `next dev` runs on Node, where
// core/runtime never reads Cloudflare bindings. Use `pnpm cf:preview` to run on workerd.
const nextConfig: NextConfig = {
  // Keeps postgres.js unbundled so OpenNext can pick its `workerd` export.
  serverExternalPackages: ["postgres"],
  // No server-side image processing (ADR-0007): sharp cannot run on Workers, so keep it out of the server bundle.
  images: { unoptimized: true },
  outputFileTracingExcludes: {
    "next-server": ["**/node_modules/sharp/**", "**/node_modules/@img/**"],
  },
  // next-server.js requires these lazily, but Next 16.5 leaves them out of the standalone output unless the app has
  // Go route handlers, so `cf:build` cannot resolve them. Remove once OpenNext handles this.
  outputFileTracingIncludes: {
    "/*": ["./node_modules/.pnpm/next@*/node_modules/next/dist/server/lib/native-{route,headers}*.js"],
  },
  // Stops `next dev` from rewriting AGENTS.md.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;

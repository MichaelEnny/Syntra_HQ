import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Agents follow the root CLAUDE.md, so Next must not write AGENTS.md on `pnpm dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The shared package ships TypeScript source, so Next compiles it.
  transpilePackages: ["@repo/shared"],
};

export default nextConfig;

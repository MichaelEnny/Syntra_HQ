import type { NextConfig } from "next";
import { SECURITY_HEADER_RULES } from "./lib/security/headers";

const nextConfig: NextConfig = {
  // Agents follow the root CLAUDE.md, so Next must not write AGENTS.md on `pnpm dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The shared package ships TypeScript source, so Next compiles it.
  transpilePackages: ["@repo/shared"],
  async headers() {
    return SECURITY_HEADER_RULES;
  },
};

export default nextConfig;

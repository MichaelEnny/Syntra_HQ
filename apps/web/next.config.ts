import type { NextConfig } from "next";
import { FRAME_HEADER_RULES } from "./lib/embed/frameHeaders";

const nextConfig: NextConfig = {
  // Agents follow the root CLAUDE.md, so Next must not write AGENTS.md on `pnpm dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The shared package ships TypeScript source, so Next compiles it.
  transpilePackages: ["@repo/shared"],
  async headers() {
    return FRAME_HEADER_RULES;
  },
};

export default nextConfig;

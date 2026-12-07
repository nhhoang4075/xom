import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@xom/adapters", "@xom/protocol", "@xom/core", "@xom/ui", "@xom/world-view"],
  reactStrictMode: false,
  agentRules: false,
};

export default config;

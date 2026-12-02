import type { NextConfig } from "next";

const config: NextConfig = {
  // workspace packages ship TypeScript source
  transpilePackages: ["@xom/protocol", "@xom/core", "@xom/ui", "@xom/world-view"],
  // the world socket is opened in effects; strict mode would double-connect in dev
  reactStrictMode: false,
  // do not let `next dev` write an AGENTS.md into the app
  agentRules: false,
};

export default config;

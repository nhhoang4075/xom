import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@xom/adapters", "@xom/protocol", "@xom/core", "@xom/ui", "@xom/world-view"],
  async headers() {
    return [
      {
        source: "/recording-layout",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
  reactStrictMode: false,
  agentRules: false,
};

export default config;

import type { NextConfig } from "next";
import { SITE_LOCALES } from "./src/content/locales";

// /de, /fr, /ja … are served by pages/lang/[locale].tsx; Turkish is the root
const codes = SITE_LOCALES.filter((l) => l.code !== "tr").map((l) => l.code).join("|");

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  reactStrictMode: true,
  async rewrites() {
    return [
      { source: `/:locale(${codes})`, destination: "/lang/:locale" },
      { source: `/:locale(${codes})/:path*`, destination: "/lang/:locale/:path*" },
    ];
  },
  async redirects() {
    // keep a single address per language page
    return [
      // the bare domain goes to www, the one public address
      {
        source: "/:path*",
        has: [{ type: "host", value: "open-password.com" }],
        destination: "https://www.open-password.com/:path*",
        permanent: true,
      },
      { source: "/lang/:locale",destination: "/:locale", permanent: true },
      { source: "/lang/:locale/:path*", destination: "/:locale/:path*", permanent: true },
    ];
  },
};

export default nextConfig;

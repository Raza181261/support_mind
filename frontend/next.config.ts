import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A small, self-contained server for the Docker image
  output: "standalone",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Системний промпт тренера читається з диска в route handler-ах —
  // явно включаємо файл у серверний бандл (Vercel).
  outputFileTracingIncludes: {
    "/api/coach/**": ["./prompts/**/*"],
  },
};

export default nextConfig;

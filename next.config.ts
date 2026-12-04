import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `npm run dev:phone`: відкривати дев-сервер з телефону в тій самій Wi-Fi мережі.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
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

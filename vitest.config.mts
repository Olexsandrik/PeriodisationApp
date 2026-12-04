import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    // `server-only` кидає помилку поза React Server Components — у тестах підміняємо порожнім модулем.
    alias: { "server-only": path.resolve(import.meta.dirname, "src/test/empty.ts") },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});

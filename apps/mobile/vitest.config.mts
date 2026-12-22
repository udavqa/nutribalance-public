import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Тесты чистой логики (без React Native): итоги дня, политика очереди, форматирование.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/**/*.test.ts"] },
});

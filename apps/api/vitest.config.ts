import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    // Все тесты работают с одной тестовой базой
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});

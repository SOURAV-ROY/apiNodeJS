import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["tests/**/*.test.js", "utils/csrf/**/*.test.js"],
    globalSetup: ["./tests/globalSetup.mjs"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

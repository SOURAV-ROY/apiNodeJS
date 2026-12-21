import { defineConfig } from "vitest/config";

const INTEGRATION_TESTS = [
  "tests/integration/auth.test.js",
  "tests/integration/bootcamps.test.js",
  "tests/integration/courses.test.js",
  "tests/integration/models_controllers_production.test.js",
  "tests/integration/mongo_session_store_integration.test.js",
  "tests/integration/reproduce_csrf.test.js",
  "tests/integration/reviews.test.js",
  "tests/integration/users.test.js",
];

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          globals: true,
          include: ["tests/unit/**/*.test.js"],
          fileParallelism: true,
          maxWorkers: 4,
          testTimeout: 30000,
          hookTimeout: 30000,
        },
      },
      {
        test: {
          name: "integration",
          environment: "node",
          globals: true,
          include: INTEGRATION_TESTS,
          globalSetup: ["./tests/globalSetup.mjs"],
          fileParallelism: false,
          testTimeout: 30000,
          hookTimeout: 30000,
        },
      },
    ],
  },
});

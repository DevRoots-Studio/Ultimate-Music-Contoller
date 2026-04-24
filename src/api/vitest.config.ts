import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.e2e-spec.ts", "src/**/*.spec.ts"],
    hookTimeout: 120000,
    testTimeout: 120000,
    globals: true,
  },
});

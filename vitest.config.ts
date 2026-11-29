import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8", include: ["src/core/**", "src/score/**"], exclude: ["src/score/*cli.ts"],
      thresholds: { "src/core/**": { lines: 90 }, "src/score/**": { lines: 90 } },
    },
  },
});

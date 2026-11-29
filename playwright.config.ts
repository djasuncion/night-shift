import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:4207" },
  webServer: { command: "node tests/e2e/serve.mjs", url: "http://localhost:4207", reuseExistingServer: false },
});

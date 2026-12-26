import { defineConfig } from "@playwright/test";
import base from "../playwright.config.ts";

export default defineConfig(base, {
  testDir: "./shots",
  testMatch: "*.shot.ts",
  // Playwright clears its output directory on each invocation. Keep the gallery separate.
  outputDir: "../test-results/shots",
});

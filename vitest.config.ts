import { defineConfig } from "vitest/config";

// Unit tests cover pure logic only, so they skip the Cloudflare and React plugins.
export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
});

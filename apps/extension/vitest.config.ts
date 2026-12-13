import { defineConfig } from "vitest/config";

// Unit tests for the playlist logic and the API client. They stub `chrome` and `fetch`,
// so they run in Node without a browser.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});

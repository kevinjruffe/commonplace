import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    exclude: ["test/e2e/**", "node_modules/**", "dist/**"],
  },
  resolve: {
    alias: {
      "@commonplace/contracts": new URL("../../packages/contracts/src/index.ts", import.meta.url)
        .pathname,
    },
  },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      exclude: ["src/main.tsx", "src/vite-env.d.ts"],
      include: ["src/**/*.{ts,tsx}"],
      provider: "v8",
      reporter: ["text", "html"],
      reportsDirectory: "coverage",
      thresholds: {
        branches: 80,
        functions: 90,
        lines: 90,
        statements: 90,
      },
    },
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

import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./apps/web/test/e2e",
  webServer: [
    {
      command: "npm run dev -w @commonplace/api",
      url: "http://localhost:8787/health",
      reuseExistingServer: true,
    },
    {
      command: "npm run dev -w @commonplace/web",
      url: "http://localhost:5173",
      reuseExistingServer: true,
    },
  ],
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});

import { defineConfig, devices } from "@playwright/test";

const apiUrl = "http://localhost:18787";
const webUrl = "http://localhost:15173";

export default defineConfig({
  testDir: "./apps/web/test/e2e",
  webServer: [
    {
      command: "npm run dev -w @commonplace/api",
      env: {
        ...process.env,
        E2E_TEST_MODE: "true",
        PORT: "18787",
        WEB_ORIGIN: webUrl,
      },
      url: `${apiUrl}/health`,
      reuseExistingServer: false,
    },
    {
      command: "npm run dev -w @commonplace/web -- --port 15173",
      env: {
        ...process.env,
        VITE_API_URL: apiUrl,
      },
      url: webUrl,
      reuseExistingServer: false,
    },
  ],
  use: {
    baseURL: webUrl,
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});

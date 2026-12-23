import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const url = `http://127.0.0.1:${PORT}`;

// Runs against the production build with the sample mailbox only. The blank keys
// below override .env.local, so no run can reach Google or Anthropic.
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  workers: 1,
  use: { baseURL: url },
  projects: [
    // Uses the installed Google Chrome; set E2E_CHANNEL=msedge (or "chromium") otherwise.
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: process.env.E2E_CHANNEL || "chrome" } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: process.env.E2E_CHANNEL || "chrome" } },
  ],
  webServer: {
    command: `npm run start -- -p ${PORT}`,
    url,
    reuseExistingServer: false,
    env: {
      APP_URL: url,
      DEMO_MODE: "true",
      DATABASE_PATH: "./data/e2e.db",
      ANTHROPIC_API_KEY: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    },
  },
});

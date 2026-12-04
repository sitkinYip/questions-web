import { defineConfig, devices } from "@playwright/test";

const e2ePort = Number.parseInt(process.env.E2E_PORT ?? "5173", 10);
const e2eBaseUrl = `http://127.0.0.1:${e2ePort}`;
const minigamePort = process.env.E2E_MINIGAME_PORT ?? String(e2ePort + 1);
const minigameOrigin = `http://127.0.0.1:${minigamePort}`;
const localBrowserChannel = process.env.CI
  ? {}
  : { channel: "chrome" as const };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  failOnFlakyTests: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: e2eBaseUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], ...localBrowserChannel },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"], ...localBrowserChannel },
    },
    {
      name: "mobile-webkit",
      use: { ...devices["iPhone 13"] },
    },
  ],
  webServer: [
    {
      command: `pnpm dev --port ${e2ePort}`,
      env: { VITE_MINIGAME_ALLOWED_ORIGINS: minigameOrigin },
      url: e2eBaseUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "node scripts/mock-api-server.mjs",
      env: { MOCK_API_HOST: "127.0.0.1", MOCK_API_PORT: minigamePort },
      url: `${minigameOrigin}/minigames/star-trail/0000000001/index.html`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});

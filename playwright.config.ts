import { defineConfig, devices } from "@playwright/test"

/**
 * Local:      pnpm build && pnpm test:e2e   (starts the app on :3995)
 * Production: BASE_URL=https://fairlead-mcp-server.vercel.app pnpm test:e2e
 */
const baseURL = process.env.BASE_URL ?? "http://localhost:3995"

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [["list"]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } }, testMatch: /mobile\.spec/ },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: "pnpm start --port 3995", url: baseURL, reuseExistingServer: true, timeout: 120_000, env: { FAIRLEAD_API_KEYS: "", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" } },
})

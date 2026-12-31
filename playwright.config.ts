import { defineConfig, devices } from "@playwright/test";
import { E2E_URL } from "./tests/e2e/env";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { baseURL: E2E_URL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm build && pnpm exec tsx --conditions=react-server tests/e2e/server.ts",
    url: `${E2E_URL}/login`,
    timeout: 300_000,
    reuseExistingServer: false,
  },
});

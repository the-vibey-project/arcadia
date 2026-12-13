// Browser tests (Playwright + axe) against the built site served by `wrangler dev`, the same
// Worker that deploys. Build first (`npm run build:web` at the root), then `npm run e2e`.
// Locally they drive the installed Chrome; CI installs Playwright's Chromium.
import { defineConfig, devices } from '@playwright/test';

const PORT = 8787;
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], ...(ci ? {} : { channel: 'chrome' }) },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], ...(ci ? {} : { channel: 'chrome' }) },
    },
  ],
  webServer: {
    command: 'npm start',
    url: `http://localhost:${String(PORT)}/api/health`,
    reuseExistingServer: !ci,
    timeout: 60_000,
  },
});

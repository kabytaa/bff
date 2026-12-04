import { defineConfig, devices } from '@playwright/test';

import { TABLECARDS_WEB_URL } from './playwright.config';

// Keep Playwright failure context from snapshotting an active payment form.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

export default defineConfig({
  testDir: './src',
  testMatch: '**/paddle-sandbox.spec.ts',
  outputDir: './test-results/paddle-sandbox',
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: TABLECARDS_WEB_URL,
    actionTimeout: 15_000,
    serviceWorkers: 'block',
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
});

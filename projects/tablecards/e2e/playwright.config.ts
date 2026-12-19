import { defineConfig, devices } from '@playwright/test';

export const TABLECARDS_AUTH_URL = 'https://auth-dev.tofler.app';
export const TABLECARDS_WEB_URL = 'https://tablecards-dev.tofler.app';

export default defineConfig({
  testDir: './src',
  // The full suite creates accounts and projects on shared cloud deployments.
  grep: process.env['TABLECARDS_FULL_HOSTED'] === '1' ? /.*/ : /@smoke\b/,
  testIgnore: [
    '**/production-smoke.spec.ts',
    '**/operator-work.spec.ts',
    '**/operator-live.spec.ts',
    '**/test-users.spec.ts',
    '**/paddle-sandbox.spec.ts',
  ],
  // Keep hosted artifacts separate from the repository's local browser suites.
  outputDir: './test-results',
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 3 * 60 * 1_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    actionTimeout: 20_000,
    baseURL: TABLECARDS_WEB_URL,
    // Hosted synthetic authorization grants must never be retained in traces.
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 900 },
      },
    },
    {
      name: 'mobile-webkit',
      testMatch: /(?:user-stories|remediation|manual-ai|analytics)\.spec\.ts/u,
      use: { ...devices['iPhone 13'] },
    },
  ],
});

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: 'list',
  outputDir: '/tmp/v0-workspace/playwright-test-results',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    ...devices['Desktop Chrome'],
    headless: true,
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    env: { ...process.env, CLOUDFLARE_WORKERS: 'true' },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

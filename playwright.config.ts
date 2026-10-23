import { defineConfig, devices } from '@playwright/test';

const viewport = { width: 1600, height: 900 };

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/output',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173', viewport },
  webServer: {
    command: 'npx vite build && npx vite preview',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 180_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport }, grep: /@smoke/ },
  ],
});

import { defineConfig, devices } from '@playwright/test';

const viewport = { width: 1600, height: 900 };
// 헤드리스 크로미움은 기본으로 CPU(SwiftShader)로 그려 1fps도 안 나온다. 맥에서는 실제 GPU(Metal)를 쓴다.
const gpuArgs = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];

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
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport, launchOptions: { args: gpuArgs } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport }, grep: /@smoke/ },
  ],
});

import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          exclude: ['src/**/*.browser.test.ts', 'src/**/*.slow.test.ts'],
        },
      },
      {
        extends: true,
        optimizeDeps: { include: ['three', 'postprocessing'] },
        test: {
          name: 'browser',
          include: ['src/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: 'chromium' }],
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'slow',
          environment: 'node',
          include: ['src/**/*.slow.test.ts'],
          exclude: ['src/**/*.browser.slow.test.ts'],
          testTimeout: 600_000,
        },
      },
      {
        // 게임 전체를 짓는 무거운 브라우저 시험(트랙 바꾸기 등). 시험 파일들이 한 탭의 메인 스레드를 나눠 써서
        // 다른 브라우저 시험과 같이 돌면 그쪽이 시간 초과가 나므로 test:slow에서 따로 돌린다.
        extends: true,
        optimizeDeps: { include: ['three', 'postprocessing'] },
        test: {
          name: 'browser-slow',
          include: ['src/**/*.browser.slow.test.ts'],
          testTimeout: 600_000,
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});

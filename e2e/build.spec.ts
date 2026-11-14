import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('배포 빌드에는 개발 확인용 모델이 없고 에셋 출처 목록은 있다', async ({ request }) => {
  // public/dev-assets(라이선스 확인 안 된 모델)는 빌드 결과물에 실리면 안 된다(vite.config.ts의 drop-dev-assets).
  expect(existsSync('dist/dev-assets')).toBe(false);
  // 게임 안 크레딧 화면이 읽는 파일.
  const res = await request.get('/assets/credits.json');
  expect(res.ok()).toBe(true);
  const items = (await res.json()) as unknown[];
  expect(items.length).toBeGreaterThan(0);
});

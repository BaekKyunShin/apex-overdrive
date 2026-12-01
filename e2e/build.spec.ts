import { existsSync, readdirSync, readFileSync } from 'node:fs';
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

test('배포 빌드에는 성능 실험실(src/app/perfLab)이 없다', () => {
  // 측정 빌드(vite build --mode perf)에만 들어간다. Game.start의 import.meta.env 분기가 배포 빌드에서 통째로 빠져야 한다.
  const js = readdirSync('dist/assets').filter((f) => f.endsWith('.js'));
  expect(js.length).toBeGreaterThan(0);
  expect(js.some((f) => f.startsWith('perfLab'))).toBe(false);
  for (const f of js) expect(readFileSync(`dist/assets/${f}`, 'utf8')).not.toContain('__apexLab');
});

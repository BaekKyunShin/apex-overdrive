import { expect, test, type Page } from '@playwright/test';

const TIMES = ['day', 'sunset', 'night'] as const;
const WEATHERS = ['clear', 'rain', 'fog', 'snow'] as const;

/** 성능 예산(높음 품질, 도심 서킷 출발선, 실사 차 8대 기준). */
const BUDGET = { calls: 650, triangles: 3_000_000 };

async function open(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // 출발 전 시네마틱(cine=0으로 끔) 없이 출발선 추적 카메라 화면을 잰다.
  await page.goto(`/?cine=0&${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-ready', '1');
  // 몇 프레임 그려 통계가 찰 때까지
  await page.waitForFunction(() => ((window as unknown as { __apex?: { frames: number } }).__apex?.frames ?? 0) > 20, undefined, { timeout: 30_000 });
  return errors;
}

test('도심 서킷이 오류 없이 열리고 성능 예산 안에서 그린다 @smoke', async ({ page }) => {
  const errors = await open(page, 'tod=sunset&weather=clear');
  const stats = await page.evaluate(() => (window as unknown as { __apex: { calls: number; triangles: number } }).__apex);
  expect(stats.calls).toBeGreaterThan(10);
  expect(stats.calls).toBeLessThan(BUDGET.calls);
  expect(stats.triangles).toBeLessThan(BUDGET.triangles);
  expect(errors).toEqual([]);
});

for (const tod of TIMES) {
  for (const weather of WEATHERS) {
    test(`시간대 ${tod} × 날씨 ${weather}: 오류 없음 + 스크린샷`, async ({ page }, info) => {
      const errors = await open(page, `tod=${tod}&weather=${weather}`);
      await page.waitForTimeout(400);
      await page.screenshot({ path: info.outputPath(`${tod}-${weather}.png`) });
      expect(errors).toEqual([]);
    });
  }
}

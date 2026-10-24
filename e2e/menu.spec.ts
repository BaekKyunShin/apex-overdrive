import { expect, test } from '@playwright/test';

test('타이틀 → 메인 → 레이스 설정 → 출발하면 시네마틱(건너뛰기) 뒤 신호등과 HUD가 보인다', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?quality=low');
  await expect(page.locator('html')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.mn-title')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '레이스 시작' }).click();
  await expect(page.locator('.mn-head')).toHaveText('레이스 설정');
  await page.getByRole('button', { name: '출발', exact: true }).click();
  await expect(page.locator('.mn')).toBeHidden();
  // 출발 전 시네마틱: 레터박스·타이틀 카드, 아무 키나 누르면 건너뛴다.
  await expect(page.locator('html')).toHaveAttribute('data-phase', 'intro');
  await expect(page.locator('.cine-title')).toContainText(/neo city circuit/i);
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-phase', 'grid');
  await expect(page.locator('.hud-lights')).toBeVisible();
  await expect(page.locator('.hud')).not.toHaveClass(/is-hidden/);
  expect(errors).toEqual([]);
});

test('완주 기록이 저장되고 새로고침 뒤 기록 화면에 남는다', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 800, height: 450 });
  await page.goto('/?laps=1&ai=0&autopilot=1&timescale=8&quality=low');
  await expect(page.locator('.hud-results')).toBeVisible({ timeout: 200_000 });
  await expect(page.getByRole('button', { name: /다시 하기/ })).toBeVisible();
  await page.goto('/?quality=low');
  await expect(page.locator('.mn-title')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '기록' }).click();
  await expect(page.locator('.mn-record__v').first()).not.toHaveText('--:--.---');
});

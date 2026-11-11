import type { ScreenRender } from '../types';

/**
 * 결과: 결과표는 HUD가 그린다. 여기서는 그 뒤의 행동만 — 조작 안내 줄에 R 다시 하기 · M 메뉴로(눌러도 된다).
 * Enter·Space는 쓰지 않는다(결승 직후 누르고 있던 주행 키로 잘못 넘어가지 않게).
 */
export const results: ScreenRender = (ctx) => ({
  prompts: [
    { keys: ['R'], label: '다시 하기', action: () => ctx.restart() },
    { keys: ['M'], label: '메뉴로', action: () => ctx.toMenu() },
  ],
  onKey(e) {
    if (e.code !== 'KeyR' && e.code !== 'KeyM') return false;
    if (e.repeat) return true;
    if (e.code === 'KeyR') ctx.restart();
    else ctx.toMenu();
    return true;
  },
});

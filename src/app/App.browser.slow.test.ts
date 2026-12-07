import { beforeAll, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import type { KeyboardInput } from '../input/keyboard';
import { App } from './App';
import { parseLaunchParams } from './launchParams';

/**
 * 키 리스너 순서(App.ts): Game의 KeyboardInput(window keydown)이 Menu 것보다 먼저 등록돼 있어야
 * 메뉴에서 누른 Enter가 키 기록 → 메뉴 처리(계속하기) → setPaused(false)의 눌림 지우기 순서로 돌아 첫 주행 프레임에 남지 않는다.
 * 게임 전체를 짓는 무거운 시험이라 browser-slow 프로젝트에서 돈다.
 */
describe('App — 메뉴 키가 주행으로 새지 않는다', () => {
  beforeAll(async () => {
    await page.viewport(320, 180);
  });

  it('일시정지 화면에서 Enter로 계속하면 그 Enter가 첫 프레임의 확인(confirm)으로 남지 않는다', { timeout: 120_000 }, () => {
    const canvas = document.createElement('canvas');
    const ui = document.createElement('div');
    document.body.append(canvas, ui);
    // 주소로 바로 달린다(메뉴 숨김). 차는 직접 만든 모델로(개발 모델 경로는 워크트리에 없어 바로 실패한다).
    const search = '?ai=0&laps=1&quality=low&devmodel=1&perfcheck=0';
    const app = new App(canvas, ui, parseLaunchParams(search), search);
    const kb = (app.game as unknown as { keyboard: KeyboardInput }).keyboard;
    expect(app.menu.visible).toBe(false);

    app.game.setPaused(true);
    app.menu.show('pause');
    expect(app.menu.visible).toBe(true);
    // 일시정지 첫 항목 「계속하기」에 포커스가 있다 → Enter = 계속하기.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' }));
    expect(app.menu.visible).toBe(false);
    expect(kb.wasPressed('confirm')).toBe(false);

    // 비교: 메뉴가 받지 않는 레이스 중 Enter는 그대로 남는다(시험이 눌림을 제대로 보는지).
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Enter', key: 'Enter' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' }));
    expect(kb.wasPressed('confirm')).toBe(true);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { mount, press, repeatKey, type Mounted } from './screenTestKit';

let m: Mounted;
beforeEach(() => {
  m = mount();
});
afterEach(() => m.dispose());

const item = (name: string): HTMLElement => m.$$('.k-item').find((b) => b.textContent?.startsWith(name))!;
const armed = (): string[] => m.$$('.k-item.is-armed').map((b) => b.firstChild?.textContent ?? '');

describe('일시정지 — 목록', () => {
  it('계속하기 · 다시 시작 · 메뉴로, 첫 포커스는 계속하기', () => {
    m.menu.show('pause');
    expect(m.$$('.k-item').map((b) => b.firstChild?.textContent)).toEqual(['계속하기', '다시 시작', '메뉴로']);
    expect(m.focused()).toBe(item('계속하기'));
    expect(m.$$('.k-plate.is-on')).toHaveLength(1);
  });

  it('계속하기는 바로 한다(Enter·Esc)', async () => {
    m.menu.show('pause');
    await press('{Enter}');
    expect(m.calls.resume).toBe(1);
    expect(m.menu.visible).toBe(false);
    m.menu.show('pause');
    await press('{Escape}');
    expect(m.calls.resume).toBe(2);
  });
});

describe('일시정지 — 레이스를 버리는 행동은 한 번 더', () => {
  it('다시 시작: 처음 누르면 확인 상태(경고 한 줄 + 조작 안내 줄), 한 번 더 누르면 실행', async () => {
    m.menu.show('pause');
    await press('{ArrowDown}');
    expect(item('다시 시작').textContent).toContain('같은 조건으로 처음부터');
    await press('{Enter}');
    expect(m.calls.restart).toBe(0);
    expect(m.menu.visible).toBe(true);
    expect(armed()).toEqual(['다시 시작']);
    expect(item('다시 시작').textContent).toContain('기록은 남지 않습니다');
    expect(m.$('[role="status"]')!.textContent).toContain('한 번 더 누르면 다시 시작합니다');
    expect(m.prompts()).toContain('레이스 버리고 다시 시작');
    expect(m.prompts()).toContain('취소');
    await press('{Enter}');
    expect(m.calls.restart).toBe(1);
    expect(m.menu.visible).toBe(false);
  });

  it('메뉴로도 같다', async () => {
    m.menu.show('pause');
    await press('{ArrowUp}');
    await press(' ');
    expect(m.calls.backToMenu).toBe(0);
    expect(armed()).toEqual(['메뉴로']);
    expect(m.prompts()).toContain('레이스 버리고 메뉴로');
    await press(' ');
    expect(m.calls.backToMenu).toBe(1);
    expect(m.screen()).toBe('main');
  });

  it('확인 상태의 빨간 띠는 화면에 그 한 곳뿐이다', async () => {
    m.menu.show('pause');
    const red = (): number => m.$$('.mn-screen *').filter((el) => getComputedStyle(el, '::before').backgroundColor === 'rgb(255, 59, 48)').length;
    expect(red()).toBe(0);
    await press('{ArrowDown}');
    await press('{Enter}');
    expect(red()).toBe(1);
  });

  it('다른 항목으로 옮기면 확인 상태가 풀린다 — 돌아와서 한 번 누른 것으로는 실행되지 않는다', async () => {
    m.menu.show('pause');
    await press('{ArrowDown}');
    await press('{Enter}');
    expect(armed()).toEqual(['다시 시작']);
    await press('{ArrowDown}');
    expect(armed()).toEqual([]);
    expect(m.$('[role="status"]')!.textContent).toBe('');
    expect(m.prompts()).toBe('↑↓이동Enter선택Esc계속하기');
    expect(item('다시 시작').textContent).toContain('같은 조건으로 처음부터');
    await press('{ArrowUp}');
    await press('{Enter}');
    expect(m.calls.restart).toBe(0);
    expect(armed()).toEqual(['다시 시작']);
  });

  it('확인 상태에서도 Esc는 계속하기다', async () => {
    m.menu.show('pause');
    await press('{ArrowDown}');
    await press('{Enter}');
    await press('{Escape}');
    expect(m.calls.resume).toBe(1);
    expect(m.calls.restart).toBe(0);
  });

  it('꾹 누른 Enter·Space(반복 입력)로는 확인되지 않는다', async () => {
    m.menu.show('pause');
    await press('{ArrowDown}');
    await press('{Enter}');
    repeatKey('Enter');
    repeatKey('Space');
    expect(m.calls.restart).toBe(0);
    expect(armed()).toEqual(['다시 시작']);
  });

  it('마우스도 같다: 한 번 누르면 확인 상태, 한 번 더 누르면 실행, 다른 항목에 올리면 풀린다', async () => {
    m.menu.show('pause');
    await userEvent.click(item('메뉴로'));
    expect(m.calls.backToMenu).toBe(0);
    expect(armed()).toEqual(['메뉴로']);
    await userEvent.hover(item('계속하기'));
    expect(armed()).toEqual([]);
    await userEvent.click(item('메뉴로'));
    await userEvent.click(item('메뉴로'));
    expect(m.calls.backToMenu).toBe(1);
  });
});

describe('일시정지 — 조작 안내', () => {
  it('주행 키만 기본으로 보여 준다(키캡 + 설명)', () => {
    m.menu.show('pause');
    expect(m.texts('.mn-pause__what:not(.is-dev)')).toEqual(['가속·브레이크', '조향', '핸드브레이크', '니트로', '카메라', '복귀', '일시정지', '방향키로도 운전']);
    expect(m.$$('.mn-pause__caps:not(.is-dev)')[0]!.querySelectorAll('kbd')).toHaveLength(2);
  });

  it('개발 키는 개발 서버에서만 흐린 묶음으로 따로 나온다', () => {
    m.menu.show('pause');
    const dev = m.texts('.mn-pause__what.is-dev');
    if (import.meta.env.DEV) {
      expect(m.texts('.mn-pause__head')).toEqual(['주행 조작', '개발']);
      expect(dev).toEqual(['낮·노을·밤', '맑음·비·안개·눈', '차 바꾸기', '주행 보조', '주행 중 조작 안내']);
      expect(Number(getComputedStyle(m.$('.mn-pause__what.is-dev')!).opacity)).toBeLessThan(1);
    } else {
      expect(m.texts('.mn-pause__head')).toEqual(['주행 조작']);
      expect(dev).toEqual([]);
    }
  });

  it('조작 안내 키캡은 포커스 대상이 아니다(방향키는 목록 셋만 돈다)', async () => {
    m.menu.show('pause');
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) {
      await press('{ArrowDown}');
      seen.add(m.focused()?.firstChild?.textContent ?? '');
    }
    expect([...seen].sort()).toEqual(['계속하기', '다시 시작', '메뉴로'].sort());
  });
});

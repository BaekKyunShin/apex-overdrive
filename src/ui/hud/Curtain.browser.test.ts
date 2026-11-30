import { afterEach, describe, expect, it } from 'vitest';
import { Curtain } from './Curtain';

let host: HTMLDivElement;
afterEach(() => host.remove());

function make(): { curtain: Curtain; menu: HTMLElement } {
  host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0';
  document.body.append(host);
  const curtain = new Curtain(host);
  // 메뉴는 가림막 뒤에 붙는다(App이 Game 다음에 만든다): 글자는 가림막 위에 그대로.
  const menu = document.createElement('div');
  menu.style.cssText = 'position:absolute;inset:0';
  host.append(menu);
  return { curtain, menu };
}

describe('Curtain — 메뉴 배경 가림막(트랙 바꾸기)', () => {
  it('세기 0이면 숨고, 0보다 크면 그 세기로 화면 전체를 가장 짙은 가림막 색으로 덮는다', () => {
    const { curtain } = make();
    expect(curtain.el.hidden).toBe(true);
    curtain.set(0.5);
    expect(curtain.el.hidden).toBe(false);
    expect(getComputedStyle(curtain.el).opacity).toBe('0.5');
    const box = curtain.el.getBoundingClientRect();
    expect(box.width).toBe(window.innerWidth);
    expect(box.height).toBe(window.innerHeight);
    // 토큰 --ink(#0b0d11).
    expect(getComputedStyle(curtain.el).backgroundColor).toBe('rgb(11, 13, 17)');
    curtain.set(0);
    expect(curtain.el.hidden).toBe(true);
  });

  it('누르기를 가로채지 않고(포인터 통과), 뒤에 붙은 메뉴가 위에 보인다', () => {
    const { curtain, menu } = make();
    curtain.set(1);
    expect(getComputedStyle(curtain.el).pointerEvents).toBe('none');
    expect(document.elementFromPoint(10, 10)).toBe(menu);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import './styles/global.css';
import { SceneVeil } from './sceneVeil';

let app: HTMLDivElement;
let canvas: HTMLCanvasElement;
let ui: HTMLDivElement;

beforeEach(() => {
  app = document.createElement('div');
  app.id = 'app';
  canvas = document.createElement('canvas');
  canvas.id = 'game-canvas';
  ui = document.createElement('div');
  ui.id = 'ui-root';
  ui.append(document.createElement('div'));
  app.append(canvas, ui);
  document.body.append(app);
});

afterEach(() => app.remove());

describe('장면 가림막(첫 화면 열기)', () => {
  it('캔버스 바로 위·UI 아래에 서서 장면만 가린다: 페이지 배경색, 마우스는 통과', () => {
    const veil = new SceneVeil(canvas);
    const el = app.querySelector<HTMLElement>('.scene-veil')!;
    expect(el).not.toBeNull();
    expect(el.previousElementSibling).toBe(canvas);
    expect(el.nextElementSibling).toBe(ui);
    const box = el.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    expect([box.left, box.top, box.width, box.height]).toEqual([c.left, c.top, c.width, c.height]);
    const style = getComputedStyle(el);
    expect(style.backgroundColor).toBe(getComputedStyle(document.body).backgroundColor);
    expect(style.pointerEvents).toBe('none');
    expect(style.opacity).toBe('1');
    // UI(로고)는 가림막 위에 보인다.
    const mid = document.elementsFromPoint(c.left + c.width / 2, c.top + c.height / 2);
    expect(mid.indexOf(ui.firstElementChild!) === -1 || mid.indexOf(ui.firstElementChild!) < mid.indexOf(el)).toBe(true);
    veil.remove();
  });

  it('세기를 그대로 불투명도로 쓰고, 치우면 사라진다', () => {
    const veil = new SceneVeil(canvas);
    const el = app.querySelector<HTMLElement>('.scene-veil')!;
    veil.set(0.25);
    expect(getComputedStyle(el).opacity).toBe('0.25');
    veil.set(0);
    expect(getComputedStyle(el).opacity).toBe('0');
    veil.remove();
    expect(app.querySelector('.scene-veil')).toBeNull();
    // 두 번 치워도 문제없다.
    veil.remove();
  });
});

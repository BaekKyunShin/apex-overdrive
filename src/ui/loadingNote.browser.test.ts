import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import './styles/global.css';
import { LoadingNote } from './loadingNote';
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
  app.append(canvas, ui);
  document.body.append(app);
});

afterEach(() => app.remove());

describe('가림막 위 안내 한 줄(품질을 바꿔 다시 여는 동안)', () => {
  it('화면 가운데, 장면 가림막 위에 글자 한 줄로 선다: 키트 글꼴·보조 글자색, 기울임 없음, 읽어 주는 상태 문구', () => {
    const veil = new SceneVeil(canvas);
    veil.set(1);
    const note = new LoadingNote(ui, '그래픽 품질을 바꿔 다시 불러오는 중');
    const el = ui.querySelector<HTMLElement>('.loading-note')!;
    expect(el).not.toBeNull();
    expect(el.textContent).toBe('그래픽 품질을 바꿔 다시 불러오는 중');
    expect(el.getAttribute('role')).toBe('status');

    const box = el.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    expect(Math.abs(box.left + box.width / 2 - (c.left + c.width / 2))).toBeLessThan(1.5);
    expect(Math.abs(box.top + box.height / 2 - (c.top + c.height / 2))).toBeLessThan(1.5);
    // 한 줄(줄바꿈 없음).
    expect(box.height).toBeLessThan(parseFloat(getComputedStyle(el).fontSize) * 2);

    // 가림막보다 위에 보인다(가림막은 마우스를 통과시키므로 잠깐 잡히게 해서 쌓인 순서를 본다).
    const veilEl = app.querySelector<HTMLElement>('.scene-veil')!;
    veilEl.style.pointerEvents = 'auto';
    const stack = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    veilEl.style.pointerEvents = '';
    expect(stack.indexOf(el)).toBeGreaterThanOrEqual(0);
    expect(stack.indexOf(el)).toBeLessThan(stack.indexOf(veilEl));

    const style = getComputedStyle(el);
    expect(style.fontFamily).toContain('Wanted Sans');
    expect(style.fontStyle).toBe('normal');
    expect(style.color).toBe('rgba(244, 245, 241, 0.62)');
    // 기울임(skew) 없이 가운데 맞춤 이동만.
    const m = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
    expect([m.b, m.c]).toEqual([0, 0]);

    note.remove();
    expect(ui.querySelector('.loading-note')).toBeNull();
    note.remove();
    veil.remove();
  });
});

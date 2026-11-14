import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { CARS } from '../../../data/cars';
import { carThumbUrl } from '../../../data/carThumbs';
import { SaveStore } from '../../../save/store';
import '../../styles/fonts';
import { Menu, type MenuHandlers } from '../Menu';

const P911 = 'porsche-911-gt3-rs';
const GUARDS_RED = 0xb5121b;

let host: HTMLDivElement;
let menus: Menu[] = [];
/** 시험 창 크기를 바꿔 가며 재므로 끝나면 처음 크기로 돌려놓는다. */
const initialViewport = { width: window.innerWidth, height: window.innerHeight };

beforeEach(async () => {
  await page.viewport(1280, 720);
  host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;background:#20242b';
  document.body.append(host);
});

afterEach(() => {
  for (const m of menus) m.hide();
  menus = [];
  host.remove();
});

afterAll(() => page.viewport(initialViewport.width, initialViewport.height));

interface Made {
  menu: Menu;
  save: SaveStore;
  previews: [string, number | undefined][];
}

function make(): Made {
  const previews: [string, number | undefined][] = [];
  const noop = (): void => {};
  const handlers: MenuHandlers = {
    preview: (id, paint) => previews.push([id, paint]),
    start: noop,
    restart: noop,
    backToMenu: noop,
    resume: noop,
    canPause: () => false,
    pause: noop,
    stage: noop,
    previewConditions: noop,
  };
  const save = new SaveStore(null);
  const menu = new Menu(host, save, handlers);
  menus.push(menu);
  return { menu, save, previews };
}

function open(): Made {
  const made = make();
  made.menu.show('garage');
  return made;
}

const root = (): HTMLElement => host.querySelector<HTMLElement>('.mn')!;
const q = <T extends HTMLElement = HTMLElement>(sel: string): T => root().querySelector<T>(sel)!;
const all = <T extends HTMLElement = HTMLElement>(sel: string): T[] => [...root().querySelectorAll<T>(sel)];
const screen = (): string | undefined => root().dataset.screen;
const focused = (): HTMLElement | null => root().querySelector<HTMLElement>('.is-focus');
const press = (keys: string): Promise<void> => userEvent.keyboard(keys);
const carButtons = (): HTMLButtonElement[] => all<HTMLButtonElement>('.mn-strip__car');
const carButton = (id: string): HTMLButtonElement => q<HTMLButtonElement>(`.mn-strip__car[data-car="${id}"]`);
const modelName = (): string => q('.mn-garage__model').textContent ?? '';
const stateText = (): string => q('.mn-garage__state').textContent ?? '';
const barText = (): string => q('.mn-bar').textContent ?? '';
const deltas = (): string[] => all('.k-stat__d').map((d) => d.textContent ?? '');
const platesOn = (): HTMLElement[] => all('.k-plate.is-on');

describe('차고 — 썸네일 띠', () => {
  it('12종이 등급 B → A → S 순서로 한 줄에 서고, 등급마다 이름표가 있다', () => {
    open();
    expect(carButtons().map((b) => b.dataset.car)).toEqual(CARS.map((c) => c.id));
    expect(all('.mn-strip__group').map((g) => g.dataset.class)).toEqual(['B', 'A', 'S']);
    expect(all('.mn-strip__tag').map((t) => t.textContent)).toEqual(['B 클래스', 'A 클래스', 'S 클래스']);
    expect(all('.mn-strip__group').map((g) => g.querySelectorAll('.mn-strip__car').length)).toEqual([3, 4, 5]);
    const tops = carButtons().map((b) => Math.round(b.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
  });

  it('썸네일은 같은 크기·같은 접지선으로 놓여 차 크기 차이가 그대로 보인다', () => {
    open();
    const imgs = all<HTMLImageElement>('.mn-strip__img');
    expect(imgs).toHaveLength(CARS.length);
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(CARS.map((c) => carThumbUrl(c.id)));
    const boxes = imgs.map((i) => i.getBoundingClientRect());
    expect(new Set(boxes.map((b) => Math.round(b.width))).size).toBe(1);
    expect(new Set(boxes.map((b) => Math.round(b.height))).size).toBe(1);
    expect(new Set(boxes.map((b) => Math.round(b.bottom))).size).toBe(1);
    // 장식 그림이다: 이름은 버튼이 읽어 준다.
    expect(imgs.every((i) => i.alt === '')).toBe(true);
    expect(carButton(P911).getAttribute('aria-label')).toContain('Porsche 911 GT3 RS');
  });

  it('첫 포커스는 지금 타는 차이고, 흰 판은 그 차 이름 밑에 하나뿐이다', () => {
    open();
    expect(focused()).toBe(carButton(P911));
    expect(document.activeElement).toBe(carButton(P911));
    expect(platesOn()).toHaveLength(1);
    expect(platesOn()[0]!.parentElement).toBe(q('.mn-strip__track'));
    expect(carButton(P911).classList.contains('is-owned')).toBe(true);
    expect(all('.mn-strip__car.is-owned')).toHaveLength(1);
    expect(all('.mn-strip__car.is-selected')).toEqual([carButton(P911)]);
  });

  it('←→로 옮기면 배경 차와 정보가 바로 바뀌지만, 타는 차는 그대로다(둘러보기)', async () => {
    const { menu, save, previews } = open();
    await press('{ArrowRight}');
    expect(focused()).toBe(carButton('mercedes-amg-gt-black-series'));
    expect(previews.at(-1)).toEqual(['mercedes-amg-gt-black-series', undefined]);
    expect(q('.mn-garage__brand').textContent).toBe('Mercedes-AMG');
    expect(modelName()).toBe('GT Black Series');
    expect(q('.mn-garage__class').textContent).toBe('S 클래스');
    expect(stateText()).toBe('둘러보는 중');
    expect(save.data.last.carId).toBe(P911);
    expect(menu.car.id).toBe(P911);
    expect(carButton(P911).classList.contains('is-owned')).toBe(true);
    await press('{ArrowLeft}');
    expect(focused()).toBe(carButton(P911));
    expect(stateText()).toBe('지금 타는 차');
    await expect.poll(() => previews.at(-1)).toEqual([P911, undefined]);
  });

  it('A·D로도 옮기고, 양끝에서는 머문다', async () => {
    const { previews } = open();
    await press('a');
    expect(focused()).toBe(carButton('audi-r8-v10'));
    for (let i = 0; i < 12; i++) await press('d');
    expect(focused()).toBe(carButton('bugatti-chiron-super-sport'));
    await expect.poll(() => previews.at(-1)![0]).toBe('bugatti-chiron-super-sport');
    for (let i = 0; i < 13; i++) await press('{ArrowLeft}');
    expect(focused()).toBe(carButton('mazda-rx7'));
  });

  it('잇달아 옮기면(키를 누르고 있으면) 화면은 바로 따라가고 배경 차는 멈춘 뒤에 한 번만 바꾼다', async () => {
    const { previews } = open();
    const right = (): boolean => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', repeat: true, bubbles: true, cancelable: true }));
    for (let i = 0; i < 4; i++) right();
    expect(focused()).toBe(carButton('lamborghini-aventador-svj'));
    expect(modelName()).toBe('Aventador SVJ');
    // 첫 걸음은 바로, 나머지는 건너뛴다.
    expect(previews.map((p) => p[0])).toEqual(['mercedes-amg-gt-black-series']);
    await expect.poll(() => previews.map((p) => p[0])).toEqual(['mercedes-amg-gt-black-series', 'lamborghini-aventador-svj']);
  });

  it('배경 차를 바꾸기 전에 나가면 늦게 바꾸지 않고 타는 차로 되돌린다', async () => {
    const { previews } = open();
    const right = (): boolean => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, cancelable: true }));
    right();
    right();
    await press('{Escape}');
    expect(screen()).toBe('main');
    expect(previews.map((p) => p[0])).toEqual(['mercedes-amg-gt-black-series', P911]);
    await new Promise((r) => setTimeout(r, 250));
    expect(previews).toHaveLength(2);
  });

  it('배경 차를 바꾸기 전에 결정해도 그 차가 한 번만 뜬다', async () => {
    const { save, previews } = open();
    const right = (): boolean => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, cancelable: true }));
    right();
    right();
    await press('{Enter}');
    expect(save.data.last.carId).toBe('ferrari-812-competizione');
    expect(previews.map((p) => p[0])).toEqual(['mercedes-amg-gt-black-series', 'ferrari-812-competizione']);
    await new Promise((r) => setTimeout(r, 250));
    expect(previews).toHaveLength(2);
    // 나갈 때 되돌릴 것이 없다.
    await press('{Escape}');
    expect(previews).toHaveLength(2);
  });

  it('Q/E로 등급을 건너뛴다: 그 등급의 첫 차로(끝에서는 돈다)', async () => {
    const { previews } = open();
    await press('e');
    expect(focused()).toBe(carButton('mercedes-amg-gt-black-series'));
    expect(previews.at(-1)![0]).toBe('mercedes-amg-gt-black-series');
    expect(all('.mn-strip__group.is-current').map((g) => g.dataset.class)).toEqual(['S']);
    await press('e');
    expect(focused()).toBe(carButton('mazda-rx7'));
    await press('q');
    expect(focused()).toBe(carButton('mercedes-amg-gt-black-series'));
    await press('q');
    expect(focused()).toBe(carButton('porsche-taycan-turbo-gt'));
    expect(all('.mn-strip__group.is-current').map((g) => g.dataset.class)).toEqual(['A']);
  });

  it('색상 줄에 있을 때 Q/E를 눌러도 띠로 돌아와 그 등급의 첫 차를 본다', async () => {
    open();
    await press('{ArrowUp}');
    expect(focused()!.classList.contains('k-swatch')).toBe(true);
    await press('e');
    expect(focused()).toBe(carButton('mercedes-amg-gt-black-series'));
  });

  it('띠가 화면보다 길면 포커스한 차가 보이게 민다', async () => {
    await page.viewport(900, 720);
    open();
    const strip = q('.mn-strip').getBoundingClientRect();
    const inView = (id: string): boolean => {
      const r = carButton(id).getBoundingClientRect();
      return r.left >= strip.left - 1 && r.right <= strip.right + 1;
    };
    expect(q('.mn-strip__track').scrollWidth).toBeGreaterThan(strip.width);
    await expect.poll(() => inView(P911)).toBe(true);
    for (let i = 0; i < 5; i++) await press('{ArrowRight}');
    await expect.poll(() => inView('bugatti-chiron-super-sport')).toBe(true);
    expect(q('.mn-strip').dataset.more).toBe('left');
    for (let i = 0; i < 11; i++) await press('{ArrowLeft}');
    await expect.poll(() => inView('mazda-rx7')).toBe(true);
    expect(q('.mn-strip').dataset.more).toBe('right');
  });
});

describe('차고 — 둘러보기와 결정', () => {
  it('둘러보는 차에서 Enter를 누르면 그 차로 바뀌어 저장되고 화면에 남는다', async () => {
    const { menu, save } = open();
    await press('{ArrowRight}');
    expect(barText()).toContain('이 차로 바꾸기');
    // Enter가 하는 일은 조작 안내 줄에만 쓴다(이름 아래에는 상태만 — 같은 키캡이 두 번 보이지 않게).
    expect(all('.mn-garage__status .k-key')).toHaveLength(0);
    expect(stateText()).toBe('둘러보는 중');
    await press('{Enter}');
    expect(screen()).toBe('garage');
    expect(save.data.last.carId).toBe('mercedes-amg-gt-black-series');
    expect(menu.car.id).toBe('mercedes-amg-gt-black-series');
    expect(all('.mn-strip__car.is-owned')).toEqual([carButton('mercedes-amg-gt-black-series')]);
    expect(stateText()).toBe('지금 타는 차');
    expect(barText()).toContain('레이스 설정');
    expect(barText()).not.toContain('이 차로 바꾸기');
    expect(focused()).toBe(carButton('mercedes-amg-gt-black-series'));
  });

  it('지금 타는 차에서 Enter는 레이스 설정으로 간다(안내에 그렇게 쓰여 있다)', async () => {
    open();
    expect(barText()).toContain('레이스 설정');
    await press('{Enter}');
    expect(screen()).toBe('setup');
  });

  it('바꾼 뒤 한 번 더 Enter를 누르면 그 차로 레이스 설정에 간다', async () => {
    const { save } = open();
    await press('{ArrowLeft}');
    await press('{Enter}');
    await press('{Enter}');
    expect(screen()).toBe('setup');
    expect(save.data.last.carId).toBe('audi-r8-v10');
  });

  it('꾹 누른 Enter(반복 입력)로는 바꾸지도 넘어가지도 않는다', async () => {
    const { save } = open();
    await press('{ArrowLeft}');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', repeat: true, bubbles: true, cancelable: true }));
    expect(save.data.last.carId).toBe(P911);
    expect(screen()).toBe('garage');
  });

  it('결정하지 않고 Esc로 나가면 타는 차는 그대로고 배경도 그 차로 돌아간다', async () => {
    const { menu, save, previews } = open();
    await press('{ArrowRight}');
    await press('{ArrowRight}');
    await expect.poll(() => previews.at(-1)![0]).toBe('ferrari-812-competizione');
    await press('{Escape}');
    expect(screen()).toBe('main');
    expect(save.data.last.carId).toBe(P911);
    expect(menu.car.id).toBe(P911);
    expect(previews.at(-1)).toEqual([P911, undefined]);
  });

  it('둘러보는 동안에만 지금 타는 차와의 차이(부호 숫자 + 단위, 화살표 없음)와 비교 기준이 보인다', async () => {
    open();
    expect(deltas().every((d) => d === '')).toBe(true);
    expect(q('.mn-garage__compare').textContent).toBe('');
    await press('{ArrowRight}');
    // GT Black Series(330 km/h · 3.2초 · 1.32 g · 31 m) 대 911 GT3 RS(300 · 3.6 · 1.42 · 29).
    expect(deltas()).toEqual(['+30 km/h', '−0.4 초', '−0.10 g', '+2 m']);
    // 좋음·나쁨은 색과 굵기로: 빨라진 가속(−0.4 초)은 좋음, 길어진 제동(+2 m)은 나쁨.
    const marks = all('.k-stat__d').map((d) => (d.classList.contains('is-better') ? 'better' : d.classList.contains('is-worse') ? 'worse' : ''));
    expect(marks).toEqual(['better', 'better', 'worse', 'worse']);
    const weight = (i: number): number => Number(getComputedStyle(all('.k-stat__d')[i]!).fontWeight);
    expect(weight(1)).toBeGreaterThan(weight(3));
    expect(q('.mn-garage__compare').textContent).toBe('지금 타는 911 GT3 RS 대비');
    await press('{Enter}');
    expect(deltas().every((d) => d === '')).toBe(true);
    expect(q('.mn-garage__compare').textContent).toBe('');
    // 이제 기준은 새로 고른 차다.
    await press('{ArrowLeft}');
    expect(q('.mn-garage__compare').textContent).toBe('지금 타는 GT Black Series 대비');
  });

  it('차를 바꿔도 화면을 다시 그리지 않는다', async () => {
    open();
    const view = q('.mn-screen');
    const name = q('.mn-garage__model');
    await press('{ArrowRight}');
    await press('{Enter}');
    await press('e');
    expect(q('.mn-screen')).toBe(view);
    expect(q('.mn-garage__model')).toBe(name);
  });

  it('조작 안내 줄의 Enter 칸을 눌러도 같은 일을 한다', async () => {
    const { save } = open();
    await press('{ArrowRight}');
    await userEvent.click(all<HTMLButtonElement>('.mn-bar button').find((b) => b.textContent?.includes('이 차로 바꾸기'))!);
    expect(save.data.last.carId).toBe('mercedes-amg-gt-black-series');
    expect(screen()).toBe('garage');
    const enter = all<HTMLButtonElement>('.mn-bar button').find((b) => b.textContent?.includes('레이스 설정'))!;
    await userEvent.click(enter);
    expect(screen()).toBe('setup');
  });
});

describe('차고 — 마우스', () => {
  it('올리면 포커스만 옮겨 가고, 누르면 그 차를 보고, 한 번 더 누르면 그 차로 바꾼다', async () => {
    const { save, previews } = open();
    const r8 = carButton('audi-r8-v10');
    await userEvent.hover(r8);
    expect(focused()).toBe(r8);
    expect(previews).toHaveLength(0);
    expect(modelName()).toBe('911 GT3 RS');
    await userEvent.click(r8);
    expect(previews.at(-1)).toEqual(['audi-r8-v10', undefined]);
    expect(modelName()).toBe('R8 V10 performance');
    expect(save.data.last.carId).toBe(P911);
    await userEvent.click(r8);
    expect(save.data.last.carId).toBe('audi-r8-v10');
    expect(screen()).toBe('garage');
  });

  it('올려 둔(아직 보지 않은) 차에서 Enter는 바꾸지 않고 먼저 그 차를 본다', async () => {
    const { save } = open();
    await userEvent.hover(carButton('nissan-gtr-nismo'));
    await press('{Enter}');
    expect(modelName()).toBe('GT-R NISMO');
    expect(save.data.last.carId).toBe(P911);
    expect(screen()).toBe('garage');
  });

  it('등급 이름표를 누르면 그 등급의 첫 차로 간다', async () => {
    open();
    // 911(A 등급)을 보고 있을 때 화면 안에 있는 이름표(S)를 누른다 — 띠가 화면보다 길어 B는 밀려나 있다.
    await userEvent.click(all('.mn-strip__tag')[2]!);
    expect(focused()).toBe(carButton('mercedes-amg-gt-black-series'));
    expect(modelName()).toBe('GT Black Series');
  });
});

describe('차고 — 색상', () => {
  it('원형 견본 9개. 위로 올라가면 지금 색에 포커스가 가고, 그 색 이름이 옆에 보인다', async () => {
    open();
    expect(all('.k-swatch')).toHaveLength(9);
    expect(q('.mn-garage__paint').textContent).toBe('기본 색');
    await press('{ArrowUp}');
    expect(focused()!.getAttribute('aria-label')).toBe('기본 색');
    expect(platesOn()).toHaveLength(1);
    expect(platesOn()[0]!.dataset.shape).toBe('ring');
  });

  it('좌우로 옮기면 지금 타는 차에 바로 칠해 저장한다(끝에서는 반대쪽 끝으로 돈다)', async () => {
    const { menu, save, previews } = open();
    await press('{ArrowUp}');
    await press('{ArrowRight}');
    expect(focused()!.getAttribute('aria-label')).toBe('레드');
    expect(q('.mn-garage__paint').textContent).toBe('레드');
    expect(save.data.last.paint).toBe(GUARDS_RED);
    expect(menu.paint).toBe(GUARDS_RED);
    // 배경 차는 한 번만 다시 띄운다.
    expect(previews).toEqual([[P911, GUARDS_RED]]);
    await press('{ArrowLeft}');
    await press('{ArrowLeft}');
    expect(focused()!.getAttribute('aria-label')).toBe('블랙');
  });

  it('둘러보는 동안에는 색을 고를 수 없다: 견본이 꺼지고 ↑로 올라가지 않으며, 그 차로 바꾸면 다시 켜진다', async () => {
    const { save, previews } = open();
    const swatches = (): HTMLButtonElement[] => all<HTMLButtonElement>('.k-swatch');
    await press('{ArrowRight}');
    expect(swatches().every((b) => b.disabled)).toBe(true);
    expect(q('.mn-garage__paints').classList.contains('is-locked')).toBe(true);
    expect(q('.mn-garage__paint').textContent).toBe('이 차로 바꾼 뒤 선택');
    expect(barText()).not.toContain('색상');
    await press('{ArrowUp}');
    expect(focused()).toBe(carButton('mercedes-amg-gt-black-series'));
    await press('{Enter}');
    expect(swatches().some((b) => b.disabled)).toBe(false);
    expect(q('.mn-garage__paints').classList.contains('is-locked')).toBe(false);
    expect(q('.mn-garage__paint').textContent).toBe('기본 색');
    expect(barText()).toContain('색상');
    await press('{ArrowUp}');
    await press('{ArrowRight}');
    expect(save.data.last.paint).toBe(GUARDS_RED);
    expect(previews.at(-1)).toEqual(['mercedes-amg-gt-black-series', GUARDS_RED]);
  });

  it('둘러보는 차는 지금 고른 색으로 보여 준다(바꾸면 그 색 그대로다)', async () => {
    const { previews } = open();
    await press('{ArrowUp}');
    await press('{ArrowRight}');
    await press('{ArrowDown}');
    await press('{ArrowRight}');
    await expect.poll(() => previews.at(-1)).toEqual(['mercedes-amg-gt-black-series', GUARDS_RED]);
  });

  it('색상 줄에서 아래로 내려오면 보고 있던 차로 돌아온다', async () => {
    open();
    await press('{ArrowLeft}');
    await press('{Enter}');
    await press('{ArrowUp}');
    await press('{ArrowRight}');
    await press('{ArrowDown}');
    expect(focused()).toBe(carButton('audi-r8-v10'));
  });

  it('색상 줄에서도 Enter는 같은 일을 한다(지금 타는 차 → 레이스 설정)', async () => {
    open();
    await press('{ArrowUp}');
    await press('{Enter}');
    expect(screen()).toBe('setup');
  });

  it('색상 줄에 포커스를 둔 채 다른 차를 고르면(마우스) 포커스가 띠로 옮겨 간다', async () => {
    open();
    await press('{ArrowUp}');
    carButton('audi-r8-v10').click();
    expect(modelName()).toBe('R8 V10 performance');
    expect(focused()).toBe(carButton('audi-r8-v10'));
    expect(document.activeElement).toBe(carButton('audi-r8-v10'));
  });

  it('마우스를 올린 색은 이름만 미리 보이고, 떠나면 고른 색 이름으로 돌아온다', async () => {
    const { save } = open();
    const swatches = all('.k-swatch');
    await userEvent.hover(swatches[3]!);
    expect(q('.mn-garage__paint').textContent).toBe('옐로');
    expect(save.data.last.paint).toBeUndefined();
    await userEvent.hover(carButton(P911));
    expect(q('.mn-garage__paint').textContent).toBe('기본 색');
  });

  it('조작 안내 줄: 띠에서는 ↑↓가 색상, 색상 줄에서는 ↑↓가 차', async () => {
    open();
    const moveLabels = (): string[] => all('.mn-bar .k-prompt').map((p) => p.textContent ?? '');
    expect(moveLabels()).toContain('↑↓색상');
    await press('{ArrowUp}');
    expect(moveLabels()).toContain('↑↓차');
    expect(moveLabels()).toContain('←→색상');
  });
});

describe('차고 — 배치', () => {
  const overflowX = (el: HTMLElement): number => el.scrollWidth - el.clientWidth;

  it.each([
    [1280, 720],
    [1600, 900],
    [2560, 1440],
  ])('%i×%i: 긴 모델명도 두 줄 안에서 왼쪽 단을 넘지 않고, 정보가 띠와 겹치지 않는다', async (w, h) => {
    await page.viewport(w, h);
    open();
    await document.fonts.ready;
    const info = q('.mn-garage');
    const name = q('.mn-garage__model');
    // 맨 앞 차(B 클래스 첫 차)부터 →로 하나씩 본다.
    await press('q');
    for (const car of CARS) {
      if (car !== CARS[0]) await press('{ArrowRight}');
      expect(name.textContent, car.id).toBe(car.model);
      await expect.poll(() => overflowX(name), { message: `${car.id} 폭` }).toBeLessThanOrEqual(0);
      const lines = [...name.querySelectorAll<HTMLElement>('.mn-garage__line')];
      expect(lines.length, car.id).toBeLessThanOrEqual(2);
      for (const line of lines) expect(line.getBoundingClientRect().right, car.id).toBeLessThanOrEqual(info.getBoundingClientRect().right + 0.5);
      // 왼쪽 단은 화면 왼쪽 38% 안(차 자리 밖)에 머문다.
      expect(info.getBoundingClientRect().right, car.id).toBeLessThanOrEqual(w * 0.38 + 0.5);
      // 위 묶음(이름)과 아래 묶음(제원·스탯·색상)이 겹치지 않는다.
      expect(q('.mn-garage__hero').getBoundingClientRect().bottom, car.id).toBeLessThanOrEqual(q('.mn-garage__data').getBoundingClientRect().top + 0.5);
    }
    // 띠는 화면 아래 22% 안, 조작 안내 줄 위.
    const strip = q('.mn-strip').getBoundingClientRect();
    expect(strip.top).toBeGreaterThanOrEqual(h * 0.78 - 0.5);
    expect(strip.bottom).toBeLessThanOrEqual(q('.mn-bar').getBoundingClientRect().top);
    expect(info.getBoundingClientRect().bottom).toBeLessThanOrEqual(strip.top + 0.5);
  });

  it('글자는 12px보다 작지 않다', async () => {
    open();
    const texts = all('.mn-screen *').filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== ''));
    expect(texts.length).toBeGreaterThan(20);
    for (const el of texts) expect(parseFloat(getComputedStyle(el).fontSize), el.className).toBeGreaterThanOrEqual(12);
  });

  it('진입 연출: 제목 → 이름 → 정보 → 띠 순서로 차례가 매겨진다', () => {
    open();
    const order = all('.mn-screen .k-enter:not(.k-plate)');
    expect(order.map((el) => el.style.getPropertyValue('--i'))).toEqual(order.map((_, i) => String(i)));
    expect(order[0]!.classList.contains('mn-head')).toBe(true);
    expect(order.at(-1)!.classList.contains('mn-strip')).toBe(true);
    expect(order.length).toBeGreaterThanOrEqual(6);
  });
});

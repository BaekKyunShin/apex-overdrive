import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { CARS } from '../../../data/cars';
import type { TimeOfDay, Weather } from '../../../data/conditions';
import { CITY_CIRCUIT } from '../../../data/tracks/city';
import { PROVING_GROUND } from '../../../data/tracks/proving';
import type { TrackDef } from '../../../data/tracks/types';
import { SaveStore, type SaveData } from '../../../save/store';
import '../../styles/global.css';
import { FocusScope } from '../../kit/focus';
import { stagger } from '../../kit/parts';
import { Menu, PAINTS, type MenuContext, type MenuHandlers, type MenuScreen, type ScreenHandle } from '../Menu';
import { createSetup } from './setup';
import { icon, type IconName } from './setupIcons';

let host: HTMLDivElement;
let menus: Menu[] = [];

beforeEach(async () => {
  await page.viewport(1280, 720);
  host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0';
  document.body.append(host);
});

afterEach(() => {
  for (const m of menus) m.hide();
  menus = [];
  host.remove();
});

interface Calls {
  conditions: [TimeOfDay, Weather][];
  tracks: string[];
  start: number;
  went: MenuScreen[];
}

function handlers(calls: Calls): MenuHandlers {
  return {
    preview: () => {},
    start: () => calls.start++,
    restart: () => {},
    backToMenu: () => {},
    resume: () => {},
    canPause: () => false,
    pause: () => {},
    stage: () => {},
    previewConditions: (t, w) => calls.conditions.push([t, w]),
    previewTrack: (id) => calls.tracks.push(id),
  };
}

/** 실제 메뉴로 띄운 설정 화면(트랙 하나 — 지금 게임 그대로). */
function open(prepare?: (d: SaveData) => void): { menu: Menu; save: SaveStore; calls: Calls } {
  const calls: Calls = { conditions: [], tracks: [], start: 0, went: [] };
  const save = new SaveStore(null);
  prepare?.(save.data);
  const menu = new Menu(host, save, handlers(calls));
  menus.push(menu);
  menu.show('setup');
  return { menu, save, calls };
}

/** 트랙 목록을 넣어 화면 모듈만 띄운다(트랙이 여럿일 때의 모습). 메뉴가 하는 일(틀·진입 차례·포커스)을 그대로 따라 한다. */
function mount(tracks: readonly TrackDef[], prepare?: (d: SaveData) => void): { view: HTMLElement; save: SaveStore; focus: FocusScope; calls: Calls; handle: ScreenHandle } {
  const calls: Calls = { conditions: [], tracks: [], start: 0, went: [] };
  const save = new SaveStore(null);
  prepare?.(save.data);
  const root = document.createElement('div');
  root.className = 'mn k-root';
  root.dataset.screen = 'setup';
  host.append(root);
  const view = document.createElement('section');
  view.className = 'mn-screen mn-screen--setup';
  root.append(view);
  const focus = new FocusScope(root);
  const ctx: MenuContext = {
    save,
    on: handlers(calls),
    focus,
    car: CARS.find((c) => c.id === save.data.last.carId) ?? CARS[0]!,
    carIndex: 0,
    paintIndex: 0,
    go: (s) => calls.went.push(s),
    back: () => {},
    selectCar: () => {},
    selectPaint: () => {},
    startRace: () => calls.start++,
    restart: () => {},
    toMenu: () => {},
    resume: () => {},
    setPrompts: () => {},
  };
  const handle = createSetup(tracks)(ctx, view);
  stagger(view);
  focus.reset(view, handle.focus);
  return { view, save, focus, calls, handle };
}

const COAST: TrackDef = { ...PROVING_GROUND, id: 'coast', name: { ko: '해안 순환로', en: 'Coast Loop' }, theme: 'coastal' };

const root = (): HTMLElement => host.querySelector<HTMLElement>('.mn')!;
const q = (sel: string): HTMLElement => root().querySelector<HTMLElement>(sel)!;
const all = (sel: string): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(sel)];
const text = (sel: string): string => q(sel).textContent ?? '';
const focused = (): HTMLElement | null => root().querySelector<HTMLElement>('.is-focus');
const group = (label: string): HTMLElement => q(`[role="radiogroup"][aria-label="${label}"]`);
const option = (label: string, name: string): HTMLElement => [...group(label).querySelectorAll<HTMLElement>('[role="radio"]')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
const checked = (label: string): string => group(label).querySelector('[aria-checked="true"]')?.textContent ?? '';
const press = (keys: string): Promise<void> => userEvent.keyboard(keys);

describe('레이스 설정 — E2E가 기대는 것', () => {
  it('제목은 "레이스 설정", 출발 버튼의 이름은 정확히 "출발"이고 누르면 출발한다', async () => {
    const { calls, menu } = open();
    expect(text('.mn-head')).toBe('레이스 설정');
    const go = all('button').filter((b) => b.textContent === '출발');
    expect(go).toHaveLength(1);
    expect(go[0]!.hasAttribute('aria-label')).toBe(false);
    await userEvent.click(go[0]!);
    expect(calls.start).toBe(1);
    expect(menu.visible).toBe(false);
  });
});

describe('레이스 설정 — 트랙 카드', () => {
  it('지도 + 한/영 이름 + 길이·코너·고저차', () => {
    // 도심 서킷 카드(기본은 해안 코스라 도심을 고른 저장으로 연다).
    open((d) => (d.last.trackId = 'city'));
    // 트랙 머리는 킷 부품(메인·기록과 같은 모양)이다.
    expect(text('.mn-setup__track .k-track__name')).toBe('네오 시티 서킷');
    expect(text('.mn-setup__track .k-track__sub')).toBe('Neo City Circuit');
    expect(q('.mn-setup__track .k-track__map').getAttribute('aria-label')).toBe('네오 시티 서킷 지도');
    expect(q('.mn-setup__track .k-track__road').getAttribute('d')).toMatch(/^M[\d. ]+L.+Z$/);
    expect(all('.mn-setup__facts .k-cell__k').map((e) => e.textContent)).toEqual(['길이', '코너', '고저차']);
    expect(all('.mn-setup__facts .k-cell__v').map((e) => e.textContent)).toEqual(['3.3 km', '10', '6 m']);
    // 코너 정점은 코너 수만큼.
    expect(all('.mn-setup__track .k-track__apex')).toHaveLength(10);
  });

  it('트랙이 하나면 고르는 줄이 없다(카드만)', () => {
    mount([CITY_CIRCUIT]);
    expect(root().querySelector('[role="radiogroup"][aria-label="트랙"]')).toBeNull();
    expect(all('.mn-setup__row').map((r) => r.querySelector('.mn-setup__k')?.textContent)).toEqual(['시간대', '날씨', '랩 수', '상대 차']);
  });

  it('트랙이 여럿이면 작은 지도 칸으로 고른다: 카드·총 거리·최고 랩이 바뀌고 저장된다(화면은 그대로)', () => {
    const { view, save, focus } = mount([CITY_CIRCUIT, COAST], (d) => {
      d.last.trackId = 'city';
      d.records.coast = { bestLapMs: 71234, carId: 'mazda-rx7', timeOfDay: 'day', weather: 'clear', date: '2026-11-12T03:00:00.000Z' };
    });
    const tiles = [...group('트랙').querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(tiles.map((t) => t.getAttribute('aria-label'))).toEqual(['네오 시티 서킷', '해안 순환로']);
    for (const t of tiles) expect(t.querySelector('svg path')?.getAttribute('d')).toMatch(/Z$/);
    expect(tiles[0]!.getAttribute('aria-checked')).toBe('true');
    expect(text('.mn-setup__best-v')).toBe('아직 없음');
    const head = q('.mn-head');
    const road = q('.k-track__road');

    // 출발에서 아래로 돌면 맨 위 줄(트랙)의 지금 값, 오른쪽으로 옮기면 바로 바뀐다.
    focus.move('down');
    expect(focus.current).toBe(tiles[0]);
    focus.move('right');
    expect(focus.current).toBe(tiles[1]);
    expect(save.data.last.trackId).toBe('coast');
    expect(text('.k-track__name')).toBe('해안 순환로');
    expect(text('.k-track__sub')).toBe('Coast Loop');
    expect(all('.mn-setup__facts .k-cell__v')[0]!.textContent).toMatch(/^2\.\d km$/);
    expect(text('.mn-setup__best-v')).toBe('1:11.234');
    expect(text('.mn-setup__best-k')).toBe('최고 랩 · 낮 · 맑음');
    expect(text('.mn-setup__best-m')).toBe('RX-7 Spirit R');
    expect(q('.mn-setup__aside-v').textContent).toMatch(/^8\.\d km$/);
    // 지도는 새로 그리고(그려지는 연출이 다시 돈다) 나머지 화면은 그대로다.
    expect(q('.k-track__road')).not.toBe(road);
    expect(q('.mn-head')).toBe(head);
    expect(view.querySelectorAll('.k-plate.is-on')).toHaveLength(1);
  });

  it('트랙 칸을 옮기면 previewTrack으로 배경에 알린다(고른 차례대로, 마지막이 지금 값)', () => {
    const { focus, calls } = mount([CITY_CIRCUIT, COAST], (d) => (d.last.trackId = 'city'));
    // 화면을 열면 배경을 보여 주는 트랙에 맞춘다(기록 화면에서 다른 트랙을 골라 들어온 경우).
    expect(calls.tracks).toEqual(['city']);
    focus.move('down');
    focus.move('right');
    focus.move('left');
    focus.move('right');
    expect(calls.tracks).toEqual(['city', 'coast', 'city', 'coast']);
  });

  it('저장된 트랙으로 열면 배경도 그 트랙으로 맞춘다', () => {
    const { calls } = mount([CITY_CIRCUIT, COAST], (d) => (d.last.trackId = 'coast'));
    expect(calls.tracks).toEqual(['coast']);
  });

  it('저장된 트랙이 고를 수 없는 것이면 첫 트랙을 보여 준다', () => {
    mount([CITY_CIRCUIT, COAST], (d) => (d.last.trackId = 'proving'));
    expect(text('.k-track__name')).toBe('네오 시티 서킷');
  });

  it('트랙이 여섯이어도 고르는 줄이 단 밖으로 나가지 않는다', () => {
    const six = [CITY_CIRCUIT, ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ ...COAST, id }))];
    mount(six);
    const body = q('.mn-setup').getBoundingClientRect();
    const tiles = [...group('트랙').querySelectorAll<HTMLElement>('[role="radio"]')].map((t) => t.getBoundingClientRect());
    expect(tiles).toHaveLength(6);
    expect(tiles.at(-1)!.right).toBeLessThanOrEqual(body.right + 0.5);
    for (const t of tiles) expect(t.width).toBeGreaterThan(40);
  });
});

describe('레이스 설정 — 시간대·날씨', () => {
  it('칸마다 아이콘이 있고 이름은 글자 그대로다', () => {
    open();
    const names = (label: string): (string | null)[] => [...group(label).querySelectorAll('[role="radio"]')].map((b) => b.textContent);
    expect(names('시간대')).toEqual(['낮', '노을', '밤']);
    expect(names('날씨')).toEqual(['맑음', '비', '안개', '눈']);
    const icons = [...group('시간대').querySelectorAll('svg'), ...group('날씨').querySelectorAll('svg')];
    expect(icons.map((i) => (i as SVGElement).dataset.icon)).toEqual(['day', 'sunset', 'night', 'clear', 'rain', 'fog', 'snow']);
    for (const i of icons) expect(i.getAttribute('aria-hidden')).toBe('true');
  });

  it('날씨를 옮기면 주행에 주는 영향이 한 줄로 바뀐다(접지력이 줄면 그 숫자만 주의색)', async () => {
    const { save, calls } = open((d) => {
      d.last.timeOfDay = 'day';
      d.last.weather = 'clear';
    });
    expect(text('.mn-setup__effect')).toBe('마른 노면 · 접지력 최대');
    expect(q('.mn-setup__effect-v').classList.contains('is-reduced')).toBe(false);
    await userEvent.click(option('날씨', '맑음'));
    await press('{ArrowRight}');
    expect(save.data.last.weather).toBe('rain');
    expect(calls.conditions).toEqual([['day', 'rain']]);
    expect(text('.mn-setup__effect')).toBe('젖은 노면 · 접지력 −18%');
    expect(text('.mn-setup__effect-v')).toBe('−18%');
    expect(q('.mn-setup__effect-v').classList.contains('is-reduced')).toBe(true);
    expect(q('.mn-setup__gripfill').style.getPropertyValue('--v')).toBe('0.82');
    await press('{ArrowRight}');
    expect(text('.mn-setup__effect')).toBe('시야 짧음 · 접지력 그대로');
    await press('{ArrowRight}');
    expect(text('.mn-setup__effect')).toBe('눈 덮인 노면 · 접지력 −32%');
  });

  it('시간대를 옮기면 바로 배경에 알린다', async () => {
    const { save, calls } = open();
    await userEvent.click(option('시간대', '노을'));
    expect(calls.conditions).toEqual([]);
    await press('{ArrowRight}');
    expect(save.data.last.timeOfDay).toBe('night');
    expect(calls.conditions).toEqual([['night', 'clear']]);
  });
});

describe('레이스 설정 — 랩·상대', () => {
  it('숫자만 보이고(단위는 이름에만) 고른 값에서 총 거리·그리드가 나온다', async () => {
    const { save } = open((d) => (d.last.trackId = 'city'));
    expect(checked('랩 수')).toBe('3랩');
    expect(option('랩 수', '3랩').querySelector('.mn-setup__n')?.textContent).toBe('3');
    const asides = (): string[] => all('.mn-setup__aside').map((a) => a.textContent ?? '');
    expect(asides()).toEqual(['총9.9 km', '그리드8대']);

    await userEvent.click(option('랩 수', '5랩'));
    expect(save.data.last.laps).toBe(5);
    expect(asides()[0]).toBe('총16.5 km');

    await userEvent.click(option('상대 차', '0대'));
    expect(save.data.last.opponents).toBe(0);
    expect(asides()[1]).toBe('연습 주행');
    await userEvent.click(option('상대 차', '3대'));
    expect(asides()[1]).toBe('그리드4대');
  });
});

describe('레이스 설정 — 차 · 최고 랩', () => {
  it('고른 차의 옆모습 썸네일과 이름', () => {
    open((d) => (d.last.carId = 'mazda-rx7'));
    expect(q('.mn-setup__thumb').getAttribute('src')).toMatch(/assets\/cars\/thumbs\/mazda-rx7\.webp$/);
    expect(q('.mn-setup__thumb').getAttribute('alt')).toBe('');
    expect(text('.mn-setup__brand')).toBe('Mazda');
    expect(text('.mn-setup__model')).toBe('RX-7 Spirit R');
    expect(root().querySelector('.mn-setup__paint')).toBeNull();
  });

  it('색을 골랐으면 색 이름과 견본을 붙인다(썸네일은 원래 색이라)', () => {
    open((d) => (d.last.paint = PAINTS[1]!.color));
    expect(text('.mn-setup__paint')).toBe('레드');
    expect(q('.mn-setup__paintdot').style.getPropertyValue('--c')).toBe('#b5121b');
  });

  it('최고 랩이 없으면 빈 상태 문구', () => {
    open();
    expect(text('.mn-setup__best-k')).toBe('최고 랩');
    expect(text('.mn-setup__best-v')).toBe('아직 없음');
    expect(q('.mn-setup__best-v').classList.contains('is-empty')).toBe(true);
    expect(text('.mn-setup__best-m')).toBe('완주하면 여기에 남습니다');
  });

  it('최고 랩이 있으면 기록과 그때의 차·조건', () => {
    open((d) => {
      d.last.trackId = 'city';
      d.records.city = { bestLapMs: 83184, carId: 'porsche-911-gt3-rs', timeOfDay: 'night', weather: 'rain', date: '2026-11-12T03:00:00.000Z' };
    });
    expect(text('.mn-setup__best-k')).toBe('최고 랩 · 밤 · 비');
    expect(text('.mn-setup__best-v')).toBe('1:23.184');
    expect(text('.mn-setup__best-m')).toBe('911 GT3 RS');
  });
});

describe('레이스 설정 — 포커스 흐름', () => {
  it('↑↓는 항목, ←→는 값: 출발에서 위로 상대 → 랩 → 날씨 → 시간대 → 트랙, 한 번 더 올라가면 출발로 돈다', async () => {
    open();
    expect(focused()?.textContent).toBe('출발');
    // 트랙 칸은 작은 지도라 글자 대신 이름표(aria-label)로 읽는다.
    const name = (): string => focused()?.getAttribute('aria-label') ?? focused()?.textContent ?? '';
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      await press('{ArrowUp}');
      seen.push(name());
    }
    // 트랙 칸의 지금 값 = 기본(1번) 트랙인 해안 코스.
    expect(seen).toEqual(['7대', '3랩', '맑음', '노을', '크레센트 베이 서킷', '출발']);
    // 아래로 돌면 맨 위 줄의 지금 값.
    await press('{ArrowDown}');
    expect(name()).toBe('크레센트 베이 서킷');
  });

  it('흰 판은 하나, 빨강(주 행동)은 출발 하나뿐', async () => {
    open();
    await press('{ArrowUp}');
    expect(all('.k-plate.is-on')).toHaveLength(1);
    expect(all('.is-focus')).toHaveLength(1);
    expect(all('.k-btn--go')).toHaveLength(1);
  });

  it('진입 연출은 문서 순서대로 한 번(값을 바꿔도 다시 돌지 않는다)', async () => {
    open();
    const order = all('.mn-screen .k-enter:not(.k-plate)').map((el) => el.style.getPropertyValue('--i'));
    expect(order.length).toBeGreaterThanOrEqual(9);
    expect(order).toEqual(order.map((_, i) => String(i)));
    const before = all('.mn-screen .k-enter:not(.k-plate)');
    await press('{ArrowUp}');
    await press('{ArrowLeft}');
    expect(all('.mn-screen .k-enter:not(.k-plate)')).toEqual(before);
  });
});

describe('레이스 설정 — Enter와 조작 안내 줄(쓰여 있는 대로 한다)', () => {
  const bar = (): string => text('.mn-bar');
  const holdEnter = (): boolean => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', repeat: true, bubbles: true, cancelable: true }));
  const VALUE_ROW = '↑↓항목←→값 바꾸기Enter출발 준비Esc뒤로';
  const BUTTON_ROW = '↑↓항목←→이동Enter선택Esc뒤로';

  it('버튼 줄(처음 포커스 = 출발): ←→ 이동 · Enter 선택', async () => {
    open();
    expect(bar()).toBe(BUTTON_ROW);
    await press('{ArrowRight}');
    expect(focused()?.textContent).toBe('차 바꾸기');
    expect(bar()).toBe(BUTTON_ROW);
  });

  it('값 줄: ←→ 값 바꾸기 · Enter 출발 준비 — Enter·Space가 출발 버튼으로 포커스를 옮긴다(출발하지도 값을 바꾸지도 않는다)', async () => {
    const { calls, menu, save } = open();
    const before = JSON.stringify(save.data.last);
    for (let i = 0; i < 3; i++) await press('{ArrowUp}');
    expect(focused()?.textContent).toBe('맑음');
    expect(bar()).toBe(VALUE_ROW);
    await press('{Enter}');
    expect(focused()?.textContent).toBe('출발');
    expect(document.activeElement).toBe(focused());
    expect(all('.k-plate.is-on')).toHaveLength(1);
    expect(bar()).toBe(BUTTON_ROW);
    await press('{ArrowUp}');
    expect(focused()?.textContent).toBe('7대');
    await press(' ');
    expect(focused()?.textContent).toBe('출발');
    expect(calls.start).toBe(0);
    expect(menu.visible).toBe(true);
    expect(JSON.stringify(save.data.last)).toBe(before);
    // 그다음 Enter가 출발이다.
    await press('{Enter}');
    expect(calls.start).toBe(1);
  });

  it('값 줄에서 Enter를 누르고 있어도(반복 입력) 포커스가 옮겨 가지 않고, 옮겨 간 뒤에도 출발하지 않는다', async () => {
    const { calls, menu } = open();
    await press('{ArrowUp}');
    holdEnter();
    expect(focused()?.textContent).toBe('7대');
    await press('{Enter}');
    expect(focused()?.textContent).toBe('출발');
    for (let i = 0; i < 5; i++) holdEnter();
    expect(calls.start).toBe(0);
    expect(menu.visible).toBe(true);
  });

  it('마우스로 올려 두기만 한 값: Enter 선택 — 그 값을 고르고, 고른 뒤에는 다시 출발 버튼으로', async () => {
    const { save } = open();
    await userEvent.hover(option('시간대', '밤'));
    expect(focused()).toBe(option('시간대', '밤'));
    expect(bar()).toBe('↑↓항목←→값 바꾸기Enter선택Esc뒤로');
    await press('{Enter}');
    expect(save.data.last.timeOfDay).toBe('night');
    expect(focused()).toBe(option('시간대', '밤'));
    expect(bar()).toBe(VALUE_ROW);
    await press('{Enter}');
    expect(focused()?.textContent).toBe('출발');
  });

  it('마우스로 값을 눌러 고르면 안내도 고른 값의 것으로 바뀐다', async () => {
    const { save } = open();
    await userEvent.click(option('날씨', '비'));
    expect(save.data.last.weather).toBe('rain');
    expect(bar()).toBe(VALUE_ROW);
  });

  it('트랙 줄(트랙이 여럿일 때)도 값 줄이다: Enter는 출발 버튼으로', () => {
    const { view, focus, calls, handle } = mount([CITY_CIRCUIT, PROVING_GROUND]);
    const go = [...view.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === '출발')!;
    const tile = view.querySelector<HTMLElement>('[role="radiogroup"][aria-label="트랙"] [aria-checked="true"]')!;
    focus.focus(tile);
    // 화면 모듈만 띄운 틀이라 키 분배(메뉴가 하는 일)를 직접 한다.
    const e = new KeyboardEvent('keydown', { code: 'Enter', cancelable: true });
    expect(handle.onKey?.(e)).toBe(true);
    expect(focus.current).toBe(go);
    expect(calls.start).toBe(0);
    // 버튼에서는 공통 처리(누르기)에 맡긴다.
    expect(handle.onKey?.(e)).toBe(false);
  });
});

describe('레이스 설정 — 배치(1280×720)', () => {
  const rect = (el: Element): DOMRect => el.getBoundingClientRect();

  it('본문은 화면 왼쪽 38% 안에 있고 조작 안내 줄과 겹치지 않는다', () => {
    open();
    const body = rect(q('.mn-setup'));
    expect(body.right).toBeLessThanOrEqual(1280 * 0.38 + 1);
    const lastRow = rect(q('.mn-setup__actions'));
    expect(lastRow.bottom).toBeLessThanOrEqual(rect(q('.mn-bar')).top - 8);
    expect(rect(q('.mn-setup__track')).top).toBeGreaterThanOrEqual(rect(q('.mn-head')).bottom);
    // 덩어리들이 서로 겹치지 않는다(위에서 아래로).
    const blocks = [q('.mn-setup__track'), q('.mn-setup__rows'), q('.mn-setup__foot')].map(rect);
    expect(blocks[0]!.bottom).toBeLessThan(blocks[1]!.top);
    expect(blocks[1]!.bottom).toBeLessThan(blocks[2]!.top);
  });

  it('모든 줄의 칸이 세로로 맞고, 오른쪽 수치가 칸과 겹치지 않는다', () => {
    open();
    const lefts = (label: string): number[] => [...group(label).querySelectorAll('[role="radio"]')].map((b) => Math.round(rect(b).left));
    const weather = lefts('날씨');
    expect(lefts('시간대')).toEqual(weather.slice(0, 3));
    expect(lefts('랩 수')).toEqual(weather);
    expect(lefts('상대 차')).toEqual(weather);
    for (const label of ['랩 수', '상대 차']) {
      const aside = rect(group(label).parentElement!.querySelector('.mn-setup__aside')!);
      expect(aside.left).toBeGreaterThanOrEqual(rect(group(label)).right + 4);
      expect(aside.right).toBeLessThanOrEqual(rect(q('.mn-setup')).right + 0.5);
    }
  });

  it('총 거리가 가장 길어도(해안 10랩 35.1 km) 오른쪽 수치가 칸과 겹치지 않는다', () => {
    open((d) => (d.last.laps = 10));
    const aside = rect(group('랩 수').parentElement!.querySelector('.mn-setup__aside')!);
    expect(q('.mn-setup__aside-v').textContent).toMatch(/^35\.\d km$/);
    expect(aside.left).toBeGreaterThanOrEqual(rect(group('랩 수')).right + 4);
    expect(aside.right).toBeLessThanOrEqual(rect(q('.mn-setup')).right + 0.5);
  });

  it('최고 랩 칸은 차 이름이 길어도 버튼과 겹치지 않는다', () => {
    open((d) => {
      d.last.trackId = 'city';
      d.records.city = { bestLapMs: 83184, carId: 'ford-mustang-gt500', timeOfDay: 'sunset', weather: 'fog', date: '2026-11-12T03:00:00.000Z' };
    });
    const buttons = all('.mn-setup__actions .k-btn').map(rect);
    for (const part of ['.mn-setup__best-k', '.mn-setup__best-v', '.mn-setup__best-m']) {
      expect(rect(q(part)).left, part).toBeGreaterThanOrEqual(Math.max(...buttons.map((b) => b.right)) + 4);
      expect(rect(q(part)).right, part).toBeLessThanOrEqual(rect(q('.mn-setup')).right + 0.5);
    }
  });

  it('글자는 12px 이상', () => {
    open((d) => (d.last.paint = PAINTS[1]!.color));
    const texts = all('.mn-screen *').filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== '') && !el.classList.contains('mn-setup__sr'));
    expect(texts.length).toBeGreaterThan(20);
    for (const el of texts) expect(parseFloat(getComputedStyle(el).fontSize), el.className).toBeGreaterThanOrEqual(12);
  });
});

describe('setupIcons', () => {
  it('시간대·날씨 일곱 가지 모두 선 그림이 있다', () => {
    const names: IconName[] = ['day', 'sunset', 'night', 'clear', 'rain', 'fog', 'snow'];
    for (const name of names) {
      const el = icon(name);
      expect(el.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(el.querySelectorAll('path, circle').length).toBeGreaterThan(0);
      expect(el.dataset.icon).toBe(name);
    }
  });
});

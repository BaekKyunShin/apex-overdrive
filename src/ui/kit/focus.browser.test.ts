import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import './tokens.css';
import './kit.css';
import { FocusScope } from './focus';
import { button, focusable, panel, segmented, swatch } from './parts';

let root: HTMLDivElement;
let screen: HTMLDivElement;
let scope: FocusScope;

beforeEach(() => {
  root = document.createElement('div');
  root.className = 'k-root';
  root.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px';
  screen = document.createElement('div');
  screen.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:20px';
  root.append(screen);
  document.body.append(root);
  scope = new FocusScope(root);
});

afterEach(() => {
  root.remove();
});

const platesOn = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.k-plate.is-on')];
const noop = (): void => {};

describe('FocusScope — 포커스와 흰 판', () => {
  it('reset하면 첫 항목에 포커스(.is-focus + 실제 포커스)를 두고 판을 그 자리에 놓는다', () => {
    const a = button(screen, '하나', noop);
    button(screen, '둘', noop);
    scope.reset(screen);
    expect(scope.current).toBe(a);
    expect(a.classList.contains('is-focus')).toBe(true);
    expect(document.activeElement).toBe(a);
    const [plate] = platesOn();
    expect(plate!.parentElement).toBe(screen);
    expect(plate!.style.getPropertyValue('--px')).toBe(`${a.offsetLeft}px`);
    expect(plate!.style.getPropertyValue('--py')).toBe(`${a.offsetTop}px`);
    expect(plate!.style.getPropertyValue('--pw')).toBe(`${a.offsetWidth}px`);
  });

  it('move로 옮기면 .is-focus와 판이 따라가고 판은 언제나 하나', () => {
    button(screen, '하나', noop);
    const b = button(screen, '둘', noop);
    scope.reset(screen);
    expect(scope.move('down')).toBe(true);
    expect(scope.current).toBe(b);
    expect(root.querySelectorAll('.is-focus')).toHaveLength(1);
    expect(platesOn()).toHaveLength(1);
    expect(platesOn()[0]!.style.getPropertyValue('--py')).toBe(`${b.offsetTop}px`);
    // 옆으로는 갈 곳이 없다.
    expect(scope.move('right')).toBe(false);
  });

  it('패널([data-plate-host]) 안의 항목은 패널 안의 판이 받치고, 밖의 판은 꺼진다', () => {
    const outside = button(screen, '밖', noop);
    const box = panel(screen);
    box.dataset.plateHost = '';
    const inside = button(box, '안', noop);
    scope.reset(screen);
    scope.move('down');
    expect(scope.current).toBe(inside);
    const on = platesOn();
    expect(on).toHaveLength(1);
    expect(on[0]!.parentElement).toBe(box);
    expect(on[0]!.style.getPropertyValue('--px')).toBe(`${inside.offsetLeft}px`);
    scope.move('up');
    expect(scope.current).toBe(outside);
    expect(platesOn()).toHaveLength(1);
    expect(platesOn()[0]!.parentElement).toBe(screen);
  });

  it('색 견본(data-plate="ring")은 판이 조금 크게 원으로 감싼다', () => {
    const s = swatch(screen, '빨강', '#b5121b', noop);
    scope.reset(screen);
    const [plate] = platesOn();
    expect(plate!.dataset.shape).toBe('ring');
    expect(parseFloat(plate!.style.getPropertyValue('--pw'))).toBeGreaterThan(s.offsetWidth);
    expect(getComputedStyle(plate!).borderTopLeftRadius).not.toBe('0px');
  });

  it('data-plate="none"이면 판 없이 .is-focus만 붙는다', () => {
    const a = button(screen, '판 없음', noop);
    a.dataset.plate = 'none';
    scope.reset(screen);
    expect(a.classList.contains('is-focus')).toBe(true);
    expect(platesOn()).toHaveLength(0);
  });

  it('쓸 수 없는(disabled) 항목과 숨은 항목은 건너뛴다', () => {
    const a = button(screen, '하나', noop);
    const b = button(screen, '둘', noop);
    const c = button(screen, '셋', noop);
    const d = button(screen, '넷', noop);
    b.disabled = true;
    c.hidden = true;
    scope.reset(screen);
    expect(scope.items()).toEqual([a, d]);
    scope.move('down');
    expect(scope.current).toBe(d);
  });

  it('activate는 지금 항목을 누른다', () => {
    let clicks = 0;
    button(screen, '누르기', () => clicks++);
    scope.reset(screen);
    expect(scope.activate()).toBe(true);
    expect(clicks).toBe(1);
  });

  it('지금 항목이 사라진 뒤 refresh하면 첫 항목으로 옮긴다', () => {
    const a = button(screen, '하나', noop);
    const b = button(screen, '둘', noop);
    scope.reset(screen, b);
    b.remove();
    scope.refresh();
    expect(scope.current).toBe(a);
    expect(platesOn()).toHaveLength(1);
  });

  it('clear하면 포커스 표시와 판이 모두 사라진다', () => {
    const a = button(screen, '하나', noop);
    scope.reset(screen);
    scope.clear();
    expect(scope.current).toBeNull();
    expect(a.classList.contains('is-focus')).toBe(false);
    expect(root.querySelector('.k-plate')).toBeNull();
  });
});

describe('FocusScope — 포커스 자리(mark): 다시 그린 화면에서 같은 항목 찾기', () => {
  /** 화면을 치우고 같은 구성으로 다시 그린다(뒤로 가기로 돌아온 화면). */
  const redraw = (labels: readonly string[]): HTMLButtonElement[] => {
    screen.replaceChildren();
    return labels.map((l) => button(screen, l, noop));
  };

  it('mark는 지금 항목이 몇 번째인지 적고, reset에 넘기면 같은 자리의 항목에 포커스를 둔다', () => {
    redraw(['하나', '둘', '셋']);
    scope.reset(screen);
    scope.move('down');
    const mark = scope.mark();
    expect(mark).toEqual({ index: 1, count: 3 });
    const again = redraw(['하나', '둘', '셋']);
    scope.reset(screen, again[0], mark);
    expect(scope.current).toBe(again[1]);
    expect(document.activeElement).toBe(again[1]);
    expect(platesOn()).toHaveLength(1);
    expect(platesOn()[0]!.style.getPropertyValue('--py')).toBe(`${again[1]!.offsetTop}px`);
  });

  it('포커스가 없으면 mark는 null', () => {
    scope.reset(screen);
    expect(scope.mark()).toBeNull();
  });

  it('쓸 수 없는 항목도 자리로 센다(꺼져 있던 항목이 켜져도 자리가 밀리지 않는다)', () => {
    const first = redraw(['하나', '둘', '셋']);
    first[0]!.disabled = true;
    scope.reset(screen);
    expect(scope.current).toBe(first[1]);
    const mark = scope.mark();
    expect(mark).toEqual({ index: 1, count: 3 });
    const again = redraw(['하나', '둘', '셋']);
    scope.reset(screen, null, mark);
    expect(scope.current).toBe(again[1]);
  });

  it('화면 구성이 달라졌으면(부품 수가 다르다) mark를 버리고 initial로 간다', () => {
    redraw(['하나', '둘', '셋']);
    scope.reset(screen);
    scope.move('down');
    const mark = scope.mark();
    const again = redraw(['하나', '둘', '셋', '넷']);
    scope.reset(screen, again[3], mark);
    expect(scope.current).toBe(again[3]);
  });

  it('mark가 가리키는 항목을 지금 쓸 수 없으면 initial, 그것도 없으면 첫 항목', () => {
    redraw(['하나', '둘', '셋']);
    scope.reset(screen);
    scope.move('down');
    const mark = scope.mark();
    let again = redraw(['하나', '둘', '셋']);
    again[1]!.disabled = true;
    scope.reset(screen, again[2], mark);
    expect(scope.current).toBe(again[2]);
    again = redraw(['하나', '둘', '셋']);
    again[1]!.hidden = true;
    scope.reset(screen, null, mark);
    expect(scope.current).toBe(again[0]);
  });
});

describe('FocusScope — 묶음(세그먼트)', () => {
  const tod = (onChange: (v: string) => void) =>
    segmented(screen, {
      label: '시간대',
      choices: [
        { value: 'day', label: '낮' },
        { value: 'sunset', label: '노을' },
        { value: 'night', label: '밤' },
      ],
      value: 'sunset',
      onChange,
    });

  it('밖에서 들어오면 지금 값 칸으로 가고, 안에서 좌우로 옮기면 바로 고른다', () => {
    const picked: string[] = [];
    button(screen, '위', noop);
    const seg = tod((v) => picked.push(v));
    scope.reset(screen);
    scope.move('down');
    expect(scope.current).toBe(seg.options[1]);
    expect(picked).toEqual([]);
    scope.move('right');
    expect(scope.current).toBe(seg.options[2]);
    expect(picked).toEqual(['night']);
    expect(seg.value).toBe('night');
    expect(seg.options[2]!.getAttribute('aria-checked')).toBe('true');
    expect(seg.options[1]!.getAttribute('aria-checked')).toBe('false');
    // 줄 끝: 머문다(다시 고르지 않는다).
    expect(scope.move('right')).toBe(false);
    expect(picked).toEqual(['night']);
  });

  it('data-nav-wrap 묶음은 줄 끝에서 반대쪽 끝으로 돈다', () => {
    const picked: string[] = [];
    const seg = segmented(screen, { label: '날씨', choices: [{ value: 'a', label: '가' }, { value: 'b', label: '나' }, { value: 'c', label: '다' }], value: 'c', onChange: (v) => picked.push(v), wrap: true });
    scope.reset(screen);
    expect(scope.current).toBe(seg.options[2]);
    scope.move('right');
    expect(scope.current).toBe(seg.options[0]);
    expect(picked).toEqual(['a']);
  });

  it('첫 항목이 묶음이면 처음 포커스는 그 묶음의 지금 값', () => {
    const seg = tod(noop);
    scope.reset(screen);
    expect(scope.current).toBe(seg.options[1]);
  });

  it('data-nav-entry: 고른 값이 없는 묶음(버튼 줄)은 이 칸이 밖에서 들어오는 포커스를 받는다', () => {
    const top = button(screen, '위', noop);
    top.style.marginLeft = '300px';
    const row = document.createElement('div');
    row.dataset.navGroup = '';
    row.style.cssText = 'display:flex;gap:8px';
    screen.append(row);
    const go = button(row, '출발', noop, 'go');
    go.dataset.navEntry = '';
    const other = button(row, '차 바꾸기', noop);
    scope.reset(screen, top);
    // 가로로는 '차 바꾸기'가 더 가깝지만 묶음의 받는 칸(출발)으로 간다.
    scope.move('down');
    expect(scope.current).toBe(go);
    // 묶음 안에서는 평소처럼 옆 칸으로(자동 선택 없음).
    scope.move('right');
    expect(scope.current).toBe(other);
  });

  it('set()은 표시만 바꾸고 onChange를 부르지 않는다', () => {
    const picked: string[] = [];
    const seg = tod((v) => picked.push(v));
    seg.set('day');
    expect(seg.value).toBe('day');
    expect(seg.options[0]!.classList.contains('is-selected')).toBe(true);
    expect(picked).toEqual([]);
  });
});

describe('FocusScope — 스크롤 영역', () => {
  it('보이지 않는 항목으로 옮기면 .k-scroll 영역을 스크롤해 보여 준다', () => {
    const area = document.createElement('div');
    area.className = 'k-scroll';
    area.dataset.plateHost = '';
    area.style.cssText = 'height:100px;width:200px;display:flex;flex-direction:column;flex:none';
    screen.append(area);
    const items = Array.from({ length: 8 }, (_, i) => {
      const b = focusable(area, 'k-item', `항목 ${i}`, noop);
      b.style.cssText = 'min-height:40px;font-size:16px;flex:none';
      return b;
    });
    scope.reset(screen);
    for (let i = 0; i < 5; i++) scope.move('down');
    expect(scope.current).toBe(items[5]);
    expect(area.scrollTop).toBeGreaterThan(0);
    const a = area.getBoundingClientRect();
    const b = items[5]!.getBoundingClientRect();
    expect(b.bottom).toBeLessThanOrEqual(a.bottom + 0.5);
    // 판은 스크롤 영역 안에서 항목과 함께 움직인다(내용 기준 좌표).
    expect(platesOn()[0]!.parentElement).toBe(area);
    expect(platesOn()[0]!.style.getPropertyValue('--py')).toBe(`${items[5]!.offsetTop}px`);
  });
});

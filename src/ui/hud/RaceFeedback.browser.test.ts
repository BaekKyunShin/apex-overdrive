import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hud, type StandingRow } from './Hud';
import type { HudState } from './types';

const DT = 1 / 60;

function state(over: Partial<HudState> = {}): HudState {
  return {
    speedKmh: 180,
    gear: 4,
    rpm: 6000,
    idleRpm: 900,
    redlineRpm: 8000,
    electric: false,
    limiter: false,
    nitro: 0.5,
    nitroActive: false,
    gLong: 0,
    gLat: 0,
    drifting: false,
    driftAngleDeg: 0,
    lap: 1,
    totalLaps: 3,
    lapTimeMs: 0,
    ...over,
  };
}

let host: HTMLDivElement;
let hud: Hud;
const q = <T extends Element = HTMLElement>(sel: string): T => host.querySelector<T>(sel)!;
const text = (sel: string): string => q(sel).textContent ?? '';
const has = (sel: string, cls: string): boolean => q(sel).classList.contains(cls);
const anims = (sel: string): number => q(sel).getAnimations().length;
const finishAll = (sel: string): void => {
  for (const a of q(sel).getAnimations({ subtree: true })) a.finish();
};

beforeEach(() => {
  host = document.createElement('div');
  host.style.cssText = 'position:relative;width:1280px;height:720px';
  document.body.appendChild(host);
  hud = new Hud(host);
});

afterEach(() => {
  hud.dispose();
  host.remove();
});

describe('추월 팝업과 순위 배지', () => {
  it('추월하면 순위 배지 옆에 OVERTAKE와 앞지른 차 이름이 잠깐 뜬다', async () => {
    hud.update(state({ position: 6, totalCars: 8 }), [], DT);
    expect(q('.hud-ot').hidden).toBe(true);
    hud.overtake('GT-R NISMO', false);
    expect(q('.hud-ot').hidden).toBe(false);
    expect(text('.hud-ot__tag')).toBe('OVERTAKE');
    expect(text('.hud-ot__name')).toBe('GT-R NISMO');
    expect(has('.hud-ot', 'is-slip')).toBe(false);
    finishAll('.hud-ot');
    await vi.waitFor(() => expect(q('.hud-ot').hidden).toBe(true));
  });

  it('슬립스트림을 타다 추월하면 SLIPSTREAM PASS(하늘색)로 뜬다', () => {
    hud.overtake('Taycan Turbo GT', true);
    expect(text('.hud-ot__tag')).toBe('SLIPSTREAM PASS');
    expect(has('.hud-ot', 'is-slip')).toBe(true);
  });

  it('순위 숫자가 바뀌면 굴러 바뀌며 오르면 초록, 내리면 빨강으로 번쩍인다(처음 표시는 그냥)', () => {
    hud.update(state({ position: 6, totalCars: 8 }), [], DT);
    expect(anims('.hud-pos__value')).toBe(0);
    hud.update(state({ position: 5, totalCars: 8 }), [], DT);
    expect(text('.hud-pos__value')).toBe('5');
    expect(q('.hud-pos').dataset.trend).toBe('up');
    expect(anims('.hud-pos__value')).toBeGreaterThan(0);
    expect(anims('.hud-pos__flash')).toBeGreaterThan(0);
    hud.update(state({ position: 6, totalCars: 8 }), [], DT);
    expect(q('.hud-pos').dataset.trend).toBe('down');
  });
});

describe('순위표 순위 변경 애니메이션', () => {
  const rows = (order: string[], gaps: Record<string, number> = {}): StandingRow[] =>
    order.map((id, i) => ({ id, position: i + 1, name: id === 'player' ? '911 GT3 RS' : `Car ${id}`, gapMs: i === 0 ? 0 : (gaps[id] ?? i * 1000), isPlayer: id === 'player' }));
  const rowEls = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('.hud-stand__row')];
  const names = (): string[] => rowEls().map((r) => r.querySelector('.hud-stand__name')!.textContent ?? '');

  it('순위가 바뀌면 같은 줄 요소를 옮기며 미끄러지게 하고, 내 줄이 오르면 초록으로 번쩍인다', () => {
    hud.setStandings(rows(['a', 'b', 'player', 'c']), [null, null, null]);
    const before = rowEls();
    expect(names()).toEqual(['Car a', 'Car b', '911 GT3 RS', 'Car c']);
    expect(before.every((r) => r.getAnimations().length === 0)).toBe(true);
    hud.setStandings(rows(['a', 'player', 'b', 'c']), [null, null, null]);
    const after = rowEls();
    expect(names()).toEqual(['Car a', '911 GT3 RS', 'Car b', 'Car c']);
    // 같은 요소를 다시 쓴다(새로 만들지 않음)
    expect(after[1]).toBe(before[2]);
    expect(after[2]).toBe(before[1]);
    expect(after[1]!.getAnimations().length).toBeGreaterThan(0);
    expect(after[2]!.getAnimations().length).toBeGreaterThan(0);
    expect(after[0]!.getAnimations().length).toBe(0);
    expect(after[1]!.dataset.trend).toBe('up');
    expect(after[1]!.querySelector('.hud-stand__pos')!.textContent).toBe('2');
  });

  it('시간 차만 바뀌면 글자만 고치고 움직이지 않는다', () => {
    hud.setStandings(rows(['a', 'player']), [null, null, null]);
    hud.setStandings(rows(['a', 'player'], { player: 2300 }), [null, null, null]);
    expect(text('.hud-stand__row.is-player .hud-stand__gap')).toBe('+2.3');
    expect(rowEls().every((r) => r.getAnimations().length === 0)).toBe(true);
  });

  it('똑같은 표를 다시 넣으면 DOM을 건드리지 않는다', () => {
    hud.setStandings(rows(['a', 'player', 'b']), ['green', null, null]);
    const observer = new MutationObserver(() => {});
    observer.observe(host, { subtree: true, childList: true, attributes: true, characterData: true });
    hud.setStandings(rows(['a', 'player', 'b']), ['green', null, null]);
    expect(observer.takeRecords()).toHaveLength(0);
    observer.disconnect();
  });
});

describe('슬립스트림 표시', () => {
  it('앞차 뒤에 붙으면 세기 막대와 함께 뜨고, 빠져나오면 잠깐 뒤 사라진다', () => {
    hud.update(state(), [], DT);
    expect(has('.hud-ss', 'is-on')).toBe(false);
    hud.update(state({ slipstream: 0.5 }), [], DT);
    expect(has('.hud-ss', 'is-on')).toBe(true);
    expect(q('.hud-ss__fill').style.transform).toBe('scaleX(0.5)');
    hud.update(state({ slipstream: 0 }), [], DT);
    expect(has('.hud-ss', 'is-on')).toBe(true);
    for (let i = 0; i < 40; i++) hud.update(state({ slipstream: 0 }), [], DT);
    expect(has('.hud-ss', 'is-on')).toBe(false);
  });
});

describe('니어미스 화면 가장자리 번쩍임', () => {
  it('스친 쪽 가장자리만 번쩍인다', () => {
    hud.nearMiss('left');
    expect(anims('.hud-edge.is-left')).toBeGreaterThan(0);
    expect(anims('.hud-edge.is-right')).toBe(0);
  });
});

describe('변속 번쩍임', () => {
  it('올려 변속하는 순간 기어 칸이 번쩍이고, 내려 변속·전기차는 그대로', () => {
    hud.update(state({ gear: 3 }), [], DT);
    expect(anims('.hud-gear')).toBe(0);
    hud.update(state({ gear: 4 }), [], DT);
    expect(anims('.hud-gear')).toBeGreaterThan(0);
    finishAll('.hud-gear');
    hud.update(state({ gear: 3 }), [], DT);
    expect(anims('.hud-gear')).toBe(0);
    hud.update(state({ gear: 1, electric: true, idleRpm: 0, redlineRpm: 16000 }), [], DT);
    hud.update(state({ gear: 2, electric: true, idleRpm: 0, redlineRpm: 16000 }), [], DT);
    expect(anims('.hud-gear')).toBe(0);
  });
});

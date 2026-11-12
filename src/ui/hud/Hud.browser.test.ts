import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hud } from './Hud';
import { rpmFraction, tachScale } from './gauge';
import type { HudState, MinimapMarker } from './types';

const DT = 1 / 60;

function state(over: Partial<HudState> = {}): HudState {
  return {
    speedKmh: 0,
    gear: 1,
    rpm: 900,
    idleRpm: 900,
    redlineRpm: 8000,
    electric: false,
    limiter: false,
    nitro: 1,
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

function circle(n: number, r: number): { xs: number[]; zs: number[] } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < n; i++) {
    xs.push(Math.cos((i / n) * Math.PI * 2) * r);
    zs.push(Math.sin((i / n) * Math.PI * 2) * r);
  }
  return { xs, zs };
}

let host: HTMLDivElement;
let hud: Hud;
const q = <T extends Element = HTMLElement>(sel: string): T => host.querySelector<T>(sel)!;
const text = (sel: string): string => q(sel).textContent ?? '';
const has = (sel: string, cls: string): boolean => q(sel).classList.contains(cls);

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

describe('Hud readouts', () => {
  it('shows speed, gear and the current lap', () => {
    hud.update(state({ speedKmh: 187.6, gear: 4, lap: 2, totalLaps: 3, lapTimeMs: 83456 }), [], DT);
    expect(text('.hud-speed__lead')).toBe('');
    expect(text('.hud-speed__value')).toBe('188');
    expect(text('.hud-gear')).toBe('4');
    expect(text('.hud-lap__count')).toBe('2');
    expect(text('.hud-lap__total')).toBe('/3');
    expect(text('.hud-lap__time')).toBe('1:23.456');
  });

  it('dims the leading zeros of a low speed', () => {
    hud.update(state({ speedKmh: 48 }), [], DT);
    expect(text('.hud-speed__lead')).toBe('0');
    expect(text('.hud-speed__value')).toBe('48');
  });

  it('shows best and last laps, with placeholders before the first lap is done', () => {
    hud.update(state(), [], DT);
    expect(text('.hud-lap__best')).toBe('--:--.---');
    expect(text('.hud-lap__last')).toBe('--:--.---');
    expect(has('.hud-lap__best', 'is-empty')).toBe(true);
    hud.update(state({ bestLapMs: 81002, lastLapMs: 82410 }), [], DT);
    expect(text('.hud-lap__best')).toBe('1:21.002');
    expect(text('.hud-lap__last')).toBe('1:22.410');
    expect(has('.hud-lap__best', 'is-empty')).toBe(false);
    expect(has('.hud-lap__last', 'is-empty')).toBe(false);
  });

  it('hides the position block until a position is known', () => {
    hud.update(state(), [], DT);
    expect(q('.hud-pos').hidden).toBe(true);
    hud.update(state({ position: 1, totalCars: 8 }), [], DT);
    expect(q('.hud-pos').hidden).toBe(false);
    expect(text('.hud-pos__value')).toBe('1');
    expect(text('.hud-pos__total')).toBe('/8');
  });

  it('colours the live delta by sign and hides it without a delta', () => {
    hud.update(state(), [], DT);
    expect(q('.hud-delta').hidden).toBe(true);
    hud.update(state({ deltaMs: -420 }), [], DT);
    expect(q('.hud-delta').hidden).toBe(false);
    expect(text('.hud-delta')).toBe('−0.42');
    expect(has('.hud-delta', 'is-ahead')).toBe(true);
    hud.update(state({ deltaMs: 1200 }), [], DT);
    expect(has('.hud-delta', 'is-behind')).toBe(true);
    expect(has('.hud-delta', 'is-ahead')).toBe(false);
    // 비교할 기록이 비어 NaN이 와도 이상한 글자를 내보이지 않는다.
    hud.update(state({ deltaMs: Number.NaN }), [], DT);
    expect(q('.hud-delta').hidden).toBe(true);
  });

  it('shows the drift tag only while drifting', () => {
    hud.update(state(), [], DT);
    expect(has('.hud-drift', 'is-on')).toBe(false);
    hud.update(state({ drifting: true, driftAngleDeg: -33.6 }), [], DT);
    expect(has('.hud-drift', 'is-on')).toBe(true);
    expect(text('.hud-drift__angle')).toBe('34°');
  });

  it('fills the nitro arc and marks it active while boosting', () => {
    hud.update(state({ nitro: 0.5, nitroActive: true }), [], DT);
    expect(q('.hud-nitro__fill').getAttribute('stroke-dasharray')).toBe('500 1000');
    expect(has('.hud-nitro', 'is-active')).toBe(true);
    hud.update(state({ nitro: 0.25, nitroActive: false }), [], DT);
    expect(q('.hud-nitro__fill').getAttribute('stroke-dasharray')).toBe('250 1000');
    expect(has('.hud-nitro', 'is-active')).toBe(false);
  });
});

describe('Hud tachometer', () => {
  it('fills the rpm arc from idle to the dial end', () => {
    const fill = (): string | null => q('.hud-tach__fill').getAttribute('stroke-dasharray');
    hud.update(state({ rpm: 900 }), [], DT);
    expect(fill()).toBe('0 1000');
    hud.update(state({ rpm: 8000 }), [], DT);
    const f = rpmFraction(8000, tachScale(900, 8000));
    expect(fill()).toBe(`${Math.round(f * 10000) / 10} 1000`);
    hud.update(state({ rpm: 12000 }), [], DT);
    expect(fill()).toBe('1000 1000');
  });

  it('lights the red zone only for the part of the arc past the redline', () => {
    const red = (): string | null => q('.hud-tach__redfill').getAttribute('stroke-dasharray');
    hud.update(state({ rpm: 7900 }), [], DT);
    expect(red()).toBe('0 1000');
    // 다이얼 끝은 9000rpm: 8500이면 레드존의 절반이 켜진다.
    hud.update(state({ rpm: 8500 }), [], DT);
    expect(red()).toBe('500 1000');
    hud.update(state({ rpm: 12000 }), [], DT);
    expect(red()).toBe('1000 1000');
    // 전기차 출력 다이얼에는 레드존이 없다.
    hud.update(state({ electric: true, idleRpm: 0, redlineRpm: 16000, rpm: 16000 }), [], DT);
    expect(red()).toBe('0 1000');
  });

  it('switches to a power dial with gear D and no shift lights for electric cars', () => {
    hud.update(state(), [], DT);
    const ice = [...host.querySelectorAll('.hud-tach__label')].map((t) => t.textContent);
    expect(ice).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    hud.update(state({ electric: true, idleRpm: 0, redlineRpm: 16000, rpm: 8000, gear: 1 }), [], DT);
    expect(text('.hud-gear')).toBe('D');
    const ev = [...host.querySelectorAll('.hud-tach__label')].map((t) => t.textContent);
    expect(ev).toEqual(['0', '50', '100']);
    expect(q('.hud-leds').hidden).toBe(true);
    expect(q('.hud-tach__fill').getAttribute('stroke-dasharray')).toBe('500 1000');
  });

  it('lights the shift LEDs near the redline and flashes them on the limiter', () => {
    hud.update(state({ rpm: 3000 }), [], DT);
    expect(host.querySelectorAll('.hud-leds .is-on')).toHaveLength(0);
    hud.update(state({ rpm: 8000 }), [], DT);
    expect(host.querySelectorAll('.hud-leds .is-on')).toHaveLength(10);
    expect(has('.hud-leds', 'is-limiter')).toBe(false);
    hud.update(state({ rpm: 8000, limiter: true }), [], DT);
    expect(has('.hud-leds', 'is-limiter')).toBe(true);
  });

  it('holds the limiter flash briefly so a flickering flag does not strobe', () => {
    hud.update(state({ rpm: 8000, limiter: true }), [], DT);
    hud.update(state({ rpm: 7990, limiter: false }), [], DT);
    expect(has('.hud-leds', 'is-limiter')).toBe(true);
    for (let i = 0; i < 30; i++) hud.update(state({ rpm: 7000 }), [], DT);
    expect(has('.hud-leds', 'is-limiter')).toBe(false);
  });
});

describe('Hud minimap', () => {
  it('draws the track once and turns the map with the player', () => {
    const t = circle(3000, 300);
    hud.setTrack(t, 0);
    expect(q('.hud-map__track').getAttribute('d')!.length).toBeGreaterThan(50);
    expect(q('.hud-map__start').getAttribute('d')).toMatch(/^M/);
    const markers: MinimapMarker[] = [
      { x: -300, z: 0, yaw: 2, kind: 'rival' },
      { x: 300, z: 0, yaw: 0.3, kind: 'player' },
    ];
    hud.update(state(), markers, DT);
    expect(host.querySelectorAll('.hud-map__marker.is-player:not([hidden])')).toHaveLength(1);
    expect(host.querySelectorAll('.hud-map__marker.is-rival:not([hidden])')).toHaveLength(1);
    expect(q('.hud-map__marker.is-player').getAttribute('transform')).toMatch(/rotate\(0\)$/);
    expect(q('.hud-map__rot').getAttribute('transform')).toBe(`rotate(${Math.round(0.3 * (1800 / Math.PI)) / 10})`);
  });

  it('hides markers that are no longer reported', () => {
    hud.setTrack(circle(500, 100), 0);
    hud.update(state(), [{ x: 100, z: 0, yaw: 0, kind: 'player' }, { x: -100, z: 0, yaw: 0, kind: 'rival' }], DT);
    hud.update(state(), [{ x: 100, z: 0, yaw: 0, kind: 'player' }], DT);
    expect(host.querySelectorAll('.hud-map__marker.is-rival:not([hidden])')).toHaveLength(0);
  });
});

describe('Hud notifications', () => {
  it('shows a banner styled by kind', () => {
    hud.notify('NEW BEST LAP', 'record');
    expect(q('.hud-banner').hidden).toBe(false);
    expect(text('.hud-banner__text')).toBe('NEW BEST LAP');
    expect(has('.hud-banner', 'is-record')).toBe(true);
  });

  it('queues a banner that arrives while another is showing', async () => {
    hud.notify('FINAL LAP');
    hud.notify('WRONG WAY', 'warning');
    expect(text('.hud-banner__text')).toBe('FINAL LAP');
    for (const a of q('.hud-banner').getAnimations({ subtree: true })) a.finish();
    // 애니메이션 종료 알림은 비동기라, 고정 시간 대신 다음 배너가 뜰 때까지 기다린다(부하가 크면 30ms로는 모자람).
    await vi.waitFor(() => expect(text('.hud-banner__text')).toBe('WRONG WAY'));
    expect(has('.hud-banner', 'is-warning')).toBe(true);
    for (const a of q('.hud-banner').getAnimations({ subtree: true })) a.finish();
    await vi.waitFor(() => expect(q('.hud-banner').hidden).toBe(true));
  });
});

describe('Hud lifecycle', () => {
  it('does not touch the DOM when nothing changes between frames', () => {
    hud.setTrack(circle(500, 100), 0);
    const s = state({ speedKmh: 120, rpm: 5000, gear: 3, lapTimeMs: 5000, position: 2, totalCars: 8, deltaMs: 300 });
    const m: MinimapMarker[] = [{ x: 100, z: 0, yaw: 0, kind: 'player' }];
    hud.update(s, m, DT);
    const observer = new MutationObserver(() => {});
    observer.observe(host, { subtree: true, childList: true, attributes: true, characterData: true });
    hud.update(s, m, DT);
    expect(observer.takeRecords()).toHaveLength(0);
    observer.disconnect();
  });

  it('can be hidden and shown again', () => {
    hud.setVisible(false);
    expect(has('.hud', 'is-hidden')).toBe(true);
    hud.setVisible(true);
    expect(has('.hud', 'is-hidden')).toBe(false);
  });

  it('removes itself on dispose, and a second dispose is harmless', () => {
    hud.notify('GO');
    hud.dispose();
    expect(host.querySelector('.hud')).toBeNull();
    expect(() => hud.dispose()).not.toThrow();
  });
});

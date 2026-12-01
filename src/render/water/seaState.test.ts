import { describe, expect, it } from 'vitest';
import { TIMES_OF_DAY, WEATHERS, type Rgb } from '../../data/conditions';
import { seaState } from './seaState';

const luma = (c: Rgb): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const all = TIMES_OF_DAY.flatMap((time) => WEATHERS.map((weather) => ({ time, weather })));

describe('바다 상태', () => {
  it('모든 조건에서 값이 범위 안에 있다', () => {
    for (const c of all) {
      const s = seaState(c);
      expect(s.amp, `${c.time}/${c.weather}`).toBeGreaterThan(0.3);
      expect(s.amp).toBeLessThanOrEqual(2);
      expect(s.chop).toBeGreaterThan(0);
      expect(s.chop).toBeLessThanOrEqual(2);
      for (const v of [...s.deep, ...s.shallow]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      for (const v of [s.sss, s.foam, s.rainRipples]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(s.roughness).toBeGreaterThanOrEqual(0.02);
      expect(s.roughness).toBeLessThanOrEqual(0.3);
    }
  });

  it('파 진폭: 비 1.7 > 맑음 1.0 > 눈 0.9 > 안개 0.6', () => {
    const amp = (weather: (typeof WEATHERS)[number]) => seaState({ time: 'day', weather }).amp;
    expect(amp('rain')).toBeCloseTo(1.7, 9);
    expect(amp('clear')).toBeCloseTo(1.0, 9);
    expect(amp('snow')).toBeCloseTo(0.9, 9);
    expect(amp('fog')).toBeCloseTo(0.6, 9);
  });

  it('비 오면 잔물결·거품·거칠기가 늘고 빗방울 파문이 켜진다', () => {
    for (const time of TIMES_OF_DAY) {
      const rain = seaState({ time, weather: 'rain' });
      const clear = seaState({ time, weather: 'clear' });
      const fog = seaState({ time, weather: 'fog' });
      expect(rain.chop).toBeGreaterThan(clear.chop);
      expect(clear.chop).toBeGreaterThan(fog.chop);
      expect(rain.foam).toBeGreaterThan(clear.foam);
      expect(clear.foam).toBeGreaterThan(fog.foam);
      expect(rain.roughness).toBeGreaterThan(clear.roughness);
      expect(rain.rainRipples).toBe(1);
      for (const weather of ['clear', 'fog', 'snow'] as const) expect(seaState({ time, weather }).rainRipples).toBe(0);
    }
  });

  it('밤 물색은 낮보다 어둡다(하늘·불빛 반사가 주인공)', () => {
    for (const weather of WEATHERS) {
      const day = seaState({ time: 'day', weather });
      const night = seaState({ time: 'night', weather });
      expect(luma(night.deep)).toBeLessThan(luma(day.deep) * 0.5);
      expect(luma(night.shallow)).toBeLessThan(luma(day.shallow) * 0.5);
    }
  });

  it('맑은 낮: 먼바다는 짙은 남색(파랑 > 초록 > 빨강), 연안은 청록(초록·파랑 ≫ 빨강), 연안이 더 밝다', () => {
    const s = seaState({ time: 'day', weather: 'clear' });
    expect(s.deep[2]).toBeGreaterThan(s.deep[1]);
    expect(s.deep[1]).toBeGreaterThan(s.deep[0]);
    expect(luma(s.deep)).toBeLessThan(0.04);
    expect(s.shallow[1]).toBeGreaterThan(s.shallow[0] * 5);
    expect(s.shallow[2]).toBeGreaterThan(s.shallow[0] * 5);
    for (const c of all) {
      const t = seaState(c);
      expect(luma(t.shallow)).toBeGreaterThan(luma(t.deep));
    }
  });

  it('궂은 날 물색은 맑은 날보다 채도가 낮다', () => {
    const sat = (c: Rgb) => Math.max(...c) - Math.min(...c);
    const clear = seaState({ time: 'day', weather: 'clear' });
    for (const weather of ['rain', 'fog', 'snow'] as const) {
      const s = seaState({ time: 'day', weather });
      expect(sat(s.shallow) / luma(s.shallow)).toBeLessThan(sat(clear.shallow) / luma(clear.shallow));
    }
  });

  it('물마루 하위 산란: 노을(낮은 해가 파를 뚫고 비침) > 낮 > 밤, 해가 가려지면 약해진다', () => {
    const sss = (time: (typeof TIMES_OF_DAY)[number], weather: (typeof WEATHERS)[number] = 'clear') => seaState({ time, weather }).sss;
    expect(sss('sunset')).toBeGreaterThan(sss('day'));
    expect(sss('day')).toBeGreaterThan(sss('night'));
    expect(sss('day', 'rain')).toBeLessThan(sss('day'));
    expect(sss('day', 'fog')).toBeLessThan(sss('day'));
  });
});

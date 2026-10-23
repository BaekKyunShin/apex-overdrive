import { describe, expect, it } from 'vitest';
import { resolveConditions, TIMES_OF_DAY, WEATHERS } from './conditions';

describe('resolveConditions', () => {
  it('12가지 조합 모두 유효한 범위의 값을 낸다', () => {
    for (const t of TIMES_OF_DAY) {
      for (const w of WEATHERS) {
        const c = resolveConditions(t, w);
        for (const [k, v] of Object.entries(c)) {
          if (typeof v === 'number') expect(Number.isFinite(v), `${t}/${w} ${k}`).toBe(true);
        }
        expect(c.sunIntensity).toBeGreaterThan(0);
        expect(c.fogDensity).toBeGreaterThan(0);
        expect(c.cloudCover).toBeGreaterThanOrEqual(0);
        expect(c.cloudCover).toBeLessThanOrEqual(1);
        expect(c.wetness).toBeGreaterThanOrEqual(0);
        expect(c.wetness).toBeLessThanOrEqual(1);
        expect(c.sunElevationDeg).toBeGreaterThan(0);
      }
    }
  });

  it('날씨별 그립 배수: 맑음 1, 비 0.82, 안개 1, 눈 0.68', () => {
    expect(resolveConditions('day', 'clear').grip).toBe(1);
    expect(resolveConditions('day', 'rain').grip).toBeCloseTo(0.82);
    expect(resolveConditions('night', 'fog').grip).toBe(1);
    expect(resolveConditions('sunset', 'snow').grip).toBeCloseTo(0.68);
  });

  it('밤이나 안개·비·눈에는 헤드라이트를 켜고, 맑은 낮에는 끈다', () => {
    expect(resolveConditions('day', 'clear').headlights).toBe(false);
    expect(resolveConditions('night', 'clear').headlights).toBe(true);
    expect(resolveConditions('day', 'fog').headlights).toBe(true);
    expect(resolveConditions('sunset', 'rain').headlights).toBe(true);
  });

  it('번개는 밤 비에서만 친다', () => {
    expect(resolveConditions('night', 'rain').lightning).toBe(true);
    expect(resolveConditions('day', 'rain').lightning).toBe(false);
    expect(resolveConditions('night', 'snow').lightning).toBe(false);
  });

  it('흐린 날씨는 햇빛을 줄이고 안개를 짙게 한다', () => {
    const clear = resolveConditions('day', 'clear');
    const rain = resolveConditions('day', 'rain');
    const fog = resolveConditions('day', 'fog');
    expect(rain.sunIntensity).toBeLessThan(clear.sunIntensity);
    expect(fog.fogDensity).toBeGreaterThan(rain.fogDensity);
    expect(rain.fogDensity).toBeGreaterThan(clear.fogDensity);
    expect(rain.cloudCover).toBeGreaterThan(clear.cloudCover);
  });

  it('강수 종류와 젖음', () => {
    expect(resolveConditions('day', 'rain').precipitation).toBe('rain');
    expect(resolveConditions('day', 'snow').precipitation).toBe('snow');
    expect(resolveConditions('day', 'fog').precipitation).toBe('none');
    expect(resolveConditions('day', 'rain').wetness).toBe(1);
    expect(resolveConditions('day', 'clear').wetness).toBe(0);
    expect(resolveConditions('day', 'snow').snowCover).toBeGreaterThan(0.5);
  });

  it('가로등·창문 불빛은 밤에 가장 밝다', () => {
    const day = resolveConditions('day', 'clear');
    const night = resolveConditions('night', 'clear');
    expect(night.streetLights).toBeGreaterThan(day.streetLights);
    expect(night.windowLights).toBeGreaterThan(day.windowLights);
    expect(night.stars).toBeGreaterThan(0);
    expect(day.stars).toBe(0);
  });

  it('색은 0~1 선형 RGB 세 값이다', () => {
    const c = resolveConditions('sunset', 'clear');
    for (const col of [c.sunColor, c.skyZenith, c.skyHorizon, c.fogColor, c.hemiSky, c.hemiGround]) {
      expect(col).toHaveLength(3);
      for (const x of col) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import { PROP_KINDS } from './propsPlan';
import { PROP_CULL, lodLevel } from './streetProps';

describe('lodLevel', () => {
  it('가까우면 원본(0), 중간이면 줄인 모델(1), 그리기 거리 밖이면 숨김(2)', () => {
    expect(lodLevel(10, 0, 100, 30)).toBe(0);
    expect(lodLevel(30, 40, 100, 30)).toBe(1);
    expect(lodLevel(80, 80, 100, 30)).toBe(2);
    expect(lodLevel(0, 99.9, 100, Infinity)).toBe(0);
  });
});

describe('PROP_CULL', () => {
  it('모든 종류에 그리기 거리가 있고, 키 큰 소품일수록 멀리까지 보인다', () => {
    for (const k of PROP_KINDS) expect(PROP_CULL[k]).toBeGreaterThan(50);
    expect(PROP_CULL.trafficLight).toBeGreaterThan(PROP_CULL.lamp);
    expect(PROP_CULL.lamp).toBeGreaterThan(PROP_CULL.bench);
    expect(PROP_CULL.bench).toBeGreaterThan(PROP_CULL.bollard);
  });
});

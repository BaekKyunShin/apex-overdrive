import { describe, expect, it } from 'vitest';
import { minInterval } from './framePeriod';

describe('minInterval — rAF 시각들에서 가장 짧은 간격', () => {
  it('60Hz는 16.7, 30Hz 상한은 33.3, 50Hz는 20', () => {
    expect(minInterval([0, 16.7, 33.4, 50.1])).toBeCloseTo(16.7, 5);
    expect(minInterval([0, 33.3, 66.7, 133.3])).toBeCloseTo(33.3, 5);
    expect(minInterval([100, 120, 140, 180])).toBeCloseTo(20, 5);
  });
  it('긴 간격(멈칫한 프레임)이 섞여도 가장 짧은 것', () => {
    expect(minInterval([0, 50, 66.7, 200, 216.7])).toBeCloseTo(16.7, 5);
  });
  it('간격이 없으면 Infinity, 0 이하 간격은 무시', () => {
    expect(minInterval([])).toBe(Infinity);
    expect(minInterval([5])).toBe(Infinity);
    expect(minInterval([5, 5, 5])).toBe(Infinity);
    expect(minInterval([0, 0, 8.3])).toBeCloseTo(8.3, 5);
  });
});

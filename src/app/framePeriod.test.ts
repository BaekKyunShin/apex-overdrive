import { describe, expect, it } from 'vitest';
import { PERIOD, PeriodSampler, framePeriod } from './framePeriod';

describe('framePeriod — 비슷한 간격이 셋 이상 모인 가장 짧은 값', () => {
  it('60Hz 16.7 · 30fps 상한 33.3 · 50Hz 20 · 120Hz 8.3', () => {
    expect(framePeriod([16.7, 16.6, 16.7, 16.8])).toBeCloseTo(16.7, 0);
    expect(framePeriod([33.3, 33.4, 33.3])).toBeCloseTo(33.3, 0);
    expect(framePeriod([20, 20, 20, 40])).toBeCloseTo(20, 5);
    expect(framePeriod([8.3, 8.4, 8.3, 16.7, 8.3])).toBeCloseTo(8.3, 1);
  });

  it('크롬(수직 동기에 맞춘 시각): 에셋을 받느라 멈칫한 간격이 많이 섞여도 16.7', () => {
    expect(framePeriod([566, 183, 33, 50, 50, 16.7, 33, 100, 33, 16.6, 16.7])).toBeCloseTo(16.7, 0);
  });

  it('WebKit(렌더 갱신을 시작한 시각): 30fps 상한에서 늦은 프레임 뒤 제때 온 짧은 간격(21.6)에 속지 않고 33.3', () => {
    expect(framePeriod([33.3, 45, 21.6, 33.3, 33.4, 33.2, 33.3])).toBeCloseTo(33.3, 0);
  });

  it('비슷한 간격이 셋 미만이면 모른다(Infinity = 느리다고 하지 않는다), 0 이하·NaN은 무시', () => {
    expect(PERIOD.minCount).toBe(3);
    expect(PERIOD.tolerance).toBe(0.12);
    expect(framePeriod([])).toBe(Infinity);
    expect(framePeriod([16.7, 16.7])).toBe(Infinity);
    expect(framePeriod([16.7, 33.3, 50, 66.7, 100])).toBe(Infinity);
    expect(framePeriod([0, 0, 0, NaN, -5, -5, -5])).toBe(Infinity);
    expect(framePeriod([0, 16.7, 0, 16.7, 16.7])).toBeCloseTo(16.7, 5);
  });

  it('비슷함 = v의 ±12% 안(v 포함)', () => {
    expect(framePeriod([20, 22.3, 17.7])).toBe(20);
    expect(framePeriod([20, 22.5, 17.5])).toBe(Infinity);
  });
});

describe('PeriodSampler — 첫 화면 가림막 아래 빈 프레임으로 화면 주기 재기', () => {
  /** 가림막이 덮인 채 간격 interval로 n프레임. 그린 프레임 수를 돌려준다. */
  function run(s: PeriodSampler, n: number, interval: number, start = 1000): { drawn: number; now: number } {
    let now = start;
    let drawn = 0;
    for (let i = 0; i < n; i++) {
      if (s.frame(now, true)) drawn++;
      now += interval;
    }
    return { drawn, now };
  }

  it('첫 프레임은 그리고(시각은 쓰지 않는다), 다음 frames개 시각을 모은다: 마지막 것만 그리고 그 사이는 그리지 않는다', () => {
    const s = new PeriodSampler(12);
    expect(s.frame(0, true)).toBe(true);
    expect(s.period).toBeUndefined();
    let now = 100; // 첫 프레임(그린 프레임) 뒤 간격은 그리기 비용이 섞여 쓰지 않는다
    for (let i = 0; i < 11; i++, now += 16.7) expect(s.frame(now, true)).toBe(false);
    expect(s.period).toBeUndefined();
    expect(s.frame(now, true)).toBe(true);
    expect(s.period).toBeCloseTo(16.7, 5);
  });

  it('다 잰 뒤에는 늘 그린다', () => {
    const s = new PeriodSampler(4);
    const { now } = run(s, 5, 16.7);
    expect(s.period).toBeCloseTo(16.7, 5);
    expect(s.frame(now, true)).toBe(true);
    expect(s.frame(now + 16.7, false)).toBe(true);
    expect(s.period).toBeCloseTo(16.7, 5);
  });

  it('가림막이 걷히기 시작하면 그때까지 모은 것으로 끝내고 그린다', () => {
    const s = new PeriodSampler(12);
    const { now } = run(s, 6, 20);
    expect(s.period).toBeUndefined();
    expect(s.frame(now, false)).toBe(true);
    expect(s.period).toBe(20); // 시각 5개 = 간격 4개
  });

  it('모은 간격 중 비슷한 것이 셋 미만이면 Infinity', () => {
    const s = new PeriodSampler(12);
    const { now } = run(s, 4, 16.7); // 그린 첫 프레임 + 시각 3개 = 간격 2개
    expect(s.frame(now, false)).toBe(true);
    expect(s.period).toBe(Infinity);

    const never = new PeriodSampler(12);
    expect(never.frame(0, false)).toBe(true); // 덮인 적 없이 걷힘
    expect(never.period).toBe(Infinity);
  });
});

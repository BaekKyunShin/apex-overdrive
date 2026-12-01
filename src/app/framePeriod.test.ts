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
  /** 첫 프레임(그림)을 넣은 뒤, 가림막이 덮인 채 이 간격들로 프레임을 넣는다. 각 프레임에 그렸는지를 돌려준다. */
  function feed(s: PeriodSampler, intervals: readonly number[]): { drawn: boolean[]; now: number } {
    let now = 1000;
    expect(s.frame(now, true)).toBe(true); // 첫 프레임은 그린다(그 뒤 간격엔 그리기 비용이 섞여 시각을 쓰지 않는다)
    now += 300;
    const drawn = [s.frame(now, true)];
    for (const iv of intervals) {
      now += iv;
      drawn.push(s.frame(now, true));
    }
    return { drawn, now };
  }

  it('한가하면(60Hz) 간격 셋이 모이자마자 끝내고 그 프레임은 그린다', () => {
    const s = new PeriodSampler(24);
    const { drawn } = feed(s, [16.7, 16.7, 16.6]);
    expect(drawn).toEqual([false, false, false, true]);
    expect(s.period).toBeCloseTo(16.6, 5);
  });

  it('크롬, 에셋을 받느라 바쁜 첫 화면(실측 간격): 다른 묶음(33.3)이 먼저 셋이 돼도, 가장 짧은 간격(16.7)이 셋 모일 때까지 그리지 않고 모은다', () => {
    const s = new PeriodSampler(24);
    const chrome = [166.7, 50, 33.3, 33.4, 16.6, 33.3, 100, 50, 16.7, 16.7, 66.6, 16.7];
    const { drawn } = feed(s, chrome);
    // 시각 11개(간격 10개)째에 16.6 · 16.7 · 16.7이 모여 끝난다. 그 뒤로는 그린다.
    expect(drawn.slice(0, 10).every((d) => !d)).toBe(true);
    expect(drawn.slice(10)).toEqual([true, true, true]);
    expect(s.period).toBeCloseTo(16.7, 0);
  });

  it('WebKit(늦은 프레임 뒤 짧은 간격 21.6): 가장 짧은 간격이 끝내 모이지 않으면 frames개까지 모아 33.3', () => {
    const s = new PeriodSampler(12);
    const webkit = [33.3, 45, 21.6, 33.3, 33.4, 33.2, 33.3, 33.3, 33.4, 33.3, 33.3];
    const { drawn } = feed(s, webkit);
    expect(drawn.slice(0, 11).every((d) => !d)).toBe(true);
    expect(drawn[11]).toBe(true);
    expect(s.period).toBeCloseTo(33.3, 0);
  });

  it('frames개를 모아도 비슷한 간격이 셋 미만이면 Infinity(모름 = 느리다고 하지 않는다)', () => {
    const s = new PeriodSampler(6);
    const { drawn } = feed(s, [40, 60, 90, 130, 200]);
    expect(drawn).toEqual([false, false, false, false, false, true]);
    expect(s.period).toBe(Infinity);
  });

  it('가림막이 걷히기 시작하면 그때까지 모은 것으로 끝내고 그린다', () => {
    const s = new PeriodSampler(24);
    const { now } = feed(s, [33.3, 50, 33.3]);
    expect(s.period).toBeUndefined();
    expect(s.frame(now + 16.7, false)).toBe(true);
    expect(s.period).toBe(Infinity); // 간격 3개 중 비슷한 것이 둘
    // 가장 짧은 간격(16.7)이 모이지 않아 계속 모으던 중: 걷힐 때 모은 것 전체에서 주기를 낸다.
    const t = new PeriodSampler(24);
    const r = feed(t, [16.7, 33.3, 50, 33.3, 33.4]);
    expect(t.period).toBeUndefined();
    expect(t.frame(r.now + 16.7, false)).toBe(true);
    expect(t.period).toBeCloseTo(33.3, 5);

    const never = new PeriodSampler(24);
    expect(never.frame(0, false)).toBe(true); // 덮인 적 없이 걷힘
    expect(never.period).toBe(Infinity);
  });

  it('다 잰 뒤에는 늘 그린다', () => {
    const s = new PeriodSampler(24);
    const { now } = feed(s, [16.7, 16.7, 16.7]);
    expect(s.period).toBeCloseTo(16.7, 5);
    expect(s.frame(now + 16.7, true)).toBe(true);
    expect(s.frame(now + 33.4, false)).toBe(true);
    expect(s.period).toBeCloseTo(16.7, 5);
  });
});
